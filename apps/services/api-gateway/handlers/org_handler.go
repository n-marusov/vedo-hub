package handlers

// OrgHandler provides HTTP handlers for organizational model REST endpoints.
// Maps Gin HTTP requests to gRPC org service calls and returns JSON responses.
//
// Route table:
//   GET    /api/v1/groups              → HandleListGroups
//   POST   /api/v1/groups              → HandleCreateGroup
//   GET    /api/v1/groups/:id          → HandleGetGroup
//   PUT    /api/v1/groups/:id          → HandleUpdateGroup
//   DELETE /api/v1/groups/:id          → HandleDeleteGroup
//   GET    /api/v1/groups/:id/subgroups → HandleListChildGroups
//   GET    /api/v1/groups/:id/projects   → HandleListGroupProjects
//   GET    /api/v1/projects            → HandleListProjects
//   POST   /api/v1/projects            → HandleCreateProject
//   GET    /api/v1/projects/:id        → HandleGetProject
//   PUT    /api/v1/projects/:id        → HandleUpdateProject
//   DELETE /api/v1/projects/:id        → HandleDeleteProject
//   POST   /api/v1/projects/:id/fork   → HandleForkProject
//   GET    /api/v1/projects/:id/members         → HandleListMembers
//   POST   /api/v1/projects/:id/members         → HandleAddMember
//   PUT    /api/v1/projects/:id/members/:userId → HandleUpdateMemberRole
//   DELETE /api/v1/projects/:id/members/:userId → HandleRemoveMember
//   GET    /api/v1/groups/:id/members             → HandleListMembers
//   PUT    /api/v1/projects/:id/visibility      → HandleSetVisibility
//   GET    /api/v1/projects/:id/visibility      → HandleGetVisibility
//   GET    /api/v1/projects/:id/policies        → HandleListPolicies
//   POST   /api/v1/projects/:id/policies        → HandleCreatePolicy
//   DELETE /api/v1/projects/:id/policies/:policyId → HandleDeletePolicy

import (
	"log/slog"
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"

	"vedo-core/src/services/api-gateway/auth"
	"vedo-core/src/services/api-gateway/models"
	"vedo-core/src/services/api-gateway/proxy"
	authv1 "vedo-core/src/services/shared/proto/auth/v1"
)

// OrgHandler handles org management HTTP endpoints via gRPC backend calls.
type OrgHandler struct {
	orgClient *proxy.OrgServiceClient
}

// NewOrgHandler creates a new OrgHandler with the given gRPC org client.
func NewOrgHandler(orgClient *proxy.OrgServiceClient) *OrgHandler {
	return &OrgHandler{orgClient: orgClient}
}

// extractToken extracts the Bearer token from the Authorization header.
func extractToken(c *gin.Context) string {
	return c.GetHeader("Authorization")
}

// ============================================================================
// Group Handlers
// ============================================================================

func (h *OrgHandler) HandleListGroups(c *gin.Context) {
	token := extractToken(c)

	resp, err := h.orgClient.ListGroups(c.Request.Context(), &authv1.ListGroupsRequest{
		Search: c.Query("search"),
	}, token)
	if err != nil {
		c.JSON(http.StatusInternalServerError, models.ErrorResponse{
			Error: models.ErrorDetail{Code: "GRPC_ERROR", Message: err.Error()},
		})
		return
	}
	c.JSON(http.StatusOK, gin.H{"data": resp.GetGroups()})
}

