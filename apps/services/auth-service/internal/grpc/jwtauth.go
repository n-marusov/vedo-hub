package grpcserver

import (
	"context"
	"crypto/rsa"
	"crypto/x509"
	"encoding/base64"
	"encoding/json"
	"encoding/pem"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"math/big"
	"net/http"
	"os"
	"strings"
	"sync"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/metadata"
	"google.golang.org/grpc/status"
)

const (
	envJWTPublicKeyPath  = "JWT_PUBLIC_KEY_PATH"
	envKeycloakJWKSURL   = "KEYCLOAK_JWKS_URL"
	envJWTDevPublicKey   = "JWT_DEV_PUBLIC_KEY_PEM"
	jwksDefaultTTL       = 15 * time.Minute
	jwksFetchLimit       = 1 << 20
	authClockSkewSeconds = 30
)

// Authenticator resolves the caller identity from an incoming gRPC context.
type Authenticator interface {
	UserID(ctx context.Context) (string, error)
}

// StaticAuthenticator is used by unit tests where token signing is not under test.
type StaticAuthenticator struct {
	User string
}

func (a StaticAuthenticator) UserID(context.Context) (string, error) {
	if strings.TrimSpace(a.User) == "" {
		return "", status.Error(codes.Unauthenticated, "AUTH-TOKEN-MISSING: authenticated user is required")
	}
	return a.User, nil
}

// DenyAllAuthenticator fails closed when no verifier was configured.
type DenyAllAuthenticator struct{}

func (DenyAllAuthenticator) UserID(context.Context) (string, error) {
	return "", status.Error(codes.Unauthenticated, "AUTH-TOKEN-MISSING: JWT verifier is not configured")
}

// JWTVerifier verifies the gateway-forwarded bearer token before trusting its
// user_id/sub claims. The token is never decoded without cryptographic validation.
type JWTVerifier struct {
	keyFunc jwt.Keyfunc
}

func (v *JWTVerifier) UserID(ctx context.Context) (string, error) {
	if v == nil || v.keyFunc == nil {
		return "", status.Error(codes.Unauthenticated, "AUTH-TOKEN-MISSING: JWT verifier is not configured")
	}
	md, ok := metadata.FromIncomingContext(ctx)
	if !ok {
		slog.Warn("[FIX] auth grpc token missing", "reason", "no metadata")
		return "", status.Error(codes.Unauthenticated, "AUTH-TOKEN-MISSING: authorization metadata is required")
	}
	values := md.Get("authorization")
	if len(values) == 0 {
		slog.Warn("[FIX] auth grpc token missing", "reason", "no authorization metadata")
		return "", status.Error(codes.Unauthenticated, "AUTH-TOKEN-MISSING: authorization metadata is required")
	}
	raw := strings.TrimSpace(values[0])
	if !strings.HasPrefix(strings.ToLower(raw), "bearer ") {
		slog.Warn("[FIX] auth grpc token rejected", "reason", "non-bearer authorization")
		return "", status.Error(codes.Unauthenticated, "AUTH-TOKEN-INVALID: bearer token is required")
	}
	tokenString := strings.TrimSpace(raw[len("Bearer "):])
	if tokenString == "" {
		return "", status.Error(codes.Unauthenticated, "AUTH-TOKEN-MISSING: bearer token is empty")
	}

	claims := &jwtClaims{}
	parsed, err := jwt.ParseWithClaims(
		tokenString,
		claims,
		v.keyFunc,
		jwt.WithValidMethods([]string{"RS256"}),
		jwt.WithExpirationRequired(),
		jwt.WithLeeway(authClockSkewSeconds*time.Second),
	)
	if err != nil || !parsed.Valid {
		slog.Warn("[FIX] auth grpc token rejected", "reason", "signature or claims invalid")
		return "", status.Error(codes.Unauthenticated, "AUTH-TOKEN-INVALID: token signature or claims are invalid")
	}
	userID := strings.TrimSpace(claims.UserID)
	if userID == "" {
		userID = strings.TrimSpace(claims.Subject)
	}
	if userID == "" {
		slog.Warn("[FIX] auth grpc token rejected", "reason", "missing user_id/sub claim")
		return "", status.Error(codes.Unauthenticated, "AUTH-TOKEN-INVALID: user identity claim is missing")
	}
	return userID, nil
}

type jwtClaims struct {
	jwt.RegisteredClaims
	UserID string `json:"user_id"`
}

