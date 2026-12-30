// @hlv:artifact introspection-handler implements REQ-FR-agent.model.retrieve
// @ctx: Scope-limited ontology introspection for the query builder and agent
// model fragments (US-query.introspection.load-schema,
// ADR-DES.INTEGRATION.agent-model-access).
package handlers

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/gin-gonic/gin"

	"vedo-core/src/services/api-gateway/auth"
	"vedo-core/src/services/api-gateway/models"
)

// FragmentAuditEvent is emitted for every introspection fragment retrieval.
type FragmentAuditEvent struct {
	Event     string `json:"event"`
	EventID   string `json:"event_id"`
	ProjectID string `json:"project_id"`
	Branch    string `json:"branch"`
	Commit    string `json:"commit"`
	UserID    string `json:"user_id"`
	Scope     string `json:"scope"`
	Result    string `json:"result"`
	TraceID   string `json:"trace_id"`
	Timestamp string `json:"timestamp"`
}

// FragmentAuditLogger records fragment retrieval audit events.
type FragmentAuditLogger func(event FragmentAuditEvent)

// DefaultFragmentAuditLogger emits structured audit logs.
func DefaultFragmentAuditLogger(event FragmentAuditEvent) {
	slog.Info("audit.fragment.retrieved",
		"event_id", event.EventID,
		"project_id", event.ProjectID,
		"branch", event.Branch,
		"commit", event.Commit,
		"user_id", event.UserID,
		"scope", event.Scope,
		"result", event.Result,
		"trace_id", event.TraceID,
	)
}

// IntrospectionClass is the scope-limited class fragment.
type IntrospectionClass struct {
	ID      string   `json:"id"`
	IRI     string   `json:"iri"`
	Label   string   `json:"label"`
	Comment string   `json:"comment,omitempty"`
	Parents []string `json:"parents,omitempty"`
}

// IntrospectionProperty is the scope-limited property fragment.
type IntrospectionProperty struct {
	ID           string   `json:"id"`
	IRI          string   `json:"iri"`
	Label        string   `json:"label"`
	PropertyType string   `json:"property_type"`
	Domains      []string `json:"domains,omitempty"`
	XsdType      string   `json:"xsd_type,omitempty"`
}

// IntrospectionResponse is the schema fragment returned by
// GET /api/v1/projects/:id/introspection.
type IntrospectionResponse struct {
	ProjectID         string                  `json:"project_id"`
	Branch            string                  `json:"branch"`
	Commit            string                  `json:"commit,omitempty"`
	Classes           []IntrospectionClass    `json:"classes"`
	Properties        []IntrospectionProperty `json:"properties"`
	Datatypes         []string                `json:"datatypes"`
	RelationshipTypes []string                `json:"relationship_types"`
	GeneratedAt       string                  `json:"generated_at"`
}

// IntrospectionHandler serves scope-limited schema fragments.
type IntrospectionHandler struct {
	ontologyBaseURL string
	httpClient      *http.Client
	audit           FragmentAuditLogger
}

// NewIntrospectionHandler creates an introspection handler for ontology-service.
func NewIntrospectionHandler(ontologyBaseURL string) *IntrospectionHandler {
	if ontologyBaseURL == "" {
		ontologyBaseURL = "http://localhost:8082"
	}
	return &IntrospectionHandler{
		ontologyBaseURL: strings.TrimRight(ontologyBaseURL, "/"),
		httpClient:      &http.Client{Timeout: 10 * time.Second},
		audit:           DefaultFragmentAuditLogger,
	}
}

// SetAuditLogger overrides the audit sink (used by tests).
func (h *IntrospectionHandler) SetAuditLogger(logger FragmentAuditLogger) {
	h.audit = logger
}