func (h *OrgHandler) HandleCreateGroup(c *gin.Context) {
	token := extractToken(c)

	var req struct {
		Name        string `json:"name"`
		Label       string `json:"label"` // deprecated — use name
		Description string `json:"description"`
		ParentID    string `json:"parent_id"`
		Visibility  string `json:"visibility"`
		Slug        string `json:"slug"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		slog.Warn("http.org.create_group.invalid_request", "error", err.Error())
		c.JSON(http.StatusBadRequest, models.ErrorResponse{
			Error: models.ErrorDetail{Code: "INVALID_REQUEST", Message: err.Error()},
		})
		return
	}

	// Canonical field is "name"; accept legacy "label" as fallback.
	groupName := req.Name
	if groupName == "" && req.Label != "" {
		groupName = req.Label
		slog.Warn("http.org.deprecated_label_name",
			"label", req.Label,
		)
	}

	slog.Info("http.org.create_group.request",
		"name", groupName,
		"visibility", req.Visibility,
		"parent_id", req.ParentID,
	)

	resp, err := h.orgClient.CreateGroup(c.Request.Context(), &authv1.CreateGroupRequest{
		Name:           groupName,
		Description:    req.Description,
		ParentId:       req.ParentID,
		OrganizationId: c.GetString(string(auth.CtxKeyTenantID)),
		Visibility:     req.Visibility,
		Slug:           req.Slug,
	}, token)
	if err != nil {
		st, ok := status.FromError(err)
		if ok {
			httpCode, errCode := mapGrpcCodeToHTTP(st.Code())
			slog.Error("http.org.create_group.grpc_error",
				"grpc_code", st.Code(),
				"http_code", httpCode,
				"error", st.Message(),
			)
			c.JSON(httpCode, models.ErrorResponse{
				Error: models.ErrorDetail{Code: errCode, Message: st.Message()},
			})
		} else {
			slog.Error("http.org.create_group.error", "error", err.Error())
			c.JSON(http.StatusInternalServerError, models.ErrorResponse{
				Error: models.ErrorDetail{Code: "GRPC_ERROR", Message: err.Error()},
			})
		}
		return
	}

	group := resp.GetGroup()
	slog.Info("http.org.create_group.success",
		"group_id", group.GetId(),
		"name", groupName,
	)
	c.JSON(http.StatusCreated, gin.H{"data": group})
}

// mapGrpcCodeToHTTP maps a gRPC status code to an HTTP status code and error code string.
func mapGrpcCodeToHTTP(grpcCode codes.Code) (int, string) {
	switch grpcCode {
	case codes.PermissionDenied:
		return http.StatusForbidden, "FORBIDDEN"
	case codes.NotFound:
		return http.StatusNotFound, "NOT_FOUND"
	case codes.InvalidArgument:
		return http.StatusBadRequest, "INVALID_ARGUMENT"
	case codes.AlreadyExists:
		return http.StatusConflict, "CONFLICT"
	case codes.FailedPrecondition:
		return http.StatusBadRequest, "FAILED_PRECONDITION"
	default:
		return http.StatusInternalServerError, "INTERNAL"
	}
}

func (h *OrgHandler) HandleGetGroup(c *gin.Context) {
	token := extractToken(c)
	id := c.Param("id")

	resp, err := h.orgClient.GetGroup(c.Request.Context(), id, token)
	if err != nil {
		// Fallback: resolve a group name/slug against the caller-visible list.
		if list, listErr := h.orgClient.ListGroups(c.Request.Context(), &authv1.ListGroupsRequest{Search: id}, token); listErr == nil {
			for _, g := range list.GetGroups() {
				if g.GetId() == id || strings.EqualFold(g.GetName(), id) || strings.EqualFold(g.GetSlug(), id) {
					if resolved, getErr := h.orgClient.GetGroup(c.Request.Context(), g.GetId(), token); getErr == nil {
						resp, err = resolved, nil
						id = g.GetId()
						break
					}
				}
			}
		}
	}
	if err != nil {
		c.JSON(http.StatusNotFound, models.ErrorResponse{
			Error: models.ErrorDetail{Code: "NOT_FOUND", Message: "Group not found"},
		})
		return
	}
	if !h.enforceScopeRead(c, resp.GetGroup().GetId(), token) {
		return
	}
	c.JSON(http.StatusOK, gin.H{"data": resp.GetGroup()})
}

func (h *OrgHandler) HandleUpdateGroup(c *gin.Context) {
	token := extractToken(c)
	id := c.Param("id")

	var req struct {
		Label       string `json:"label"`
		Description string `json:"description"`
		Visibility  string `json:"visibility"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, models.ErrorResponse{
			Error: models.ErrorDetail{Code: "INVALID_REQUEST", Message: err.Error()},
		})
		return
	}

	slog.Debug("http.org.update_group",
		"id", id,
		"name", req.Label,
		"visibility", req.Visibility,
	)

	resolvedID := h.resolveGroupID(c, token, id)
	resp, err := h.orgClient.UpdateGroup(c.Request.Context(), &authv1.UpdateGroupRequest{
		Id:          resolvedID,
		Name:        req.Label,
		Description: req.Description,
		Visibility:  req.Visibility,
	}, token)
	if err != nil {
		writeOrgGrpcError(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"data": resp.GetGroup()})
}

func (h *OrgHandler) HandleDeleteGroup(c *gin.Context) {
	token := extractToken(c)
	id := c.Param("id")

	resolvedID := h.resolveGroupID(c, token, id)
	_, err := h.orgClient.DeleteGroup(c.Request.Context(), resolvedID, token)
	if err != nil {
		writeOrgGrpcError(c, err)
		return
	}
	c.Status(http.StatusNoContent)
}

