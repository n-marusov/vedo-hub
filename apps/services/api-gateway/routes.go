package main

import (
	"database/sql"
	"embed"
	"io/fs"
	"log/slog"
	"net/http"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/gin-gonic/gin"

	"vedo-core/src/services/api-gateway/handlers"
	"vedo-core/src/services/api-gateway/middleware"
	"vedo-core/src/services/api-gateway/models"
	"vedo-core/src/services/api-gateway/proxy"
)

//go:embed docs/openapi.json
var openAPISpec []byte

// deprecationSunset returns the SunsetConfig applied to the legacy
// /api/v1/ontologies/* surface (ADR-DES.API.rest-gitlab-alignment). Routes
// stay active — headers only; removal happens in the REST API GitLab
// Alignment Migration (M10/M11).
func deprecationSunset() middleware.SunsetConfig {
	return middleware.SunsetConfig{
		SunsetDate:   time.Date(2026, 8, 1, 0, 0, 0, 0, time.UTC),
		Deprecated:   true,
		MigrationURL: "https://docs.vedo.io/api/migration-guide",
	}
}

//go:embed swagger/*
var swaggerEmbedFS embed.FS

// swaggerFS is the pre-computed http.FileSystem rooted at swagger/.
// Initialised in init() via fs.Sub. Nil pointer = panic (programmer error).
var swaggerFS http.FileSystem

func init() {
	sub, err := fs.Sub(swaggerEmbedFS, "swagger")
	if err != nil {
		panic("swagger embed init: " + err.Error())
	}
	swaggerFS = http.FS(sub)
}

// RegisterRoutes defines all API route groups and wires them to the proxy handlers.
// The proxies are configured via environment variables pointing to upstream services.
//
// Gin's trie-based router forbids mixing wildcards (`+"`"+`/*path`) with named params
// (`+"`"+`:id`) or static segments at the same level. We therefore register every
// proxied endpoint explicitly instead of using a catch-all wildcard. Unknown
// `/api/v1/*` paths fall through to `r.NoRoute` (set up by the caller) which
// returns a uniform `GATEWAY-NOT-FOUND` error.
func RegisterRoutes(r *gin.Engine, grpcPool *proxy.GrpcClientPool) {
	RegisterRoutesWithDatabases(r, grpcPool, nil, nil)
}

