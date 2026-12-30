package handlers

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/gin-gonic/gin"
	"google.golang.org/grpc/metadata"

	"vedo-core/src/services/api-gateway/auth"
	"vedo-core/src/services/api-gateway/proxy"
	"vedo-core/src/services/api-gateway/services"
	ai_orchestrationv1 "vedo-core/src/services/shared/proto/ai-orchestration/v1"
)

const (
	maxNLQuestionRunes    = 2000
	maxNLRequestBodyBytes = 16 << 10
)

// NLQueryService is the narrow gRPC surface needed by the NL query handlers.
type NLQueryService interface {
	GenerateQuery(ctx context.Context, req *ai_orchestrationv1.GenerateQueryRequest) (*ai_orchestrationv1.GenerateQueryResponse, error)
	GetQueryPolicy(ctx context.Context, req *ai_orchestrationv1.GetQueryPolicyRequest) (*ai_orchestrationv1.GetQueryPolicyResponse, error)
}

// NLScopeResolver maps a route identifier to canonical project/ontology ids and visibility.
type NLScopeResolver func(ctx context.Context, token, rawID string) (projectID, ontologyID, visibility string, ok bool)

// NLQueryHandler serves project-scoped NL query policy, generation and consent endpoints.
type NLQueryHandler struct {
	ai          NLQueryService
	resolve     NLScopeResolver
	rateLimiter *services.RateLimiter
}

// NewNLQueryHandler creates a handler backed by the gateway org client.
func NewNLQueryHandler(ai NLQueryService, orgClient *proxy.OrgServiceClient) *NLQueryHandler {
	return NewNLQueryHandlerWithResolver(ai, defaultNLScopeResolver(orgClient))
}

// NewNLQueryHandlerWithResolver creates a handler with an injected scope resolver.
func NewNLQueryHandlerWithResolver(ai NLQueryService, resolve NLScopeResolver) *NLQueryHandler {
	return &NLQueryHandler{
		ai:          ai,
		resolve:     resolve,
		rateLimiter: services.NewRateLimiter(1000),
	}
}

func defaultNLScopeResolver(orgClient *proxy.OrgServiceClient) NLScopeResolver {
	return func(ctx context.Context, token, rawID string) (string, string, string, bool) {
		if orgClient == nil || strings.TrimSpace(rawID) == "" {
			return "", "", "", false
		}
		resp, err := orgClient.GetProject(ctx, rawID, token)
		if err == nil && resp.GetProject() != nil {
			project := resp.GetProject()
			ontologyID := project.GetOntologyId()
			if ontologyID == "" {
				ontologyID = project.GetId()
			}
			return project.GetId(), ontologyID, project.GetVisibility(), project.GetId() != ""
		}
		projectID, ontologyID, ok := resolveQueryScope(ctx, orgClient, token, rawID)
		return projectID, ontologyID, "", ok
	}
}

func (h *NLQueryHandler) resolveScope(c *gin.Context) (string, string, string, bool) {
	rawID := strings.TrimSpace(c.Param("id"))
	if rawID == "" {
		return "", "", "", false
	}
	if h.resolve == nil {
		return "", "", "", false
	}
	return h.resolve(c.Request.Context(), bearerToken(c), rawID)
}

func withVisibility(ctx context.Context, visibility string) context.Context {
	if strings.TrimSpace(visibility) == "" {
		visibility = "private"
	}
	return metadata.AppendToOutgoingContext(ctx, "x-ontology-visibility", strings.ToLower(strings.TrimSpace(visibility)))
}

func nlQueryError(c *gin.Context, status int, code, message string) {
	c.JSON(status, gin.H{"error": gin.H{"code": code, "message": message}})
}