// HandleListGroupProjects serves GET /api/v1/groups/:id/projects. It accepts a
// group UUID or slug (e.g. vedo-demos), enforces read access (403 on denial)
// and returns projects from the group and its descendant subgroups.
func (h *OrgHandler) HandleListGroupProjects(c *gin.Context) {
	token := extractToken(c)
	rawID := strings.TrimSpace(c.Param("id"))

	groupResp, err := h.orgClient.GetGroup(c.Request.Context(), rawID, token)
	if err != nil {
		// Fallback: resolve group slug/name against the caller-visible list.
		if list, listErr := h.orgClient.ListGroups(c.Request.Context(), &authv1.ListGroupsRequest{Search: rawID}, token); listErr == nil {
			for _, g := range list.GetGroups() {
				if g.GetId() == rawID || strings.EqualFold(g.GetName(), rawID) || strings.EqualFold(g.GetSlug(), rawID) {
					if resolved, getErr := h.orgClient.GetGroup(c.Request.Context(), g.GetId(), token); getErr == nil {
						groupResp, err = resolved, nil
						break
					}
				}
			}
		}
	}
	if err != nil || groupResp.GetGroup() == nil {
		c.JSON(http.StatusNotFound, models.ErrorResponse{
			Error: models.ErrorDetail{Code: "NOT_FOUND", Message: "Group not found"},
		})
		return
	}
	group := groupResp.GetGroup()
	if !h.enforceScopeRead(c, group.GetId(), token) {
		return
	}

	groupsResp, err := h.orgClient.ListGroups(c.Request.Context(), &authv1.ListGroupsRequest{}, token)
	if err != nil {
		c.JSON(http.StatusInternalServerError, models.ErrorResponse{
			Error: models.ErrorDetail{Code: "GRPC_ERROR", Message: err.Error()},
		})
		return
	}
	projectsResp, err := h.orgClient.ListProjects(c.Request.Context(), &authv1.ListProjectsRequest{}, token)
	if err != nil {
		c.JSON(http.StatusInternalServerError, models.ErrorResponse{
			Error: models.ErrorDetail{Code: "GRPC_ERROR", Message: err.Error()},
		})
		return
	}
	groups := groupSummariesFromScopes(groupsResp.GetGroups())
	projects := filterProjectsByGroup(projectSummariesFromScopes(projectsResp.GetProjects()), groups, group.GetId())
	items := make([]gin.H, 0, len(projects))
	for _, p := range projects {
		items = append(items, projectSummaryPayload(p, groupNameByID(groups, p.ParentID)))
	}
	slog.Debug("http.org.group_projects",
		"group_id", group.GetId(),
		"input_kind", classifyProjectIdentifier(rawID),
		"project_count", len(items),
		"trace_id", c.GetHeader("X-Trace-Id"),
	)
	c.JSON(http.StatusOK, gin.H{"projects": items})
}

// handleListProjectsByGroup filters GET /api/v1/projects by group_id (UUID or
// slug), including descendant subgroup projects.
func (h *OrgHandler) handleListProjectsByGroup(c *gin.Context, token, rawGroup string) {
	groupID := h.resolveGroupID(c, token, rawGroup)
	groupResp, err := h.orgClient.GetGroup(c.Request.Context(), groupID, token)
	if err != nil || groupResp.GetGroup() == nil {
		c.JSON(http.StatusNotFound, models.ErrorResponse{
			Error: models.ErrorDetail{Code: "NOT_FOUND", Message: "Group not found"},
		})
		return
	}
	group := groupResp.GetGroup()
	if !h.enforceScopeRead(c, group.GetId(), token) {
		return
	}
	groupsResp, err := h.orgClient.ListGroups(c.Request.Context(), &authv1.ListGroupsRequest{}, token)
	if err != nil {
		c.JSON(http.StatusInternalServerError, models.ErrorResponse{
			Error: models.ErrorDetail{Code: "GRPC_ERROR", Message: err.Error()},
		})
		return
	}
	projectsResp, err := h.orgClient.ListProjects(c.Request.Context(), &authv1.ListProjectsRequest{
		Search: c.Query("search"),
	}, token)
	if err != nil {
		c.JSON(http.StatusInternalServerError, models.ErrorResponse{
			Error: models.ErrorDetail{Code: "GRPC_ERROR", Message: err.Error()},
		})
		return
	}
	groups := groupSummariesFromScopes(groupsResp.GetGroups())
	filtered := filterProjectsByGroup(projectSummariesFromScopes(projectsResp.GetProjects()), groups, group.GetId())

	page := atoi(c.Query("page"), 1)
	if page < 1 {
		page = 1
	}
	perPage := atoi(c.Query("perPage"), 10)
	if perPage <= 0 {
		perPage = 10
	}
	start := (page - 1) * perPage
	if start > len(filtered) {
		start = len(filtered)
	}
	end := start + perPage
	if end > len(filtered) {
		end = len(filtered)
	}
	items := make([]gin.H, 0, end-start)
	for _, p := range filtered[start:end] {
		items = append(items, projectSummaryPayload(p, groupNameByID(groups, p.ParentID)))
	}
	c.JSON(http.StatusOK, gin.H{"data": items, "total": len(filtered)})
}