// RegisterRoutesWithDatabases wires the API routes with optional PostgreSQL
// databases: gatewayDB persists gateway-owned dev stores (vedo_gateway) and
// queryDB persists the saved-query library and exports (vedo_queries). A nil
// database keeps the corresponding stores in memory.
func RegisterRoutesWithDatabases(r *gin.Engine, grpcPool *proxy.GrpcClientPool, gatewayDB, queryDB *sql.DB) {
	// Refinement history is package-level state; attach the gateway database
	// (nil keeps the in-memory fallback).
	handlers.AttachRefinementDB(gatewayDB)

	// Initialize upstream proxies (HTTP reverse proxy — legacy, being replaced by gRPC)
	ontologyProxy := mustNewProxy(
		getEnv("ONTOLOGY_SERVICE_URL", "http://localhost:8082"),
		"ontology-service",
	)
	versioningProxy := mustNewProxy(
		getEnv("VERSIONING_SERVICE_URL", "http://localhost:8083"),
		"versioning-service",
	)

	// Create gRPC service clients for backend communication.
	ontologyGrpc := proxy.NewOntologyServiceClient(grpcPool, proxy.GrpcAddrOntology)
	versioningGrpc := proxy.NewVersioningServiceClient(grpcPool, proxy.GrpcAddrVersioning)
	authGrpc := proxy.NewAuthServiceClient(grpcPool, getEnv("GRPC_AUTH_ADDR", proxy.GrpcAddrAuth))
	aiOrchGrpc := proxy.NewAIOrchestrationServiceClient(grpcPool, proxy.GrpcAddrAIOrch)

	_ = versioningGrpc
	_ = authGrpc

	// API v1 routes — auth middleware applied at engine level (see main.go)
	api := r.Group("/api/v1")

	// Org management routes — groups, projects, members, visibility, policies.
	orgClient := proxy.NewOrgServiceClient(grpcPool, getEnv("GRPC_AUTH_ADDR", proxy.GrpcAddrAuth))
	orgHandler := handlers.NewOrgHandler(orgClient)

	// Idempotency middleware for org write endpoints (REQ-FUN.API.write-idempotency).
	// Uses in-memory store by default; Redis backend when REDIS_URL is set.
	idemStore := middleware.NewMemIdempotencyStore()
	idemMiddleware := middleware.Idempotency(&middleware.IdempotencyConfig{
		Store:         idemStore,
		CriticalPaths: []string{"/api/v1/groups/", "/api/v1/projects/", "/api/v1/ontologies/"}, // org + draft write paths require Idempotency-Key
	})

	api.GET("/groups", orgHandler.HandleListGroups)
	api.GET("/groups/:id", orgHandler.HandleGetGroup)
	api.GET("/groups/:id/subgroups", orgHandler.HandleListChildGroups)
	api.GET("/groups/:id/projects", orgHandler.HandleListGroupProjects)
	api.GET("/groups/:id/members", orgHandler.HandleListMembers)

	api.GET("/projects", orgHandler.HandleListProjects)
	api.GET("/projects/:id", orgHandler.HandleGetProject)

	// Dashboard, inbox, and authenticated search aggregation.
	inboxStore := handlers.NewInboxStoreWithDB(gatewayDB)
	if strings.EqualFold(getEnv("VEDO_DEV_SEED", ""), "true") {
		handlers.SeedDevInbox(inboxStore)
	}
	scopeSource := handlers.NewOrgScopeSource(orgClient)
	inboxHandler := handlers.NewInboxHandler(inboxStore)
	dashboardHandler := handlers.NewDashboardHandler(
		scopeSource,
		inboxStore,
		getEnv("VERSIONING_SERVICE_URL", "http://localhost:8083"),
		getEnv("COMMENTING_SERVICE_URL", "http://localhost:8087"),
	)
	searchHandler := handlers.NewSearchHandlerWithSources(
		scopeSource,
		getEnv("ONTOLOGY_SERVICE_URL", "http://localhost:8082"),
		getEnv("VERSIONING_SERVICE_URL", "http://localhost:8083"),
		getEnv("COMMENTING_SERVICE_URL", "http://localhost:8087"),
	)
	api.GET("/dashboard", dashboardHandler.HandleGetDashboard)
	api.GET("/inbox", inboxHandler.HandleList)
	api.GET("/inbox/counters", inboxHandler.HandleCounters)
	api.PUT("/inbox/:id/read", inboxHandler.HandleMarkRead)
	api.POST("/inbox/:id/read", inboxHandler.HandleMarkRead)
	api.PUT("/inbox/:id/done", inboxHandler.HandleMarkDone)
	api.POST("/inbox/:id/done", inboxHandler.HandleMarkDone)
	api.GET("/search", searchHandler.HandleSearch)

	// Project-scoped validation endpoints (real wiring to ontology-service).
	validationHandler := handlers.NewValidationHandler(
		orgClient,
		getEnv("ONTOLOGY_SERVICE_URL", "http://localhost:8082"),
	)
	validationHandler.AttachDB(gatewayDB)
	api.POST("/projects/:id/repository/validate", validationHandler.HandleRunProjectValidation)
	api.GET("/projects/:id/repository/validation/checks", validationHandler.HandleListChecks)
	api.POST("/projects/:id/repository/validation/checks/rerun", validationHandler.HandleRerunChecks)
	api.GET("/projects/:id/repository/validation/history", validationHandler.HandleHistory)
	api.GET("/versioning/tags", handlers.HandleListTags)

	api.GET("/projects/:id/members", orgHandler.HandleListMembers)
	api.GET("/projects/:id/visibility", orgHandler.HandleGetVisibility)
	api.GET("/projects/:id/policies", orgHandler.HandleListPolicies)

	// Org write endpoints with idempotency middleware
	orgWrite := api.Group("")
	orgWrite.Use(idemMiddleware)

	orgWrite.POST("/groups", orgHandler.HandleCreateGroup)
	orgWrite.PUT("/groups/:id", orgHandler.HandleUpdateGroup)
	orgWrite.DELETE("/groups/:id", orgHandler.HandleDeleteGroup)

	orgWrite.POST("/projects", orgHandler.HandleCreateProject)
	orgWrite.PUT("/projects/:id", orgHandler.HandleUpdateProject)
	orgWrite.DELETE("/projects/:id", orgHandler.HandleDeleteProject)

	orgWrite.POST("/projects/:id/members", orgHandler.HandleAddMember)
	orgWrite.PUT("/projects/:id/members/:userId", orgHandler.HandleUpdateMemberRole)
	orgWrite.DELETE("/projects/:id/members/:userId", orgHandler.HandleRemoveMember)

	orgWrite.PUT("/projects/:id/visibility", orgHandler.HandleSetVisibility)
	orgWrite.POST("/projects/:id/policies", orgHandler.HandleCreatePolicy)
	orgWrite.DELETE("/projects/:id/policies/:policyId", orgHandler.HandleDeletePolicy)

	orgWrite.POST("/projects/:id/fork", orgHandler.HandleForkProject)
	orgWrite.PUT("/projects/:id/move", orgHandler.HandleMoveProject)

	// Workspace draft persistence (KI-071): stored in vedo_gateway, never
	// proxied to ontology-service. Route stays under orgWrite so it requires
	// an Idempotency-Key and keeps legacy Sunset deprecation headers.
	draftHandler := handlers.NewDraftHandler(gatewayDB)
	orgWrite.PUT("/ontologies/:id/draft",
		middleware.SunsetHeader(deprecationSunset()),
		handlers.RequireObjectAccess(orgClient),
		draftHandler.HandlePutDraft,
	)
	// TODO (Task 3.1): after `buf generate` regenerates protobuf Go types for
	// MoveProjectRequest/Response, uncomment the gRPC path in HandleMoveProject
	// and wire the auth-service implementation.

	// Planned contract stubs (501 + x-vedo-status: planned) per
	// ADR-DES.API.rest-gitlab-alignment. These endpoints are part of the
	// target GitLab-aligned surface but are not implemented until M10 (MR
	// workflow) and M11 (publishing pipeline). Stubs stabilise the API
	// contract for consumers and test authors without shipping fake logic.
	plannedStub := func(milestone string) gin.HandlerFunc {
		return func(c *gin.Context) {
			slog.Debug("api-gateway planned stub accessed",
				"path", c.Request.URL.Path,
				"milestone", milestone,
			)
			c.Header("x-vedo-status", "planned")
			c.JSON(http.StatusNotImplemented, gin.H{
				"message":       "Not implemented — planned for " + milestone,
				"x_vedo_status": "planned",
			})
		}
	}
	registerPlannedStub := func(method, path, milestone string) {
		switch method {
		case http.MethodGet:
			api.GET(path, plannedStub(milestone))
		case http.MethodPost:
			api.POST(path, plannedStub(milestone))
		case http.MethodPut:
			api.PUT(path, plannedStub(milestone))
		case http.MethodPatch:
			api.PATCH(path, plannedStub(milestone))
		case http.MethodDelete:
			api.DELETE(path, plannedStub(milestone))
		default:
			slog.Error("api-gateway planned stub registration failed",
				"path", path,
				"method", method,
				"reason", "unsupported method",
			)
			return
		}
		slog.Debug("api-gateway route registered",
			"path", path,
			"method", method,
			"status_code", http.StatusNotImplemented,
		)
		slog.Info("api-gateway planned stub registered",
			"path", path,
			"method", method,
			"milestone", milestone,
			"status_code", http.StatusNotImplemented,
		)
	}
	// Project-scoped releases (M11) are proxied below.
	// Merge requests (M10) are proxied to versioning-service below.
	registerPlannedStub(http.MethodGet, "/projects/:id/protected_branches", "M10")
	registerPlannedStub(http.MethodPost, "/projects/:id/protected_branches", "M10")

	// Query experience (M6/M8): introspection, saved-query library, and
	// user-scoped query export jobs are implemented below.

	// ABox operations (M8) are implemented below.

	// Social hub (M15) and deployments (M11) are proxied below.

	// Agent capabilities (M16) are implemented below.

	// MCP audit API (M6/M16) is implemented below.

	// Agent sandboxes, create-only proposals, deterministic gate, policy and
	// audit (M16). Proposals go through the real branch → commit pipeline.
	agentPipeline := handlers.NewProposalPipeline(
		getEnv("VERSIONING_SERVICE_URL", "http://localhost:8083"),
		getEnv("ONTOLOGY_SERVICE_URL", "http://localhost:8082"),
	)
	agentHandler := handlers.NewAgentHandler(agentPipeline)
	agentHandler.AttachDB(gatewayDB)
	api.GET("/projects/:id/agent/sandboxes", agentHandler.HandleListSandboxes)
	api.POST("/projects/:id/agent/sandboxes", agentHandler.HandleCreateSandbox)
	api.GET("/projects/:id/agent/sandboxes/:sandboxId", agentHandler.HandleGetSandbox)
	api.POST("/projects/:id/agent/sandboxes/:sandboxId/proposals", agentHandler.HandleCreateProposal)
	api.POST("/projects/:id/agent/sandboxes/:sandboxId/proposals/:proposalId/accept", agentHandler.HandleAcceptProposal)
	api.POST("/projects/:id/agent/sandboxes/:sandboxId/gate", agentHandler.HandleRunGate)
	api.GET("/projects/:id/agent/policy", agentHandler.HandleGetPolicy)
	api.PUT("/projects/:id/agent/policy", agentHandler.HandleUpdatePolicy)
	api.GET("/projects/:id/agent/audit", agentHandler.HandleAudit)
	slog.Info("api-gateway planned stubs retired",
		"paths", "/projects/:id/agent/*",
		"handler", "agent",
	)

	// Social Hub (M15) — proxied to social-service. DOI/release storage stays
	// in publisher-service; social-service owns stars, issues, profiles, etc.
	socialProxy := mustNewProxy(
		getEnv("SOCIAL_SERVICE_URL", "http://localhost:8094"),
		"social-service",
	)
	api.GET("/projects/:id/star", gin.WrapH(socialProxy))
	api.POST("/projects/:id/star", gin.WrapH(socialProxy))
	api.DELETE("/projects/:id/star", gin.WrapH(socialProxy))
	api.GET("/projects/:id/issues", gin.WrapH(socialProxy))
	api.POST("/projects/:id/issues", gin.WrapH(socialProxy))
	api.GET("/projects/:id/issues/:issueId", gin.WrapH(socialProxy))
	api.GET("/projects/:id/issue_templates", gin.WrapH(socialProxy))
	api.GET("/public/profiles/:handle", gin.WrapH(socialProxy))
	api.GET("/public/profiles/:handle/ontologies", gin.WrapH(socialProxy))
	api.PUT("/authors/:handle/ontologies", gin.WrapH(socialProxy))
	api.GET("/authors/:handle/sponsorship_tiers", gin.WrapH(socialProxy))
	api.POST("/authors/:handle/sponsorships", gin.WrapH(socialProxy))
	api.GET("/commissions", gin.WrapH(socialProxy))
	api.POST("/commissions/:commissionId/payout", gin.WrapH(socialProxy))
	slog.Info("api-gateway planned stubs retired",
		"paths", "/projects/:id/star, /projects/:id/issues, /public/profiles, /commissions",
		"handler", "social-proxy",
	)

	// Public browse proxy (published snapshots only, anonymous read) — the
	// gateway strips the `/public` prefix so public-browse-api keeps its
	// canonical `/api/v1/ontologies/*` contract. Draft/branch data is never
	// served here; only snapshots registered with the public reader.
	publicBrowseProxy := mustNewProxy(
		getEnv("PUBLIC_BROWSE_API_URL", "http://localhost:8087"),
		"public-browse-api",
	)
	publicBrowseHandler := func(stripPrefix string) gin.HandlerFunc {
		return func(c *gin.Context) {
			req := c.Request.Clone(c.Request.Context())
			urlCopy := *req.URL
			urlCopy.Path = strings.Replace(urlCopy.Path, stripPrefix, "/api/v1", 1)
			if urlCopy.RawPath != "" {
				urlCopy.RawPath = strings.Replace(urlCopy.RawPath, stripPrefix, "/api/v1", 1)
			}
			req.URL = &urlCopy
			publicBrowseProxy.ServeHTTP(c.Writer, req)
		}
	}
	api.GET("/public/ontologies", publicBrowseHandler("/api/v1/public"))
	api.GET("/public/ontologies/:id", publicBrowseHandler("/api/v1/public"))
	api.GET("/public/ontologies/:id/class-tree", publicBrowseHandler("/api/v1/public"))
	api.GET("/public/search", publicBrowseHandler("/api/v1/public"))
	slog.Info("api-gateway public browse proxy registered",
		"paths", "/api/v1/public/ontologies, /api/v1/public/search",
		"handler", "public-browse-proxy",
	)

	// Project-scoped releases (M11) — proxied to publisher-service.
	publisherProxy := mustNewProxy(
		getEnv("PUBLISHER_SERVICE_URL", "http://localhost:8086"),
		"publisher-service",
	)
	api.GET("/projects/:id/releases", gin.WrapH(publisherProxy))
	api.POST("/projects/:id/releases", gin.WrapH(publisherProxy))
	api.GET("/projects/:id/releases/:releaseId", gin.WrapH(publisherProxy))
	api.GET("/projects/:id/releases/:releaseId/diff", gin.WrapH(publisherProxy))
	api.POST("/projects/:id/releases/:releaseId/doi", gin.WrapH(publisherProxy))
	api.GET("/projects/:id/releases/:releaseId/citation", gin.WrapH(publisherProxy))
	api.GET("/deployments", gin.WrapH(publisherProxy))
	api.GET("/deployments/:deploymentId", gin.WrapH(publisherProxy))
	api.DELETE("/deployments/:deploymentId", gin.WrapH(publisherProxy))
	api.GET("/projects/:id/deployments", gin.WrapH(publisherProxy))
	api.POST("/projects/:id/deployments", gin.WrapH(publisherProxy))
	slog.Info("api-gateway planned stubs retired",
		"paths", "/projects/:id/releases",
		"handler", "publisher-proxy",
	)

	// Project-scoped ABox operations (M8) — search, branch/commit writes, bulk
	// edit/delete, XLSX export and linked-individual reads.
	aboxHandler := handlers.NewAboxHandler(getEnv("ONTOLOGY_SERVICE_URL", "http://localhost:8082"))
	api.GET("/projects/:id/abox/individuals", aboxHandler.HandleListIndividuals)
	api.POST("/projects/:id/abox/individuals", aboxHandler.HandleCreateIndividual)
	api.GET("/projects/:id/abox/search", aboxHandler.HandleSearchIndividuals)
	api.POST("/projects/:id/abox/bulk_edit", aboxHandler.HandleBulkEdit)
	api.POST("/projects/:id/abox/bulk_delete", aboxHandler.HandleBulkDelete)
	api.POST("/projects/:id/abox/export_xlsx", aboxHandler.HandleExportXlsx)
	api.GET("/projects/:id/abox/individuals/:individualId", aboxHandler.HandleGetIndividual)
	api.PUT("/projects/:id/abox/individuals/:individualId", aboxHandler.HandleUpdateIndividual)
	api.DELETE("/projects/:id/abox/individuals/:individualId", idemMiddleware, aboxHandler.HandleDeleteIndividual)
	api.GET("/projects/:id/abox/individuals/:individualId/links", aboxHandler.HandleIndividualLinks)
	slog.Info("api-gateway planned stubs retired",
		"paths", "/projects/:id/abox/*",
		"handler", "abox",
	)

	// MCP audit API — tenant-admin only, proxied to the MCP server audit store.
	mcpAuditHandler := handlers.NewMcpAuditHandler(getEnv("MCP_SERVER_URL", "http://localhost:8095"))
	mcpAuditHandler.AttachDB(gatewayDB)
	api.GET("/audit/mcp", mcpAuditHandler.HandleListMcpAudit)
	api.GET("/audit/mcp/:auditId", mcpAuditHandler.HandleGetMcpAudit)
	api.POST("/audit/mcp/export", mcpAuditHandler.HandleExportMcpAudit)
	slog.Info("api-gateway planned stubs retired",
		"paths", "/audit/mcp",
		"handler", "mcp-audit",
	)

	// Saved query library and user-scoped query export jobs (M8).
	queryLibraryHandler := handlers.NewQueryLibraryHandler(handlers.NewQueryLibraryStoreWithDB(queryDB))
	api.GET("/projects/:id/saved_queries", queryLibraryHandler.HandleListSavedQueries)
	api.POST("/projects/:id/saved_queries", queryLibraryHandler.HandleCreateSavedQuery)
	api.GET("/projects/:id/saved_queries/:queryId", queryLibraryHandler.HandleGetSavedQuery)
	api.PUT("/projects/:id/saved_queries/:queryId", queryLibraryHandler.HandleUpdateSavedQuery)
	api.DELETE("/projects/:id/saved_queries/:queryId", idemMiddleware, queryLibraryHandler.HandleDeleteSavedQuery)
	api.POST("/user/queries/export", queryLibraryHandler.HandleCreateExport)
	api.GET("/user/queries/export/:jobId", queryLibraryHandler.HandleGetExport)
	api.GET("/user/queries/export/:jobId/download", queryLibraryHandler.HandleDownloadExport)
	slog.Info("api-gateway planned stubs retired",
		"paths", "/projects/:id/saved_queries, /user/queries/export",
		"handler", "query-library",
	)

	// Scope-limited ontology introspection (US-query.introspection.load-schema).
	// Replaces the planned M8 stub; full TBox schema is cached for 5 minutes.
	introspectionHandler := handlers.NewIntrospectionHandler(
		getEnv("ONTOLOGY_SERVICE_URL", "http://localhost:8082"),
	)
	api.GET("/projects/:id/introspection", introspectionHandler.HandleIntrospection)
	slog.Info("api-gateway planned stub retired",
		"path", "/projects/:id/introspection",
		"method", http.MethodGet,
		"handler", "introspection",
	)

	// Ontology REST read handlers — use gRPC.
	// Deprecated per ADR-DES.API.rest-gitlab-alignment: the flat
	// /api/v1/ontologies/* paths are legacy; target structure nests content
	// under /projects/{pid}/repository/*. Routes stay active (headers only),
	// removal happens in the REST API GitLab Alignment Migration (M10/M11).
	ontologyHandler := handlers.NewOntologyHandler(ontologyProxy, ontologyGrpc)

	// Deprecation middleware for all /api/v1/ontologies/* routes
	// (REQ-FUN.API.rest-gitlab-alignment; sunset value per plan).
	ontologyDeprecated := api.Group("")
	ontologyDeprecated.Use(middleware.SunsetHeader(deprecationSunset()))
	ontologyDeprecated.Use(handlers.RequireObjectAccess(orgClient))
	slog.Info("api-gateway deprecated route registered",
		"path", "/api/v1/ontologies/*",
		"sunset", "Sat, 01 Aug 2026 00:00:00 GMT",
		"replacement", "/projects/{pid}/repository/*",
	)

	ontologyDeprecated.GET("/ontologies", ontologyHandler.HandleListOntologies)
	ontologyDeprecated.GET("/ontologies/:id", ontologyHandler.HandleGetOntology)
	ontologyDeprecated.GET("/ontologies/:id/classes", ontologyHandler.HandleListClasses)
	ontologyDeprecated.GET("/ontologies/:id/classes/:classId", ontologyHandler.HandleGetClass)
	ontologyDeprecated.GET("/ontologies/:id/properties", ontologyHandler.HandleListProperties)
	ontologyDeprecated.GET("/ontologies/:id/individuals", ontologyHandler.HandleListIndividuals)

	// Ontology write endpoints (POST/PUT/DELETE) — HTTP proxy (legacy, migrating to gRPC).
	ontologyDeprecated.POST("/ontologies", handlers.RequireBodyTenantMatch(), gin.WrapH(ontologyProxy))
	ontologyDeprecated.PUT("/ontologies/:id", gin.WrapH(ontologyProxy))
	ontologyDeprecated.DELETE("/ontologies/:id", idemMiddleware, gin.WrapH(ontologyProxy))
	ontologyDeprecated.POST("/ontologies/:id/classes", gin.WrapH(ontologyProxy))
	ontologyDeprecated.PUT("/ontologies/:id/classes/:classId", gin.WrapH(ontologyProxy))
	ontologyDeprecated.DELETE("/ontologies/:id/classes/:classId", idemMiddleware, gin.WrapH(ontologyProxy))
	ontologyDeprecated.POST("/ontologies/:id/properties", gin.WrapH(ontologyProxy))
	ontologyDeprecated.PUT("/ontologies/:id/properties/:propertyId", gin.WrapH(ontologyProxy))
	ontologyDeprecated.DELETE("/ontologies/:id/properties/:propertyId", idemMiddleware, gin.WrapH(ontologyProxy))
	ontologyDeprecated.POST("/ontologies/:id/individuals", gin.WrapH(ontologyProxy))
	ontologyDeprecated.POST("/ontologies/:id/annotations", gin.WrapH(ontologyProxy))
	ontologyDeprecated.PUT("/ontologies/:id/individuals/:individualId", gin.WrapH(ontologyProxy))
	ontologyDeprecated.DELETE("/ontologies/:id/individuals/:individualId", idemMiddleware, gin.WrapH(ontologyProxy))
	ontologyDeprecated.GET("/ontologies/:id/export", gin.WrapH(ontologyProxy))
	ontologyDeprecated.POST("/ontologies/:id/import", gin.WrapH(ontologyProxy))
	ontologyDeprecated.POST("/ontologies/:id/validate", gin.WrapH(ontologyProxy))

	// Draft-state coordination is handled by draftHandler above (orgWrite
	// group, Idempotency-Key required, SunsetHeader preserved).

	// Versioning service proxy.
	//
	// Project-scoped (GitLab-aligned) surface per ADR-DES.API.rest-gitlab-alignment §4:
	//   /api/v1/projects/{pid}/repository/commits|branches
	// Legacy /api/v1/versioning/* stays active with deprecation headers during
	// the migration (removal when consumers switch, M10).

	// --- Project-scoped versioning routes ---
	api.POST("/projects/:id/repository/commits", gin.WrapH(versioningProxy))
	api.GET("/projects/:id/repository/commits", gin.WrapH(versioningProxy))
	api.GET("/projects/:id/repository/commits/:sha", gin.WrapH(versioningProxy))
	api.GET("/projects/:id/repository/commits/:sha/diff", gin.WrapH(versioningProxy))
	api.GET("/projects/:id/repository/entities/:entityId/history", gin.WrapH(versioningProxy))
	api.GET("/projects/:id/repository/entities/:entityId/blame", gin.WrapH(versioningProxy))
	api.POST("/projects/:id/repository/branches", gin.WrapH(versioningProxy))
	api.GET("/projects/:id/repository/branches", gin.WrapH(versioningProxy))
	api.GET("/projects/:id/repository/branches/:name", gin.WrapH(versioningProxy))
	api.DELETE("/projects/:id/repository/branches/:name", idemMiddleware, gin.WrapH(versioningProxy))
	// checkout/switch are intentionally NOT exposed on the project-scoped
	// surface (internal-only per F3; removed per GitLab alignment).
	// Merge goes through the MR workflow.
	registerPlannedStub(http.MethodPost, "/projects/:id/repository/branches/merge", "M10")

	// --- Merge request workflow (M10, versioning-service) ---
	api.GET("/merge_requests", gin.WrapH(versioningProxy))
	api.GET("/projects/:id/merge_requests", gin.WrapH(versioningProxy))
	api.POST("/projects/:id/merge_requests", handlers.NewAgentMergeRequestGuard(versioningProxy))
	api.GET("/projects/:id/merge_requests/:iid", gin.WrapH(versioningProxy))
	api.PUT("/projects/:id/merge_requests/:iid", gin.WrapH(versioningProxy))
	api.PUT("/projects/:id/merge_requests/:iid/merge", idemMiddleware, gin.WrapH(versioningProxy))
	api.GET("/projects/:id/merge_requests/:iid/diffs", gin.WrapH(versioningProxy))
	api.GET("/projects/:id/merge_requests/:iid/checks", gin.WrapH(versioningProxy))
	api.POST("/projects/:id/merge_requests/:iid/checks/rerun", gin.WrapH(versioningProxy))
	api.GET("/projects/:id/merge_requests/:iid/approvals", gin.WrapH(versioningProxy))
	api.POST("/projects/:id/merge_requests/:iid/approve", gin.WrapH(versioningProxy))
	api.POST("/projects/:id/merge_requests/:iid/reviews", gin.WrapH(versioningProxy))
	api.GET("/projects/:id/merge_requests/:iid/notes", gin.WrapH(versioningProxy))
	api.POST("/projects/:id/merge_requests/:iid/notes", gin.WrapH(versioningProxy))

	// --- Legacy versioning routes (deprecated, kept during migration) ---
	versioningDeprecated := api.Group("")
	versioningDeprecated.Use(middleware.SunsetHeader(deprecationSunset()))
	versioningDeprecated.POST("/versioning/commits", gin.WrapH(versioningProxy))
	versioningDeprecated.GET("/versioning/commits", gin.WrapH(versioningProxy))
	versioningDeprecated.GET("/versioning/commits/:id", gin.WrapH(versioningProxy))
	versioningDeprecated.GET("/versioning/commits/:id/delta", gin.WrapH(versioningProxy))
	versioningDeprecated.POST("/versioning/commits/:id/checkout", gin.WrapH(versioningProxy))
	versioningDeprecated.POST("/versioning/commits/:id/rollback", gin.WrapH(versioningProxy))

	versioningDeprecated.POST("/versioning/branches", gin.WrapH(versioningProxy))
	versioningDeprecated.GET("/versioning/branches", gin.WrapH(versioningProxy))
	versioningDeprecated.GET("/versioning/branches/:id", gin.WrapH(versioningProxy))
	versioningDeprecated.DELETE("/versioning/branches/:id", gin.WrapH(versioningProxy))
	versioningDeprecated.POST("/versioning/branches/:id/switch", gin.WrapH(versioningProxy))
	versioningDeprecated.POST("/versioning/branches/merge", gin.WrapH(versioningProxy))

	// Legacy object-ID branch access path — object authorization returns 403
	// for unknown/foreign branch IDs (never 404).
	api.GET("/branches/:id", handlers.RequireObjectAccess(orgClient), func(c *gin.Context) {
		c.JSON(http.StatusNotFound, models.ErrorResponse{
			Error: models.ErrorDetail{Code: "NOT_FOUND", Message: "Branch not found"},
		})
	})

	// Query routes — SPARQL/CYPHER with read-only enforcement.
	queryMaxLimit := 1000
	if v := getEnv("QUERY_MAX_LIMIT", ""); v != "" {
		if n, err := strconv.Atoi(v); err == nil && n > 0 {
			queryMaxLimit = n
		}
	}
	queryHandler := handlers.NewQueryHandler(ontologyProxy, queryMaxLimit, ontologyGrpc)
	api.POST("/sparql", handlers.RequireQueryObjectAccess(orgClient), queryHandler.HandleSPARQL)
	api.POST("/cypher", handlers.RequireQueryObjectAccess(orgClient), queryHandler.HandleCYPHER)

	// NL query opt-in endpoints — provider policy, consent-gated generation, consent audit.
	nlQueryHandler := handlers.NewNLQueryHandler(aiOrchGrpc, orgClient)
	api.GET("/projects/:id/query/nl-policy", handlers.RequireObjectAccess(orgClient), nlQueryHandler.HandlePolicy)
	api.POST("/projects/:id/query/generate", handlers.RequireObjectAccess(orgClient), nlQueryHandler.HandleGenerate)
	api.POST("/projects/:id/query/nl-consent", handlers.RequireObjectAccess(orgClient), nlQueryHandler.HandleConsent)

	// Metrics-service proxy — ontology metrics read endpoints (Python FastAPI, port 8084).
	metricsProxy := mustNewProxy(
		getEnv("METRICS_SERVICE_URL", "http://localhost:8084"),
		"metrics-service",
	)
	api.GET("/metrics/ontologies", gin.WrapH(metricsProxy))
	api.GET("/metrics/ontologies/:ontology_id", gin.WrapH(metricsProxy))

	// GraphQL endpoint — proxy to ontology-service
	api.Any("/graphql", gin.WrapH(ontologyProxy))

	// Comment endpoints — resolve project/ontology aliases to the canonical
	// ontology id before proxying to commenting-service (KI-048).
	commentHandler := handlers.NewCommentHandler(
		orgClient,
		getEnv("COMMENTING_SERVICE_URL", "http://localhost:8087"),
	)
	api.GET("/comments/count", commentHandler.HandleCountComments)
	api.GET("/projects/:id/comments", handlers.RequireObjectAccess(orgClient), commentHandler.HandleListComments)
	api.POST("/projects/:id/comments", handlers.RequireObjectAccess(orgClient), commentHandler.HandleCreateComment)
	// Deprecated surface: registered on ontologyDeprecated so the group
	// SunsetHeader middleware applies (same deprecation contract as the
	// rest of the /api/v1/ontologies/* surface).
	ontologyDeprecated.GET("/ontologies/:id/comments", commentHandler.HandleListComments)
	ontologyDeprecated.POST("/ontologies/:id/comments", commentHandler.HandleCreateComment)

	// Create AI orchestration proxy — thin HTTP to gRPC bridge. All AI business
	// logic now lives in the ai-orchestration-service.
	aiOrchProxy := handlers.NewAIOrchProxy(aiOrchGrpc, ontologyGrpc)

	// AI-related routes — proxied to ai-orchestration-service via gRPC.
	// Policy routing and prompt injection defense are handled server-side.
	ontologyDeprecated.POST("/ontologies/:id/generate-from-text", aiOrchProxy.HandleGenerateFromText)
	ontologyDeprecated.POST("/ontologies/:id/ai/suggest-classes", aiOrchProxy.HandleSuggestClasses)
	ontologyDeprecated.POST("/ontologies/:id/ai/suggest-properties", aiOrchProxy.HandleSuggestProperties)
	ontologyDeprecated.POST("/ontologies/:id/ai/suggest-relationships", aiOrchProxy.HandleSuggestRelationships)
	ontologyDeprecated.POST("/ontologies/:id/ai/complete", aiOrchProxy.HandleSuggestClasses) // legacy alias
	ontologyDeprecated.POST("/ontologies/:id/ai/refine", aiOrchProxy.HandleRefine)

	// Document extractor proxy (HTTP — will later migrate to gRPC)
	// Adds X-Ontology-Id header from the path parameter so the downstream
	// service can perform policy checks and usage logging.
	documentExtractorProxy := mustNewProxy(
		getEnv("DOCUMENT_EXTRACTOR_URL", "http://localhost:8092"),
		"document-extractor",
	)
	// Document extraction surface used by the frontend (extraction.ts):
	// /api/v1/documents/{extract,apply,validate}. The legacy ontology-scoped
	// paths are kept with deprecation headers.
	api.POST("/documents/extract", gin.WrapH(documentExtractorProxy))
	api.POST("/documents/apply", gin.WrapH(documentExtractorProxy))
	api.POST("/documents/validate", gin.WrapH(documentExtractorProxy))
	ontologyDeprecated.POST("/ontologies/:id/documents/extract", withOntologyHeader(documentExtractorProxy))
	ontologyDeprecated.POST("/ontologies/:id/documents/extract/batch", withOntologyHeader(documentExtractorProxy))

	// OpenAPI spec — served locally from embedded spec
	api.GET("/openapi.json", func(c *gin.Context) {
		c.Data(http.StatusOK, "application/json", openAPISpec)
	})

	// Docs routes — Swagger UI (dev-only, controlled by ENABLE_SWAGGER_UI).
	// Per ADR-DES.API.swagger-ui-dev-only-strategy: enabled only in dev;
	// staging and production return 404.
	api.GET("/docs", docHandler)
	api.GET("/docs/*filepath", swaggerStaticHandler)

	// Antora documentation proxy — public read-only static site served by
	// docs-antora. The /api/v1/docs namespace is reserved for Swagger UI, so
	// the Antora site lives at /api/v1/documentation/ (trailing slash keeps
	// page-relative links inside the proxied prefix).
	docsProxy := mustNewProxy(
		getEnv("DOCS_ANTORA_URL", "http://docs-antora:8080"),
		"docs-antora",
	)
	docsHandler := func(c *gin.Context) {
		if c.Request.URL.Path == "/api/v1/documentation" {
			target := "/api/v1/documentation/"
			if q := c.Request.URL.RawQuery; q != "" {
				target += "?" + q
			}
			c.Redirect(http.StatusPermanentRedirect, target)
			return
		}
		req := c.Request.Clone(c.Request.Context())
		urlCopy := *req.URL
		urlCopy.Path = strings.TrimPrefix(urlCopy.Path, "/api/v1/documentation")
		if urlCopy.Path == "" {
			urlCopy.Path = "/"
		}
		if urlCopy.RawPath != "" {
			urlCopy.RawPath = strings.TrimPrefix(urlCopy.RawPath, "/api/v1/documentation")
		}
		req.URL = &urlCopy
		docsProxy.ServeHTTP(c.Writer, req)
	}
	api.GET("/documentation", docsHandler)
	api.GET("/documentation/*filepath", docsHandler)

	// NoRoute handler — uniform 404 for unknown /api/v1 routes.
	r.NoRoute(func(c *gin.Context) {
		slog.Warn("route.not_found",
			"method", c.Request.Method,
			"path", c.Request.URL.Path,
			"trace_id", c.GetHeader("X-Trace-Id"),
		)
		c.JSON(http.StatusNotFound, models.ErrorResponse{
			Error: models.ErrorDetail{
				Code:    "GATEWAY-NOT-FOUND",
				Message: "The requested API endpoint does not exist.",
			},
		})
	})
}

