package proxy

import (
	"context"
	"testing"

	"google.golang.org/grpc"
	"google.golang.org/grpc/metadata"

	"vedo-core/src/services/api-gateway/auth"
)

// Validates: REQ-FR-ui.experience.external-llm-consent
func TestAuthUnaryClientInterceptor_PreservesVisibilityMetadata(t *testing.T) {
	// given: an outgoing context with JWT token and ontology visibility metadata
	ctx := context.WithValue(context.Background(), auth.CtxKeyJWTToken, "jwt-token")
	ctx = metadata.AppendToOutgoingContext(ctx, "x-ontology-visibility", "public")

	// when: the auth interceptor forwards the call
	var captured metadata.MD
	interceptor := authUnaryClientInterceptor()
	err := interceptor(ctx, "/test.Service/Method", nil, nil, nil, func(
		ctx context.Context,
		method string,
		req, reply interface{},
		cc *grpc.ClientConn,
		opts ...grpc.CallOption,
	) error {
		captured, _ = metadata.FromOutgoingContext(ctx)
		return nil
	})

	// then: authorization is added while existing visibility metadata is preserved
	if err != nil {
		t.Fatalf("interceptor returned error: %v", err)
	}
	if got := captured.Get("authorization"); len(got) != 1 || got[0] != "Bearer jwt-token" {
		t.Fatalf("authorization metadata = %v, want Bearer jwt-token", got)
	}
	if got := captured.Get("x-ontology-visibility"); len(got) != 1 || got[0] != "public" {
		t.Fatalf("visibility metadata = %v, want public", got)
	}
}