// DefaultKeyFunc mirrors the gateway verifier: reject alg=none and non-RSA tokens.
func DefaultKeyFunc(publicKey *rsa.PublicKey) jwt.Keyfunc {
	return func(token *jwt.Token) (any, error) {
		if alg, _ := token.Header["alg"].(string); strings.EqualFold(alg, "none") {
			return nil, jwt.ErrSignatureInvalid
		}
		if _, ok := token.Method.(*jwt.SigningMethodRSA); !ok {
			return nil, jwt.ErrSignatureInvalid
		}
		return publicKey, nil
	}
}

// LoadJWTVerifierFromEnv builds the verifier from the same JWT configuration
// sources used by the API Gateway.
func LoadJWTVerifierFromEnv() (*JWTVerifier, error) {
	var devPub *rsa.PublicKey
	if pemBytes := os.Getenv(envJWTDevPublicKey); pemBytes != "" {
		slog.Warn("[FIX] auth jwt dev key enabled", "env", envJWTDevPublicKey)
		pub, err := parseRSAPublicKeyPEM([]byte(pemBytes))
		if err != nil {
			return nil, fmt.Errorf("%s: %w", envJWTDevPublicKey, err)
		}
		devPub = pub
	}

	if path := os.Getenv(envJWTPublicKeyPath); path != "" {
		pub, err := loadRSAPublicKeyPEM(path)
		if err != nil {
			return nil, fmt.Errorf("%s: %w", envJWTPublicKeyPath, err)
		}
		slog.Info("auth.jwt.verifier.loaded", "source", "pem_file", "path", path)
		return &JWTVerifier{keyFunc: DefaultKeyFunc(pub)}, nil
	}

	if devPub != nil {
		slog.Info("auth.jwt.verifier.loaded", "source", "dev_pem")
		return &JWTVerifier{keyFunc: DefaultKeyFunc(devPub)}, nil
	}

	jwksURL := strings.TrimSpace(os.Getenv(envKeycloakJWKSURL))
	if jwksURL == "" {
		base := strings.TrimRight(strings.TrimSpace(os.Getenv("KEYCLOAK_URL")), "/")
		realm := strings.TrimSpace(os.Getenv("KEYCLOAK_REALM"))
		if realm == "" {
			realm = "vedo-core"
		}
		if base != "" {
			jwksURL = base + "/realms/" + realm + "/protocol/openid-connect/certs"
		}
	}
	if jwksURL != "" {
		kf, err := newJWKSKeyFunc(jwksURL, jwksDefaultTTL)
		if err != nil {
			return nil, fmt.Errorf("%s: %w", envKeycloakJWKSURL, err)
		}
		slog.Info("auth.jwt.verifier.loaded", "source", "jwks", "url", jwksURL)
		return &JWTVerifier{keyFunc: kf}, nil
	}

	return nil, errors.New(
		"JWT verification not configured: set " + envJWTPublicKeyPath +
			", " + envJWTDevPublicKey + " or " + envKeycloakJWKSURL,
	)
}

func loadRSAPublicKeyPEM(path string) (*rsa.PublicKey, error) {
	raw, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	return parseRSAPublicKeyPEM(raw)
}

func parseRSAPublicKeyPEM(raw []byte) (*rsa.PublicKey, error) {
	block, _ := pem.Decode(raw)
	if block == nil {
		return nil, errors.New("no PEM block found in public key")
	}
	switch block.Type {
	case "RSA PUBLIC KEY":
		return x509.ParsePKCS1PublicKey(block.Bytes)
	case "PUBLIC KEY":
		pubAny, err := x509.ParsePKIXPublicKey(block.Bytes)
		if err != nil {
			return nil, fmt.Errorf("parse PKIX public key: %w", err)
		}
		pub, ok := pubAny.(*rsa.PublicKey)
		if !ok {
			return nil, errors.New("public key is not RSA")
		}
		return pub, nil
	default:
		return nil, fmt.Errorf("unexpected PEM block type %q", block.Type)
	}
}

type jwk struct {
	Kty string `json:"kty"`
	Kid string `json:"kid"`
	Use string `json:"use"`
	Alg string `json:"alg"`
	N   string `json:"n"`
	E   string `json:"e"`
}

type jwksDocument struct {
	Keys []jwk `json:"keys"`
}

type jwksKeyFunc struct {
	url    string
	client *http.Client

	mu            sync.RWMutex
	keysByKid     map[string]*rsa.PublicKey
	keysByEmptyID []*rsa.PublicKey
	lastFetch     time.Time
	ttl           time.Duration
}