func (h *OrgHandler) HandleListChildGroups(c *gin.Context) {
	token := extractToken(c)
	parentID := c.Param("id")

	resp, err := h.orgClient.ListChildGroups(c.Request.Context(), parentID, token)
	if err != nil {
		c.JSON(http.StatusInternalServerError, models.ErrorResponse{
			Error: models.ErrorDetail{Code: "GRPC_ERROR", Message: err.Error()},
		})
		return
	}
	c.JSON(http.StatusOK, gin.H{"data": resp.GetGroups()})
}

// ============================================================================
// Project Handlers
// ============================================================================

func (h *OrgHandler) HandleListProjects(c *gin.Context) {
	token := extractToken(c)
	if groupFilter := strings.TrimSpace(c.Query("group_id")); groupFilter != "" {
		h.handleListProjectsByGroup(c, token, groupFilter)
		return
	}

	resp, err := h.orgClient.ListProjects(c.Request.Context(), &authv1.ListProjectsRequest{
		Search:  c.Query("search"),
		SortBy:  c.Query("sortBy"),
		SortDir: c.Query("sortDir"),
		Page:    int32(atoi(c.Query("page"), 1)),
		PerPage: int32(atoi(c.Query("perPage"), 10)),
	}, token)
	if err != nil {
		c.JSON(http.StatusInternalServerError, models.ErrorResponse{
			Error: models.ErrorDetail{Code: "GRPC_ERROR", Message: err.Error()},
		})
		return
	}
	c.JSON(http.StatusOK, gin.H{"data": resp.GetProjects(), "total": resp.GetTotal()})
}

func (h *OrgHandler) HandleCreateProject(c *gin.Context) {
	token := extractToken(c)

	var req struct {
		Name        string `json:"name"`
		Label       string `json:"label"` // deprecated — use name
		Description string `json:"description"`
		GroupID     string `json:"group_id"`
		Visibility  string `json:"visibility"`
		Slug        string `json:"slug"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		slog.Warn("http.org.create_project.invalid_request", "error", err.Error())
		c.JSON(http.StatusBadRequest, models.ErrorResponse{
			Error: models.ErrorDetail{Code: "INVALID_REQUEST", Message: err.Error()},
		})
		return
	}

	// Canonical field is "name"; accept legacy "label" as fallback.
	projectName := req.Name
	if projectName == "" && req.Label != "" {
		projectName = req.Label
		slog.Warn("http.org.deprecated_label_project_name",
			"label", req.Label,
		)
	}

	slog.Info("http.org.create_project.request",
		"name", projectName,
		"group_id", req.GroupID,
		"visibility", req.Visibility,
	)

	resp, err := h.orgClient.CreateProject(c.Request.Context(), &authv1.CreateProjectRequest{
		Name:           projectName,
		Description:    req.Description,
		GroupId:        req.GroupID,
		OrganizationId: c.GetString(string(auth.CtxKeyTenantID)),
		Visibility:     req.Visibility,
		Slug:           req.Slug,
	}, token)
	if err != nil {
		st, ok := status.FromError(err)
		if ok {
			httpCode, errCode := mapGrpcCodeToHTTP(st.Code())
			slog.Error("http.org.create_project.grpc_error",
				"grpc_code", st.Code(),
				"http_code", httpCode,
				"error", st.Message(),
			)
			c.JSON(httpCode, models.ErrorResponse{
				Error: models.ErrorDetail{Code: errCode, Message: st.Message()},
			})
		} else {
			slog.Error("http.org.create_project.error", "error", err.Error())
			c.JSON(http.StatusInternalServerError, models.ErrorResponse{
				Error: models.ErrorDetail{Code: "GRPC_ERROR", Message: err.Error()},
			})
		}
		return
	}

	project := resp.GetProject()
	slog.Info("http.org.create_project.success",
		"project_id", project.GetId(),
		"name", projectName,
		"visibility", project.GetVisibility(),
		"ontology_id", project.GetOntologyId(),
	)
	c.JSON(http.StatusCreated, gin.H{"data": project})
}

func (h *OrgHandler) HandleGetProject(c *gin.Context) {
	token := extractToken(c)
	id := strings.TrimSpace(c.Param("id"))
	if id == "" {
		c.JSON(http.StatusBadRequest, models.ErrorResponse{
			Error: models.ErrorDetail{Code: "INVALID_REQUEST", Message: "Project identifier is required"},
		})
		return
	}

	resp, err := h.orgClient.GetProject(c.Request.Context(), id, token)
	if err == nil {
		if !h.enforceScopeRead(c, resp.GetProject().GetId(), token) {
			return
		}
		c.JSON(http.StatusOK, gin.H{"data": resp.GetProject()})
		return
	}

	// Fallback: resolve slug or paired ontology id against caller-visible
	// projects, then re-issue the canonical lookup. Only the input kind is
	// logged (never the raw slug/name).
	inputKind := classifyProjectIdentifier(id)
	slog.Debug("http.org.project.resolve",
		"input_kind", inputKind,
		"outcome", "fallback",
	)
	listResp, listErr := h.orgClient.ListProjects(c.Request.Context(), &authv1.ListProjectsRequest{
		Search:  id,
		PerPage: 100,
	}, token)
	if listErr == nil {
		if resolvedID, ok := matchProjectIdentifier(listResp.GetProjects(), id); ok {
			resp, err = h.orgClient.GetProject(c.Request.Context(), resolvedID, token)
			if err == nil {
				if !h.enforceScopeRead(c, resp.GetProject().GetId(), token) {
					return
				}
				slog.Debug("http.org.project.resolve",
					"input_kind", inputKind,
					"outcome", "found",
				)
				c.JSON(http.StatusOK, gin.H{"data": resp.GetProject()})
				return
			}
		}
	}

	slog.Warn("http.org.project.resolve_failed",
		"input_kind", inputKind,
		"outcome", "not_found",
		"trace_id", c.GetHeader("X-Trace-Id"),
	)
	c.JSON(http.StatusNotFound, models.ErrorResponse{
		Error: models.ErrorDetail{Code: "NOT_FOUND", Message: "Project not found"},
	})
}

func (h *OrgHandler) HandleUpdateProject(c *gin.Context) {
	token := extractToken(c)
	id := c.Param("id")

	var req struct {
		Label       string `json:"label"`
		Description string `json:"description"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, models.ErrorResponse{
			Error: models.ErrorDetail{Code: "INVALID_REQUEST", Message: err.Error()},
		})
		return
	}

	resolvedID := h.resolveProjectID(c, token, id)
	resp, err := h.orgClient.UpdateProject(c.Request.Context(), &authv1.UpdateProjectRequest{
		Id:          resolvedID,
		Name:        req.Label,
		Description: req.Description,
	}, token)
	if err != nil {
		writeOrgGrpcError(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"data": resp.GetProject()})
}