// HandleIntrospection handles GET /api/v1/projects/:id/introspection.
func (h *IntrospectionHandler) HandleIntrospection(c *gin.Context) {
	start := time.Now()
	traceID := c.GetHeader("X-Trace-Id")
	projectID := c.Param("id")
	userID := c.GetHeader("X-User-Id")
	branch := c.Query("branch")
	if branch == "" {
		branch = c.Query("ref")
	}
	if branch == "" {
		branch = "main"
	}
	commit := c.GetHeader("X-Commit-Id")

	slog.Debug("introspection.request",
		"project_id", projectID,
		"branch", branch,
		"commit", commit,
		"user_id", userID,
		"trace_id", traceID,
	)

	emitAudit := func(result string) {
		if h.audit == nil {
			return
		}
		h.audit(FragmentAuditEvent{
			Event:     "fragment.retrieved",
			EventID:   fmt.Sprintf("introspection-%d", time.Now().UnixNano()),
			ProjectID: projectID,
			Branch:    branch,
			Commit:    commit,
			UserID:    userID,
			Scope:     auth.CapabilityRead,
			Result:    result,
			TraceID:   traceID,
			Timestamp: time.Now().UTC().Format(time.RFC3339),
		})
	}

	if projectID == "" {
		emitAudit("rejected_missing_project")
		c.JSON(http.StatusBadRequest, models.ErrorResponse{
			Error: models.ErrorDetail{
				Code:    "GATEWAY-MISSING-PROJECT-ID",
				Message: "Project ID is required.",
			},
		})
		return
	}

	// Capability scope enforcement for machine principals. Human tokens carry
	// no capability scopes and keep role-based access.
	capabilities := c.GetStringSlice(string(auth.CtxKeyCapabilities))
	if len(capabilities) > 0 && !auth.HasCapability(capabilities, auth.CapabilityRead) {
		slog.Warn("introspection.denied_scope",
			"project_id", projectID,
			"user_id", userID,
			"trace_id", traceID,
		)
		emitAudit("denied_scope")
		c.JSON(http.StatusForbidden, models.ErrorResponse{
			Error: models.ErrorDetail{
				Code:    "FORBIDDEN_CAPABILITY_SCOPE",
				Message: "Capability scope 'read' is required for model fragments.",
			},
		})
		return
	}

	// Reject whole-ontology export over the fragment surface.
	if isWholeOntologyRequest(c) {
		slog.Warn("introspection.denied_whole_ontology",
			"project_id", projectID,
			"user_id", userID,
			"trace_id", traceID,
		)
		emitAudit("denied_whole_ontology")
		c.JSON(http.StatusForbidden, models.ErrorResponse{
			Error: models.ErrorDetail{
				Code:    "FORBIDDEN_WHOLE_ONTOLOGY_EXPORT",
				Message: "Introspection returns scoped schema fragments only; whole-ontology export is not permitted.",
			},
		})
		return
	}

	// Reject foreign project references and draft-bound requests.
	if foreignProject := requestForeignProject(c, projectID); foreignProject != "" {
		slog.Warn("introspection.denied_foreign_project",
			"project_id", projectID,
			"requested_project_id", foreignProject,
			"user_id", userID,
			"trace_id", traceID,
		)
		emitAudit("denied_foreign_project")
		c.JSON(http.StatusForbidden, models.ErrorResponse{
			Error: models.ErrorDetail{
				Code:    "FORBIDDEN_FOREIGN_PROJECT",
				Message: "Model fragments are limited to the routed project; foreign projects and drafts are rejected.",
			},
		})
		return
	}
	if isDraftRequest(c, branch) {
		slog.Warn("introspection.denied_draft",
			"project_id", projectID,
			"branch", branch,
			"user_id", userID,
			"trace_id", traceID,
		)
		emitAudit("denied_draft")
		c.JSON(http.StatusForbidden, models.ErrorResponse{
			Error: models.ErrorDetail{
				Code:    "FORBIDDEN_DRAFT_ACCESS",
				Message: "Introspection cannot read foreign or draft ontology state.",
			},
		})
		return
	}

	classes, err := h.fetchClasses(c.Request.Context(), projectID)
	if err != nil {
		h.writeUpstreamError(c, "classes", err, traceID, emitAudit)
		return
	}
	properties, err := h.fetchProperties(c.Request.Context(), projectID)
	if err != nil {
		h.writeUpstreamError(c, "properties", err, traceID, emitAudit)
		return
	}

	datatypes := collectDatatypes(properties)
	relationshipTypes := collectRelationshipTypes(properties)

	resp := IntrospectionResponse{
		ProjectID:         projectID,
		Branch:            branch,
		Commit:            commit,
		Classes:           classes,
		Properties:        properties,
		Datatypes:         datatypes,
		RelationshipTypes: relationshipTypes,
		GeneratedAt:       time.Now().UTC().Format(time.RFC3339),
	}

	// Full TBox schema is cacheable for 5 minutes (REQ-FR-ui.experience.sparql-gui-search).
	c.Header("Cache-Control", "private, max-age=300")
	c.Header("Vary", "Authorization, X-Branch")
	emitAudit("ok")
	slog.Info("introspection.completed",
		"project_id", projectID,
		"branch", branch,
		"classes", len(classes),
		"properties", len(properties),
		"duration_ms", time.Since(start).Milliseconds(),
		"trace_id", traceID,
	)
	c.JSON(http.StatusOK, resp)
}

func (h *IntrospectionHandler) writeUpstreamError(
	c *gin.Context,
	resource string,
	err error,
	traceID string,
	emitAudit func(string),
) {
	if apiErr, ok := err.(*upstreamHTTPError); ok && apiErr.status == http.StatusNotFound {
		emitAudit("not_found")
		c.JSON(http.StatusNotFound, models.ErrorResponse{
			Error: models.ErrorDetail{
				Code:    "GATEWAY-PROJECT-NOT-FOUND",
				Message: "Project ontology not found or not accessible.",
			},
		})
		return
	}
	slog.Error("introspection.upstream_failed",
		"resource", resource,
		"error", err,
		"trace_id", traceID,
	)
	emitAudit("error")
	c.JSON(http.StatusBadGateway, models.ErrorResponse{
		Error: models.ErrorDetail{
			Code:    "GATEWAY-UPSTREAM-UNAVAILABLE",
			Message: "Ontology service is unavailable.",
		},
	})
}

type upstreamHTTPError struct {
	status int
	msg    string
}

func (e *upstreamHTTPError) Error() string { return e.msg }