// mustNewProxy creates a new proxy or panics on invalid upstream URL.
func mustNewProxy(upstreamURL, serviceName string) *proxy.Proxy {
	p, err := proxy.New(upstreamURL, 0, nil, serviceName)
	if err != nil {
		panic("invalid upstream URL for " + serviceName + ": " + err.Error())
	}
	return p
}

// getEnv returns the value of the environment variable or the fallback.
func getEnv(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}

// isSwaggerUIEnabled checks ENABLE_SWAGGER_UI env var (default: false).
// Swagger UI is a dev-only feature per ADR-DES.API.swagger-ui-dev-only-strategy.
func isSwaggerUIEnabled() bool {
	v := os.Getenv("ENABLE_SWAGGER_UI")
	return v == "true" || v == "1"
}

// docHandler serves the Swagger UI index page when ENABLE_SWAGGER_UI=true,
// otherwise returns 404 with a descriptive error message.
func docHandler(c *gin.Context) {
	if !isSwaggerUIEnabled() {
		slog.Warn("swagger.ui.disabled",
			"trace_id", c.GetHeader("X-Trace-Id"),
			"hint", "set ENABLE_SWAGGER_UI=true to enable Swagger UI in dev",
		)
		c.JSON(http.StatusNotFound, models.ErrorResponse{
			Error: models.ErrorDetail{
				Code:    "SWAGGER-UI-DISABLED",
				Message: "Swagger UI is not available in this environment.",
			},
		})
		return
	}
	slog.Info("swagger.ui.served", "path", "/api/v1/docs", "trace_id", c.GetHeader("X-Trace-Id"))
	c.FileFromFS("index.html", swaggerFS)
}