func (h *OrgHandler) HandleDeleteProject(c *gin.Context) {
	token := extractToken(c)
	id := c.Param("id")

	resolvedID := h.resolveProjectID(c, token, id)
	_, err := h.orgClient.DeleteProject(c.Request.Context(), resolvedID, token)
	if err != nil {
		writeOrgGrpcError(c, err)
		return
	}
	c.Status(http.StatusNoContent)
}

func (h *OrgHandler) HandleForkProject(c *gin.Context) {
	start := time.Now()
	traceID := c.GetHeader("X-Trace-Id")
	sourceProjectID := c.Param("id")
	token := extractToken(c)

	resp, err := h.orgClient.ForkProject(c.Request.Context(), &authv1.ForkProjectRequest{
		SourceProjectId: sourceProjectID,
		OrganizationId:  c.GetString(string(auth.CtxKeyTenantID)),
	}, token)
	if err != nil {
		slog.Error("fork.endpoint.failed", "source", sourceProjectID, "trace_id", traceID, "error", err)
		// Map gRPC error to HTTP status
		st, ok := status.FromError(err)
		if ok {
			switch st.Code() {
			case codes.PermissionDenied, codes.Unauthenticated:
				code := forkDeniedCode(st.Message())
				if code != "FORBIDDEN_CROSS_TENANT_ACCESS" {
					code = "FORBIDDEN_OBJECT_NOT_FOUND_OR_ACCESS_DENIED"
				}
				c.JSON(http.StatusForbidden, models.ErrorResponse{
					Error: models.ErrorDetail{Code: code, Message: "No read access to source project"},
				})
				return
			case codes.NotFound:
				c.JSON(http.StatusForbidden, models.ErrorResponse{
					Error: models.ErrorDetail{Code: "FORBIDDEN_OBJECT_NOT_FOUND_OR_ACCESS_DENIED", Message: "No read access to source project"},
				})
				return
			case codes.Unavailable:
				c.JSON(http.StatusServiceUnavailable, models.ErrorResponse{
					Error: models.ErrorDetail{Code: "SERVICE_UNAVAILABLE", Message: "Service temporarily unavailable, please retry"},
				})
				return
			}
		}
		c.JSON(http.StatusInternalServerError, models.ErrorResponse{
			Error: models.ErrorDetail{Code: "GRPC_ERROR", Message: err.Error()},
		})
		return
	}

	proj := resp.GetProject()
	c.JSON(http.StatusCreated, gin.H{
		"project_id":          proj.GetId(),
		"ontology_id":         proj.GetOntologyId(),
		"upstream_project_id": proj.GetUpstreamProjectId(),
	})

	slog.Info("fork.endpoint.completed", "source", sourceProjectID, "project_id", proj.GetId(), "trace_id", traceID, "duration_ms", time.Since(start).Milliseconds())
}