func (h *NLQueryHandler) HandlePolicy(c *gin.Context) {
	projectID, ontologyID, visibility, ok := h.resolveScope(c)
	if !ok {
		nlQueryError(c, http.StatusForbidden, auth.ErrObjectNotFoundOrDenied, "Project or ontology not found or access denied.")
		return
	}
	traceID := requestID(c)
	if h.ai == nil {
		nlQueryError(c, http.StatusServiceUnavailable, "GATEWAY-LLM-UNAVAILABLE", "AI service is not available.")
		return
	}
	resp, err := h.ai.GetQueryPolicy(withVisibility(c.Request.Context(), visibility), &ai_orchestrationv1.GetQueryPolicyRequest{
		OntologyId: ontologyID,
		TraceId:    traceID,
	})
	if err != nil {
		aiOrchErrToHTTP(c, err, "nl-policy")
		return
	}
	policyVisibility := resp.GetOntologyVisibility()
	if policyVisibility == "" {
		policyVisibility = visibility
	}
	slog.Debug("nl_query.policy", "project_id", projectID, "ontology_id", ontologyID, "visibility", visibility, "trace_id", traceID)
	c.JSON(http.StatusOK, gin.H{
		"available":           resp.GetAvailable(),
		"external_provider":   resp.GetExternalProvider(),
		"provider_name":       resp.GetProviderName(),
		"providers":           resp.GetProviders(),
		"default_provider":    resp.GetDefaultProvider(),
		"ontology_id":         ontologyID,
		"ontology_visibility": policyVisibility,
		"external_allowed":    resp.GetExternalAllowed(),
		"max_length":          resp.GetMaxLength(),
	})
}

type nlGenerateBody struct {
	Query    string `json:"query"`
	Dialect  string `json:"dialect"`
	Provider string `json:"provider"`
	Model    string `json:"model"`
	Consent  bool   `json:"consent"`
}

func (h *NLQueryHandler) HandleGenerate(c *gin.Context) {
	start := time.Now()
	projectID, ontologyID, visibility, ok := h.resolveScope(c)
	if !ok {
		nlQueryError(c, http.StatusForbidden, auth.ErrObjectNotFoundOrDenied, "Project or ontology not found or access denied.")
		return
	}
	if c.Request.Body != nil {
		c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, maxNLRequestBodyBytes)
	}
	var body nlGenerateBody
	if err := c.ShouldBindJSON(&body); err != nil {
		var maxErr *http.MaxBytesError
		if errors.As(err, &maxErr) {
			nlQueryError(c, http.StatusRequestEntityTooLarge, "GATEWAY-NL-BODY-TOO-LARGE", "Request body exceeds the 16 KiB limit.")
			return
		}
		nlQueryError(c, http.StatusBadRequest, "GATEWAY-INVALID-REQUEST", "Invalid request body.")
		return
	}
	question := strings.TrimSpace(body.Query)
	dialect := strings.ToLower(strings.TrimSpace(body.Dialect))
	if question == "" || (dialect != "sparql" && dialect != "cypher") {
		nlQueryError(c, http.StatusBadRequest, "GATEWAY-INVALID-REQUEST", "query and dialect (sparql|cypher) are required.")
		return
	}
	if utf8.RuneCountInString(question) > maxNLQuestionRunes {
		nlQueryError(c, http.StatusBadRequest, "GATEWAY-NL-QUERY-TOO-LONG", "Query exceeds the maximum length of 2000 characters.")
		return
	}
	if h.ai == nil {
		nlQueryError(c, http.StatusServiceUnavailable, "GATEWAY-LLM-UNAVAILABLE", "AI service is not available.")
		return
	}
	// Rate limit billed LLM generation per authenticated user (or source IP).
	rateLimitKey := requestUserID(c)
	if rateLimitKey == "" {
		rateLimitKey = c.ClientIP()
	}
	allowed, retryAfter := h.rateLimiter.Allow(rateLimitKey, services.ResolveTier(c.GetStringSlice("auth_roles")))
	if !allowed {
		seconds := int(retryAfter.Seconds()) + 1
		slog.Warn("nl_query.rate_limited",
			"user_id", requestUserID(c),
			"project_id", projectID,
			"trace_id", requestID(c),
			"retry_after", seconds,
		)
		c.Header("Retry-After", fmt.Sprintf("%d", seconds))
		nlQueryError(c, http.StatusTooManyRequests, "GATEWAY-RATE-LIMITED", fmt.Sprintf("Rate limit exceeded. Retry after %d seconds.", seconds))
		return
	}
	ctx := withVisibility(c.Request.Context(), visibility)
	traceID := requestID(c)
	policy, err := h.ai.GetQueryPolicy(ctx, &ai_orchestrationv1.GetQueryPolicyRequest{OntologyId: ontologyID, TraceId: traceID})
	if err != nil {
		aiOrchErrToHTTP(c, err, "nl-query-policy")
		return
	}
	if policy.GetExternalProvider() && !policy.GetExternalAllowed() {
		nlQueryError(c, http.StatusForbidden, "LLM-POLICY-BLOCKED", "External LLM access is blocked by policy for this ontology.")
		return
	}
	provider := strings.TrimSpace(body.Provider)
	if provider == "" {
		provider = policy.GetDefaultProvider()
	}
	if provider == "" {
		provider = policy.GetProviderName()
	}
	if len(policy.GetProviders()) > 0 {
		known := false
		for _, candidate := range policy.GetProviders() {
			if candidate.GetId() == provider {
				known = true
				break
			}
		}
		if !known {
			nlQueryError(c, http.StatusBadRequest, "GATEWAY-INVALID-REQUEST", "Unknown LLM provider.")
			return
		}
	}
	if policy.GetExternalProvider() && !body.Consent {
		slog.Warn("nl_query.denied",
			"user_id", requestUserID(c),
			"project_id", projectID,
			"ontology_id", ontologyID,
			"visibility", visibility,
			"provider_name", provider,
			"status", "denied",
			"reason", "consent_required",
			"trace_id", traceID,
		)
		nlQueryError(c, http.StatusForbidden, "GATEWAY-NL-CONSENT-REQUIRED", "Explicit consent is required before sending ontology data to an external LLM.")
		return
	}
	resp, err := h.ai.GenerateQuery(ctx, &ai_orchestrationv1.GenerateQueryRequest{
		OntologyId: ontologyID,
		Question:   question,
		Dialect:    dialect,
		Model:      body.Model,
		Provider:   provider,
		TraceId:    traceID,
	})
	if err != nil {
		slog.Warn("nl_query.denied",
			"user_id", requestUserID(c),
			"project_id", projectID,
			"ontology_id", ontologyID,
			"provider_name", provider,
			"status", "denied",
			"reason", "provider_error",
			"trace_id", traceID,
		)
		aiOrchErrToHTTP(c, err, "nl-query-generate")
		return
	}
	slog.Info("nl_query.generated",
		"user_id", requestUserID(c),
		"project_id", projectID,
		"ontology_id", ontologyID,
		"visibility", visibility,
		"provider_name", resp.GetProviderName(),
		"dialect", dialect,
		"tokens_used", resp.GetTokensUsed(),
		"status", "ok",
		"duration_ms", time.Since(start).Milliseconds(),
		"trace_id", traceID,
	)
	c.JSON(http.StatusOK, gin.H{
		"query":             resp.GetQuery(),
		"dialect":           resp.GetDialect(),
		"provider_name":     resp.GetProviderName(),
		"external_provider": resp.GetExternalProvider(),
		"tokens_used":       resp.GetTokensUsed(),
	})
}

