package grpcserver

import (
	"context"
	"crypto/rand"
	"crypto/rsa"
	"crypto/x509"
	"encoding/pem"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"google.golang.org/grpc/metadata"
)

func generateTestRSAKey(t *testing.T) (*rsa.PrivateKey, string) {
	t.Helper()
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatalf("generate RSA key: %v", err)
	}
	der, err := x509.MarshalPKIXPublicKey(&key.PublicKey)
	if err != nil {
		t.Fatalf("marshal public key: %v", err)
	}
	pemBytes := pem.EncodeToMemory(&pem.Block{Type: "PUBLIC KEY", Bytes: der})
	return key, string(pemBytes)
}

func signTestJWT(t *testing.T, key *rsa.PrivateKey, claims jwt.MapClaims) string {
	t.Helper()
	token := jwt.NewWithClaims(jwt.SigningMethodRS256, claims)
	signed, err := token.SignedString(key)
	if err != nil {
		t.Fatalf("sign token: %v", err)
	}
	return signed
}

func TestJWTVerifier_AcceptsValidSignedToken(t *testing.T) {
	key, pubPEM := generateTestRSAKey(t)
	t.Setenv(envJWTDevPublicKey, pubPEM)
	t.Setenv(envJWTPublicKeyPath, "")
	t.Setenv(envKeycloakJWKSURL, "")
	t.Setenv("KEYCLOAK_URL", "")
	verifier, err := LoadJWTVerifierFromEnv()
	if err != nil {
		t.Fatalf("LoadJWTVerifierFromEnv: %v", err)
	}
	token := signTestJWT(t, key, jwt.MapClaims{
		"user_id": "user-alice",
		"sub":     "user-alice",
		"exp":     time.Now().Add(time.Hour).Unix(),
	})
	ctx := metadata.NewIncomingContext(context.Background(), metadata.Pairs("authorization", "Bearer "+token))
	got, err := verifier.UserID(ctx)
	if err != nil {
		t.Fatalf("UserID rejected valid token: %v", err)
	}
	if got != "user-alice" {
		t.Fatalf("UserID = %q, want user-alice", got)
	}
}

func TestJWTVerifier_RejectsForgedToken(t *testing.T) {
	_, pubPEM := generateTestRSAKey(t)
	forgedKey, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatalf("generate forged key: %v", err)
	}
	t.Setenv(envJWTDevPublicKey, pubPEM)
	t.Setenv(envJWTPublicKeyPath, "")
	t.Setenv(envKeycloakJWKSURL, "")
	t.Setenv("KEYCLOAK_URL", "")
	verifier, err := LoadJWTVerifierFromEnv()
	if err != nil {
		t.Fatalf("LoadJWTVerifierFromEnv: %v", err)
	}
	token := signTestJWT(t, forgedKey, jwt.MapClaims{
		"user_id": "admin",
		"exp":     time.Now().Add(time.Hour).Unix(),
	})
	ctx := metadata.NewIncomingContext(context.Background(), metadata.Pairs("authorization", "Bearer "+token))
	if _, err := verifier.UserID(ctx); err == nil {
		t.Fatal("expected forged token to be rejected")
	}
}

func TestJWTVerifier_RejectsMissingMetadataAndAlgNone(t *testing.T) {
	key, pubPEM := generateTestRSAKey(t)
	t.Setenv(envJWTDevPublicKey, pubPEM)
	t.Setenv(envJWTPublicKeyPath, "")
	t.Setenv(envKeycloakJWKSURL, "")
	t.Setenv("KEYCLOAK_URL", "")
	verifier, err := LoadJWTVerifierFromEnv()
	if err != nil {
		t.Fatalf("LoadJWTVerifierFromEnv: %v", err)
	}
	if _, err := verifier.UserID(context.Background()); err == nil {
		t.Fatal("expected missing authorization metadata to be rejected")
	}
	token := jwt.NewWithClaims(jwt.SigningMethodNone, jwt.MapClaims{
		"user_id": "admin",
		"exp":     time.Now().Add(time.Hour).Unix(),
	})
	unsigned, err := token.SignedString(jwt.UnsafeAllowNoneSignatureType)
	if err != nil {
		t.Fatalf("sign none token: %v", err)
	}
	ctx := metadata.NewIncomingContext(context.Background(), metadata.Pairs("authorization", "Bearer "+unsigned))
	if _, err := verifier.UserID(ctx); err == nil {
		t.Fatal("expected alg=none token to be rejected")
	}
	// Ensure a valid token still passes after rejection paths.
	valid := signTestJWT(t, key, jwt.MapClaims{
		"user_id": "user-bob",
		"exp":     time.Now().Add(time.Hour).Unix(),
	})
	ctx = metadata.NewIncomingContext(context.Background(), metadata.Pairs("authorization", "Bearer "+valid))
	if _, err := verifier.UserID(ctx); err != nil {
		t.Fatalf("valid token after rejections failed: %v", err)
	}
}