// enforceScopeRead verifies the caller can read the given scope. On denial it
// writes 403 with a non-disclosure error code and returns false.
func (h *OrgHandler) enforceScopeRead(c *gin.Context, scopeID, token string) bool {
	if scopeID == "" || h.orgClient == nil {
		return true
	}
	userID := c.GetString(string(auth.CtxKeyUserID))
	if userID == "" {
		userID = c.GetHeader("X-User-Id")
	}
	if userID == "" {
		slog.Warn("http.org.object_access.missing_identity",
			"scope", scopeID,
			"path", c.Request.URL.Path,
			"trace_id", c.GetHeader("X-Trace-Id"),
		)
		c.JSON(http.StatusForbidden, models.ErrorResponse{
			Error: models.ErrorDetail{Code: "FORBIDDEN_OBJECT_NOT_FOUND_OR_ACCESS_DENIED", Message: "Access to resource denied"},
		})
		return false
	}
	resp, err := h.orgClient.CheckAccess(c.Request.Context(), &authv1.CheckAccessRequest{
		UserId: userID,
		Scope:  scopeID,
		Action: "read_scope",
	}, token)
	if err != nil {
		slog.Warn("http.org.object_access.check_failed",
			"user_id", userID,
			"scope", scopeID,
			"error", err.Error(),
			"trace_id", c.GetHeader("X-Trace-Id"),
		)
		c.JSON(http.StatusForbidden, models.ErrorResponse{
			Error: models.ErrorDetail{Code: "FORBIDDEN_OBJECT_NOT_FOUND_OR_ACCESS_DENIED", Message: "Access to resource denied"},
		})
		return false
	}
	if !resp.GetAllowed() {
		code := "FORBIDDEN_OBJECT_NOT_FOUND_OR_ACCESS_DENIED"
		if strings.Contains(resp.GetReason(), "FORBIDDEN_CROSS_TENANT_ACCESS") {
			code = "FORBIDDEN_CROSS_TENANT_ACCESS"
		}
		slog.Warn("authorization.denied",
			"user_id", userID,
			"method", c.Request.Method,
			"path", c.Request.URL.Path,
			"object_id", scopeID,
			"decision", "deny",
			"error_code", code,
			"trace_id", c.GetHeader("X-Trace-Id"),
		)
		c.JSON(http.StatusForbidden, models.ErrorResponse{
			Error: models.ErrorDetail{Code: code, Message: "Access to resource denied"},
		})
		return false
	}
	return true
}

// resolveScopeID resolves a project or group identifier (id, name, slug).
func (h *OrgHandler) resolveScopeID(c *gin.Context, token, raw string) string {
	if id := h.resolveProjectID(c, token, raw); id != raw {
		return id
	}
	return h.resolveGroupID(c, token, raw)
}

// resolveProjectID maps a path identifier (id, paired ontology id, slug or name)
// to the canonical project scope id.
func (h *OrgHandler) resolveProjectID(c *gin.Context, token, raw string) string {
	if resp, err := h.orgClient.GetProject(c.Request.Context(), raw, token); err == nil {
		if id := resp.GetProject().GetId(); id != "" {
			return id
		}
	}
	list, err := h.orgClient.ListProjects(c.Request.Context(), &authv1.ListProjectsRequest{
		Search:  raw,
		PerPage: 100,
	}, token)
	if err == nil {
		if id, ok := matchProjectIdentifier(list.GetProjects(), raw); ok {
			return id
		}
	}
	return raw
}

func (h *OrgHandler) resolveGroupID(c *gin.Context, token, raw string) string {
	list, err := h.orgClient.ListGroups(c.Request.Context(), &authv1.ListGroupsRequest{Search: raw}, token)
	if err != nil {
		return raw
	}
	for _, g := range list.GetGroups() {
		if g.GetId() == raw || strings.EqualFold(g.GetName(), raw) || strings.EqualFold(g.GetSlug(), raw) {
			return g.GetId()
		}
	}
	return raw
}

// writeMembershipGrpcError maps membership-management errors; non-Owner
// callers are reported as insufficient role (consistent BFLA code).
func writeMembershipGrpcError(c *gin.Context, err error) {
	if st, ok := status.FromError(err); ok && st.Code() == codes.PermissionDenied &&
		strings.Contains(st.Message(), "FORBIDDEN_ADMIN_ONLY") {
		c.JSON(http.StatusForbidden, models.ErrorResponse{
			Error: models.ErrorDetail{Code: "FORBIDDEN_INSUFFICIENT_ROLE", Message: "Insufficient role for this operation"},
		})
		return
	}
	writeOrgGrpcError(c, err)
}

