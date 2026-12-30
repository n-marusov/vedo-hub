package proxy

import (
	"context"
	"log/slog"
	"os"
	"strings"
	"sync"
	"time"
	"vedo-core/src/services/api-gateway/auth"

	"google.golang.org/grpc"
	"google.golang.org/grpc/connectivity"
	"google.golang.org/grpc/credentials"
	"google.golang.org/grpc/credentials/insecure"
	"google.golang.org/grpc/health/grpc_health_v1"
	"google.golang.org/grpc/metadata"
)

// GrpcClientPool manages gRPC connections to backend services.
// Connections are pooled and lazily established on first use,
// with periodic health checking to detect stale connections.
type GrpcClientPool struct {
	mu              sync.RWMutex
	conns           map[string]*grpc.ClientConn
	upstreamTimeout time.Duration
}

// NewGrpcClientPool creates a new gRPC connection pool.
// upstreamTimeout is applied to gRPC context deadlines.
func NewGrpcClientPool(upstreamTimeout time.Duration) *GrpcClientPool {
	return &GrpcClientPool{
		conns:           make(map[string]*grpc.ClientConn),
		upstreamTimeout: upstreamTimeout,
	}
}

// GetConn returns a gRPC connection to the named service address.
// Connections are cached and re-used. If the cached connection
// is in TRANSIENT_FAILURE or SHUTDOWN, it is replaced.
func (p *GrpcClientPool) GetConn(address string) (*grpc.ClientConn, error) {
	p.mu.RLock()
	conn, ok := p.conns[address]
	p.mu.RUnlock()

	if ok {
		state := conn.GetState()
		if state != connectivity.TransientFailure && state != connectivity.Shutdown {
			return conn, nil
		}
		slog.Warn("grpc.pool.replacing_stale_conn", "address", address, "state", state.String())
		conn.Close()
	}

	// Establish new connection
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	dialOpts := []grpc.DialOption{
		grpc.WithTransportCredentials(getTransportCredentials()),
		grpc.WithDefaultCallOptions(grpc.MaxCallRecvMsgSize(50 * 1024 * 1024)), // 50MB
		grpc.WithUserAgent("vedo-api-gateway/0.2.0"),
		grpc.WithUnaryInterceptor(authUnaryClientInterceptor()),
	}

	newConn, err := grpc.DialContext(ctx, address, dialOpts...) //nolint:staticcheck
	if err != nil {
		slog.Error("grpc.pool.dial_failed", "address", address, "error", err)
		return nil, err
	}

	p.mu.Lock()
	// If another goroutine created a connection while we were dialing, use theirs
	if existing, ok := p.conns[address]; ok {
		state := existing.GetState()
		if state != connectivity.TransientFailure && state != connectivity.Shutdown {
			p.mu.Unlock()
			newConn.Close()
			return existing, nil
		}
	}
	p.conns[address] = newConn
	p.mu.Unlock()

	slog.Info("grpc.pool.connected", "address", address)
	return newConn, nil
}

// CheckHealth performs a gRPC health check on the given connection.
// Returns true if the backend reports SERVING.
func (p *GrpcClientPool) CheckHealth(conn *grpc.ClientConn) bool {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	healthClient := grpc_health_v1.NewHealthClient(conn)
	resp, err := healthClient.Check(ctx, &grpc_health_v1.HealthCheckRequest{})
	if err != nil {
		slog.Warn("grpc.pool.health_check_failed", "error", err)
		return false
	}
	return resp.Status == grpc_health_v1.HealthCheckResponse_SERVING
}

// GetUpstreamTimeout returns the configured timeout for upstream calls.
func (p *GrpcClientPool) GetUpstreamTimeout() time.Duration {
	return p.upstreamTimeout
}

// Close gracefully closes all pooled connections.
func (p *GrpcClientPool) Close() {
	p.mu.Lock()
	defer p.mu.Unlock()

	for addr, conn := range p.conns {
		slog.Debug("grpc.pool.closing", "address", addr)
		if err := conn.Close(); err != nil {
			slog.Warn("grpc.pool.close_error", "address", addr, "error", err)
		}
	}
	p.conns = make(map[string]*grpc.ClientConn)
}

// getTransportCredentials returns gRPC transport credentials based on the
// GRPC_TLS_ENABLED environment variable. When enabled, TLS is configured with
// system CA certificates. Disabled by default for development environments.
// Phase 1: server cert verification only (dev: self-signed, prod: proper CA).
func getTransportCredentials() credentials.TransportCredentials {
	if os.Getenv("GRPC_TLS_ENABLED") == "true" {
		slog.Info("grpc.tls.enabled")
		return credentials.NewClientTLSFromCert(nil, "")
	}
	return insecure.NewCredentials()
}

// authUnaryClientInterceptor returns a gRPC UnaryClientInterceptor that
// propagates the JWT token from the Go context (set by the auth middleware)
// to downstream gRPC calls as authorization metadata.
func authUnaryClientInterceptor() grpc.UnaryClientInterceptor {
	return func(
		ctx context.Context,
		method string,
		req, reply interface{},
		cc *grpc.ClientConn,
		invoker grpc.UnaryInvoker,
		opts ...grpc.CallOption,
	) error {
		// Propagate JWT token and roles (set by api-gateway auth middleware)
		// while preserving any outgoing metadata already attached to ctx
		// (for example x-ontology-visibility for LLM policy checks).
		md, _ := metadata.FromOutgoingContext(ctx)
		if md == nil {
			md = metadata.New(nil)
		} else {
			md = md.Copy()
		}
		changed := false
		if token, ok := ctx.Value(auth.CtxKeyJWTToken).(string); ok && token != "" {
			md.Set("authorization", "Bearer "+token)
			changed = true
			slog.Debug("grpc.auth.token_propagated", "method", method)
		}
		if roles, ok := ctx.Value(auth.CtxKeyRoles).([]string); ok && len(roles) > 0 {
			md.Set("x-user-roles", strings.Join(roles, ","))
			changed = true
		}
		if changed {
			ctx = metadata.NewOutgoingContext(ctx, md)
		}
		return invoker(ctx, method, req, reply, cc, opts...)
	}
}

const (
	GrpcAddrOntology     = "ontology-service:9001"
	GrpcAddrVersioning   = "versioning-service:9002"
	GrpcAddrAuth         = "auth-service:9003"
	GrpcAddrCommenting   = "commenting-service:9004"
	GrpcAddrPublisher    = "publisher-service:9005"
	GrpcAddrPublicBrowse = "public-browse-api:9011"
)

// NOTE: After running `make proto-generate`, create proto-specific clients:
//
//	import ontologyv1 "vedo-core/src/services/shared/proto/ontology/v1"
//
//	func (p *GrpcClientPool) OntologyClient(address string) (ontologyv1.OntologyServiceClient, error) {
//	    conn, err := p.GetConn(address)
//	    if err != nil {
//	        return nil, err
//	    }
//	    return ontologyv1.NewOntologyServiceClient(conn), nil
//	}
//
// See services/ontology_client.go for the full client implementations.