type nlConsentBody struct {
	Decision     string `json:"decision"`
	ProviderName string `json:"provider_name"`
}

func (h *NLQueryHandler) HandleConsent(c *gin.Context) {
	projectID, ontologyID, visibility, ok := h.resolveScope(c)
	if !ok {
		nlQueryError(c, http.StatusForbidden, auth.ErrObjectNotFoundOrDenied, "Project or ontology not found or access denied.")
		return
	}
	var body nlConsentBody
	if err := c.ShouldBindJSON(&body); err != nil {
		nlQueryError(c, http.StatusBadRequest, "GATEWAY-INVALID-REQUEST", "Invalid consent body.")
		return
	}
	decision := strings.ToLower(strings.TrimSpace(body.Decision))
	if decision != "granted" && decision != "denied" {
		nlQueryError(c, http.StatusBadRequest, "GATEWAY-INVALID-REQUEST", "decision must be granted or denied.")
		return
	}
	slog.Info("nl_query.consent.recorded",
		"user_id", requestUserID(c),
		"project_id", projectID,
		"ontology_id", ontologyID,
		"visibility", visibility,
		"provider_name", strings.TrimSpace(body.ProviderName),
		"decision", decision,
		"status", decision,
		"trace_id", requestID(c),
	)
	c.JSON(http.StatusOK, gin.H{"status": "ok", "decision": decision})
}