// writeOrgGrpcError maps org-service gRPC errors to HTTP status + domain code.
func writeOrgGrpcError(c *gin.Context, err error) {
	st, ok := status.FromError(err)
	if !ok {
		c.JSON(http.StatusInternalServerError, models.ErrorResponse{
			Error: models.ErrorDetail{Code: "GRPC_ERROR", Message: err.Error()},
		})
		return
	}
	httpCode, fallbackCode := mapGrpcCodeToHTTP(st.Code())
	code := fallbackCode
	if domain := forkDeniedCode(st.Message()); domain != "FORBIDDEN_OBJECT_NOT_FOUND_OR_ACCESS_DENIED" ||
		strings.Contains(st.Message(), "FORBIDDEN_OBJECT_NOT_FOUND_OR_ACCESS_DENIED") {
		code = domain
	} else if strings.HasPrefix(st.Message(), "SCOPE_NOT_FOUND") {
		code = "NOT_FOUND"
	}
	switch st.Code() {
	case codes.Unavailable:
		httpCode = http.StatusServiceUnavailable
	case codes.DeadlineExceeded:
		httpCode = http.StatusGatewayTimeout
	case codes.NotFound:
		httpCode = http.StatusNotFound
	case codes.PermissionDenied:
		httpCode = http.StatusForbidden
	}
	c.JSON(httpCode, models.ErrorResponse{
		Error: models.ErrorDetail{Code: code, Message: st.Message()},
	})
}

func forkDeniedCode(statusMessage string) string {
	if idx := strings.Index(statusMessage, ":"); idx > 0 {
		candidate := strings.TrimSpace(statusMessage[:idx])
		if strings.HasPrefix(candidate, "FORBIDDEN_") {
			return candidate
		}
	}
	return "FORBIDDEN_OBJECT_NOT_FOUND_OR_ACCESS_DENIED"
}

// HandleMoveProject transfers a Project from one Group to another.
//
// PUT /api/v1/projects/:id/move  { target_group_id: "..." }
//
// Idempotency-Key is required (enforced by middleware).
// RBAC: Only Owner of both source and target groups can move.
// Audit: emits project.moved event with object_id, target_group_id.
//
// @debt (M5): Uncomment gRPC path once `buf generate` regenerates
// protobuf Go types for MoveProjectRequest/Response. Current stub returns 501.
func (h *OrgHandler) HandleMoveProject(c *gin.Context) {
	traceID := c.GetHeader("X-Trace-Id")
	projectID := c.Param("id")

	slog.Warn("move.endpoint.not_implemented",
		"project_id", projectID,
		"trace_id", traceID,
		"hint", "awaiting buf generate for MoveProject proto types",
	)

	c.JSON(http.StatusNotImplemented, models.ErrorResponse{
		Error: models.ErrorDetail{
			Code:    "NOT_IMPLEMENTED",
			Message: "Project move endpoint is pending protobuf code generation. Run `buf generate` and wire the gRPC path.",
		},
	})

	// @debt (M5): gRPC path (uncomment after buf generate):
	// token := extractToken(c)
	// var req struct {
	// 	TargetGroupID string `json:"target_group_id"`
	// }
	// if err := c.ShouldBindJSON(&req); err != nil {
	// 	c.JSON(http.StatusBadRequest, models.ErrorResponse{
	// 		Error: models.ErrorDetail{Code: "INVALID_REQUEST", Message: err.Error()},
	// 	})
	// 	return
	// }
	// resp, err := h.orgClient.MoveProject(c.Request.Context(), &authv1.MoveProjectRequest{
	// 	ProjectId:     projectID,
	// 	TargetGroupId: req.TargetGroupID,
	// }, token)
	// ... (map gRPC error codes to HTTP, same pattern as ForkProject)
	// c.JSON(http.StatusOK, gin.H{"project": resp.GetProject()})
}

// ============================================================================
// Member Handlers
// ============================================================================

func (h *OrgHandler) HandleListMembers(c *gin.Context) {
	token := extractToken(c)
	scope := h.resolveScopeID(c, token, c.Param("id"))

	resp, err := h.orgClient.ListMembers(c.Request.Context(), scope, token)
	if err != nil {
		writeOrgGrpcError(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"data": resp.GetMembers()})
}

func (h *OrgHandler) HandleAddMember(c *gin.Context) {
	token := extractToken(c)
	scope := h.resolveScopeID(c, token, c.Param("id"))

	var req struct {
		UserID string `json:"user_id"`
		Role   string `json:"role"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, models.ErrorResponse{
			Error: models.ErrorDetail{Code: "INVALID_REQUEST", Message: err.Error()},
		})
		return
	}

	resp, err := h.orgClient.AddMember(c.Request.Context(), &authv1.AddMemberRequest{
		Scope:  scope,
		UserId: req.UserID,
		Role:   req.Role,
	}, token)
	if err != nil {
		writeMembershipGrpcError(c, err)
		return
	}
	c.JSON(http.StatusCreated, gin.H{"data": resp.GetMember()})
}

func (h *OrgHandler) HandleUpdateMemberRole(c *gin.Context) {
	token := extractToken(c)
	scope := h.resolveScopeID(c, token, c.Param("id"))
	userID := c.Param("userId")

	var req struct {
		Role string `json:"role"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, models.ErrorResponse{
			Error: models.ErrorDetail{Code: "INVALID_REQUEST", Message: err.Error()},
		})
		return
	}

	resp, err := h.orgClient.UpdateMemberRole(c.Request.Context(), &authv1.UpdateMemberRoleRequest{
		Scope:  scope,
		UserId: userID,
		Role:   req.Role,
	}, token)
	if err != nil {
		writeMembershipGrpcError(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"data": resp.GetMember()})
}