// swaggerStaticHandler serves embedded Swagger UI static assets (CSS/JS)
// when ENABLE_SWAGGER_UI=true. The Gin catch-all param :filepath
// captures the path after /docs, e.g. "/swagger-ui.css".
func swaggerStaticHandler(c *gin.Context) {
	if !isSwaggerUIEnabled() {
		c.JSON(http.StatusNotFound, models.ErrorResponse{
			Error: models.ErrorDetail{
				Code:    "SWAGGER-UI-DISABLED",
				Message: "Swagger UI is not available in this environment.",
			},
		})
		return
	}
	file := c.Param("filepath")
	// Gin's catch-all param includes a leading "/" — strip it.
	if len(file) > 0 && file[0] == '/' {
		file = file[1:]
	}
	c.FileFromFS(file, swaggerFS)
}

// withOntologyHeader wraps an http.Handler and injects X-Ontology-Id from
// the Gin path parameter :id before delegating to the underlying handler.
func withOntologyHeader(upstream http.Handler) gin.HandlerFunc {
	return func(c *gin.Context) {
		ontologyID := c.Param("id")
		if ontologyID != "" {
			c.Request.Header.Set("X-Ontology-Id", ontologyID)
		}
		// Also propagate user identity and trace headers
		if uid := c.GetHeader("X-User-Id"); uid != "" {
			c.Request.Header.Set("X-User-Id", uid)
		}
		if traceID := c.GetHeader("X-Trace-Id"); traceID != "" {
			c.Request.Header.Set("X-Trace-Id", traceID)
		}
		upstream.ServeHTTP(c.Writer, c.Request)
	}
}