func newJWKSKeyFunc(jwksURL string, ttl time.Duration) (jwt.Keyfunc, error) {
	kf := &jwksKeyFunc{
		url:    jwksURL,
		ttl:    ttl,
		client: &http.Client{Timeout: 10 * time.Second},
	}
	if err := kf.refresh(); err != nil {
		return nil, err
	}
	return kf.verify, nil
}

func (j *jwksKeyFunc) verify(token *jwt.Token) (any, error) {
	if alg, _ := token.Header["alg"].(string); strings.EqualFold(alg, "none") {
		return nil, jwt.ErrSignatureInvalid
	}
	if _, ok := token.Method.(*jwt.SigningMethodRSA); !ok {
		return nil, jwt.ErrSignatureInvalid
	}
	kid, _ := token.Header["kid"].(string)
	j.mu.RLock()
	pub, ok := j.keysByKid[kid]
	if !ok && kid == "" && len(j.keysByEmptyID) == 1 {
		pub, ok = j.keysByEmptyID[0], true
	}
	stale := j.ttl > 0 && !j.lastFetch.IsZero() && time.Since(j.lastFetch) > j.ttl
	j.mu.RUnlock()
	if ok && !stale {
		return pub, nil
	}
	if err := j.refresh(); err != nil {
		if ok {
			slog.Warn("[FIX] auth jwt jwks refresh failed; using cached key", "error", err)
			return pub, nil
		}
		slog.Warn("[FIX] auth jwt jwks refresh failed", "error", err)
		return nil, jwt.ErrSignatureInvalid
	}
	j.mu.RLock()
	defer j.mu.RUnlock()
	if pub, ok := j.keysByKid[kid]; ok {
		return pub, nil
	}
	if kid == "" && len(j.keysByEmptyID) == 1 {
		return j.keysByEmptyID[0], nil
	}
	return nil, jwt.ErrSignatureInvalid
}

func (j *jwksKeyFunc) refresh() error {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, j.url, nil)
	if err != nil {
		return err
	}
	req.Header.Set("Accept", "application/json")
	resp, err := j.client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("JWKS endpoint returned %s", resp.Status)
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, jwksFetchLimit))
	if err != nil {
		return err
	}
	var doc jwksDocument
	if err := json.Unmarshal(body, &doc); err != nil {
		return fmt.Errorf("parse JWKS JSON: %w", err)
	}
	if len(doc.Keys) == 0 {
		return errors.New("JWKS document contains no keys")
	}
	byKid := make(map[string]*rsa.PublicKey, len(doc.Keys))
	var noKid []*rsa.PublicKey
	for _, k := range doc.Keys {
		if k.Kty != "RSA" || (k.Use != "" && k.Use != "sig") || (k.Alg != "" && k.Alg != "RS256") {
			continue
		}
		pub, err := jwkToRSAPublicKey(k)
		if err != nil {
			slog.Warn("auth.jwt.jwks.jwk_skipped", "kid", k.Kid, "error", err)
			continue
		}
		if k.Kid == "" {
			noKid = append(noKid, pub)
			continue
		}
		byKid[k.Kid] = pub
	}
	if len(byKid) == 0 && len(noKid) == 0 {
		return errors.New("JWKS document contains no usable RS256 signatures")
	}
	j.mu.Lock()
	j.keysByKid = byKid
	j.keysByEmptyID = noKid
	j.lastFetch = time.Now()
	j.mu.Unlock()
	return nil
}

func jwkToRSAPublicKey(k jwk) (*rsa.PublicKey, error) {
	nBytes, err := base64.RawURLEncoding.DecodeString(k.N)
	if err != nil {
		return nil, fmt.Errorf("decode n: %w", err)
	}
	eBytes, err := base64.RawURLEncoding.DecodeString(k.E)
	if err != nil {
		return nil, fmt.Errorf("decode e: %w", err)
	}
	eInt := new(big.Int).SetBytes(eBytes).Int64()
	if eInt < 3 || eInt%2 == 0 {
		return nil, fmt.Errorf("invalid public exponent %d", eInt)
	}
	n := new(big.Int).SetBytes(nBytes)
	if n.Sign() <= 0 {
		return nil, errors.New("invalid modulus")
	}
	return &rsa.PublicKey{N: n, E: int(eInt)}, nil
}