func (h *OrgHandler) HandleRemoveMember(c *gin.Context) {
	token := extractToken(c)
	scope := h.resolveScopeID(c, token, c.Param("id"))
	userID := c.Param("userId")

	_, err := h.orgClient.RemoveMember(c.Request.Context(), &authv1.RemoveMemberRequest{
		Scope:  scope,
		UserId: userID,
	}, token)
	if err != nil {
		writeMembershipGrpcError(c, err)
		return
	}
	c.Status(http.StatusNoContent)
}

// ============================================================================
// Visibility Handlers
// ============================================================================

func (h *OrgHandler) HandleSetVisibility(c *gin.Context) {
	token := extractToken(c)
	scope := h.resolveScopeID(c, token, c.Param("id"))

	var req struct {
		Visibility string `json:"visibility"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, models.ErrorResponse{
			Error: models.ErrorDetail{Code: "INVALID_REQUEST", Message: err.Error()},
		})
		return
	}

	_, err := h.orgClient.SetVisibility(c.Request.Context(), &authv1.SetVisibilityRequest{
		Scope:      scope,
		Visibility: req.Visibility,
	}, token)
	if err != nil {
		writeOrgGrpcError(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"status": "ok"})
}

func (h *OrgHandler) HandleGetVisibility(c *gin.Context) {
	token := extractToken(c)
	scope := h.resolveScopeID(c, token, c.Param("id"))

	resp, err := h.orgClient.GetVisibility(c.Request.Context(), scope, token)
	if err != nil {
		c.JSON(http.StatusInternalServerError, models.ErrorResponse{
			Error: models.ErrorDetail{Code: "GRPC_ERROR", Message: err.Error()},
		})
		return
	}
	c.JSON(http.StatusOK, gin.H{"visibility": resp.GetVisibility()})
}

// ============================================================================
// Policy Handlers
// ============================================================================

func (h *OrgHandler) HandleListPolicies(c *gin.Context) {
	token := extractToken(c)
	scope := h.resolveScopeID(c, token, c.Param("id"))

	resp, err := h.orgClient.ListPolicies(c.Request.Context(), scope, token)
	if err != nil {
		c.JSON(http.StatusInternalServerError, models.ErrorResponse{
			Error: models.ErrorDetail{Code: "GRPC_ERROR", Message: err.Error()},
		})
		return
	}
	c.JSON(http.StatusOK, gin.H{"data": resp.GetPolicies()})
}

func (h *OrgHandler) HandleCreatePolicy(c *gin.Context) {
	token := extractToken(c)
	scope := h.resolveScopeID(c, token, c.Param("id"))

	var req struct {
		Pattern map[string]string `json:"pattern"`
		Right   string            `json:"right"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, models.ErrorResponse{
			Error: models.ErrorDetail{Code: "INVALID_REQUEST", Message: err.Error()},
		})
		return
	}

	_, err := h.orgClient.CreatePolicy(c.Request.Context(), &authv1.CreatePolicyRequest{
		Scope:   scope,
		Pattern: req.Pattern,
		Right:   req.Right,
	}, token)
	if err != nil {
		writeOrgGrpcError(c, err)
		return
	}
	c.JSON(http.StatusCreated, gin.H{"status": "ok"})
}

func (h *OrgHandler) HandleDeletePolicy(c *gin.Context) {
	token := extractToken(c)
	scope := h.resolveScopeID(c, token, c.Param("id"))
	policyID := c.Param("policyId")

	_, err := h.orgClient.DeletePolicy(c.Request.Context(), &authv1.DeletePolicyRequest{
		Scope:    scope,
		PolicyId: policyID,
	}, token)
	if err != nil {
		writeOrgGrpcError(c, err)
		return
	}
	c.Status(http.StatusNoContent)
}

// atoi parses an int from a string, returning the default on error.
func atoi(s string, defaultVal int) int {
	if s == "" {
		return defaultVal
	}
	n := 0
	for _, c := range s {
		if c < '0' || c > '9' {
			return defaultVal
		}
		n = n*10 + int(c-'0')
	}
	return n
}