type paginatedItems[T any] struct {
	Items []T `json:"items"`
	Total int `json:"total"`
}

func (h *IntrospectionHandler) fetchPage(ctx context.Context, path string, out any) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, h.ontologyBaseURL+path, nil)
	if err != nil {
		return err
	}
	resp, err := h.httpClient.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return &upstreamHTTPError{status: resp.StatusCode, msg: fmt.Sprintf("upstream %s returned %d", path, resp.StatusCode)}
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, 2<<20))
	if err != nil {
		return err
	}
	return json.Unmarshal(body, out)
}

func (h *IntrospectionHandler) fetchClasses(ctx context.Context, projectID string) ([]IntrospectionClass, error) {
	const perPage = 100
	all := make([]IntrospectionClass, 0)
	for page := range 10 {
		path := fmt.Sprintf("/api/v1/ontologies/%s/classes?page=%d&per_page=%d", url.PathEscape(projectID), page, perPage)
		var payload paginatedItems[struct {
			ID      string   `json:"id"`
			Label   string   `json:"label"`
			Comment string   `json:"comment"`
			Parents []string `json:"parents"`
		}]
		if err := h.fetchPage(ctx, path, &payload); err != nil {
			return nil, err
		}
		for _, item := range payload.Items {
			all = append(all, IntrospectionClass{
				ID:      item.ID,
				IRI:     canonicalOntologyIRI(projectID, item.ID),
				Label:   item.Label,
				Comment: item.Comment,
				Parents: item.Parents,
			})
		}
		if len(payload.Items) < perPage || len(all) >= payload.Total {
			break
		}
	}
	return all, nil
}

func (h *IntrospectionHandler) fetchProperties(ctx context.Context, projectID string) ([]IntrospectionProperty, error) {
	const perPage = 100
	all := make([]IntrospectionProperty, 0)
	for page := range 10 {
		path := fmt.Sprintf("/api/v1/ontologies/%s/properties?page=%d&per_page=%d", url.PathEscape(projectID), page, perPage)
		var payload paginatedItems[struct {
			ID           string   `json:"id"`
			Label        string   `json:"label"`
			PropertyType string   `json:"property_type"`
			XsdType      string   `json:"xsd_type"`
			Domains      []string `json:"domains"`
		}]
		if err := h.fetchPage(ctx, path, &payload); err != nil {
			return nil, err
		}
		for _, item := range payload.Items {
			all = append(all, IntrospectionProperty{
				ID:           item.ID,
				IRI:          canonicalOntologyIRI(projectID, item.ID),
				Label:        item.Label,
				PropertyType: item.PropertyType,
				Domains:      item.Domains,
				XsdType:      item.XsdType,
			})
		}
		if len(payload.Items) < perPage || len(all) >= payload.Total {
			break
		}
	}
	return all, nil
}

func collectDatatypes(properties []IntrospectionProperty) []string {
	seen := make(map[string]bool)
	out := make([]string, 0)
	for _, prop := range properties {
		dt := prop.XsdType
		if dt == "" {
			continue
		}
		if !strings.Contains(dt, ":") {
			dt = "xsd:" + dt
		}
		if !seen[dt] {
			seen[dt] = true
			out = append(out, dt)
		}
	}
	return out
}

func canonicalOntologyIRI(ontologyID, entityID string) string {
	return fmt.Sprintf("http://vedo.dev/ontology/%s#%s", ontologyID, entityID)
}

func collectRelationshipTypes(properties []IntrospectionProperty) []string {
	seen := make(map[string]bool)
	out := make([]string, 0)
	for _, prop := range properties {
		if prop.PropertyType != "" && prop.PropertyType != "object" {
			continue
		}
		if prop.ID == "" || seen[prop.ID] {
			continue
		}
		seen[prop.ID] = true
		out = append(out, prop.ID)
	}
	return out
}

func isWholeOntologyRequest(c *gin.Context) bool {
	if c.Query("export") != "" || c.Query("full") == "true" || c.Query("whole") == "true" || c.Query("download") != "" {
		return true
	}
	format := strings.ToLower(c.Query("format"))
	switch format {
	case "ttl", "turtle", "owl", "rdf", "rdfxml", "ntriples", "jsonld":
		return true
	}
	accept := strings.ToLower(c.GetHeader("Accept"))
	return strings.Contains(accept, "text/turtle") || strings.Contains(accept, "application/rdf+xml")
}

func requestForeignProject(c *gin.Context, projectID string) string {
	for _, candidate := range []string{c.Query("project_id"), c.Query("pid"), c.GetHeader("X-Project-Id"), c.GetHeader("X-Ontology-Id")} {
		if candidate != "" && candidate != projectID {
			return candidate
		}
	}
	return ""
}

func isDraftRequest(c *gin.Context, branch string) bool {
	if strings.EqualFold(c.GetHeader("X-Ontology-Draft"), "true") {
		return true
	}
	if c.Query("draft") != "" {
		return true
	}
	lowerBranch := strings.ToLower(branch)
	return strings.HasPrefix(lowerBranch, "draft/") || strings.HasPrefix(lowerBranch, "draft-")
}
