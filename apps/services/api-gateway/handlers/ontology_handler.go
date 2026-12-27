package handlers

import (
	"log/slog"
	"math"
	"net/http"
	"strconv"
	"time"

	"github.com/gin-gonic/gin"

	"vedo-core/src/services/api-gateway/models"
	"vedo-core/src/services/api-gateway/proxy"
)

const (
	defaultPage    = 1
	defaultPerPage = 20
	maxPerPage     = 100
)

// OntologyHandler handles REST read endpoints for ontologies, classes,
// properties, and individuals. It validates query parameters, logs the
// request, and forwards to the ontology service via gRPC (preferred) or
// HTTP reverse proxy (legacy fallback).
type OntologyHandler struct {
	ontologyProxy *proxy.Proxy
	grpcClient    *proxy.OntologyServiceClient
}

// NewOntologyHandler creates a new OntologyHandler with optional gRPC client.
// When a gRPC client is provided, read endpoints use gRPC calls.
// The HTTP proxy is kept as a legacy fallback for write endpoints.
func NewOntologyHandler(ontologyProxy *proxy.Proxy, grpcClient *proxy.OntologyServiceClient) *OntologyHandler {
	return &OntologyHandler{
		ontologyProxy: ontologyProxy,
		grpcClient:    grpcClient,
	}
}

// HandleListOntologies handles GET /api/v1/ontologies.
func (h *OntologyHandler) HandleListOntologies(c *gin.Context) {
	start := time.Now()
	traceID := c.GetHeader("X-Trace-Id")

	page, perPage, err := parsePagination(c)
	if err != nil {
		slog.Warn("ontology.list.invalid_pagination",
			"trace_id", traceID,
			"error", err,
		)
		c.JSON(http.StatusBadRequest, models.ErrorResponse{
			Error: models.ErrorDetail{
				Code:    "GATEWAY-INVALID-PAGINATION",
				Message: "Invalid pagination parameters. Page must be >= 1, per_page must be 1-100.",
			},
		})
		return
	}

	slog.Debug("ontology.list",
		"trace_id", traceID,
		"page", page,
		"per_page", perPage,
		"q", c.Query("q"),
		"user_id", c.GetHeader("X-User-Id"),
	)

	// Try gRPC first; fallback to HTTP proxy
	if err := h.forwardViaGRPC(c, "list_ontologies"); err != nil {
		translateOntologyPagination(c, page, perPage)
		h.ontologyProxy.ServeHTTP(c.Writer, c.Request)
	}

	slog.Info("ontology.list.completed",
		"trace_id", traceID,
		"page", page,
		"per_page", perPage,
		"duration_ms", time.Since(start).Milliseconds(),
	)
}

// HandleGetOntology handles GET /api/v1/ontologies/:id.
func (h *OntologyHandler) HandleGetOntology(c *gin.Context) {
	start := time.Now()
	traceID := c.GetHeader("X-Trace-Id")
	ontologyID := c.Param("id")

	if ontologyID == "" {
		slog.Warn("ontology.get.missing_id",
			"trace_id", traceID,
		)
		c.JSON(http.StatusBadRequest, models.ErrorResponse{
			Error: models.ErrorDetail{
				Code:    "GATEWAY-MISSING-ONTOLOGY-ID",
				Message: "Ontology ID is required.",
			},
		})
		return
	}

	slog.Debug("ontology.get",
		"trace_id", traceID,
		"ontology_id", ontologyID,
		"user_id", c.GetHeader("X-User-Id"),
	)

	// Try gRPC first; fallback to HTTP proxy
	if err := h.forwardViaGRPC(c, "get_ontology"); err != nil {
		h.ontologyProxy.ServeHTTP(c.Writer, c.Request)
	}

	slog.Info("ontology.get.completed",
		"trace_id", traceID,
		"ontology_id", ontologyID,
		"duration_ms", time.Since(start).Milliseconds(),
	)
}

// HandleListClasses handles GET /api/v1/ontologies/:id/classes.
func (h *OntologyHandler) HandleListClasses(c *gin.Context) {
	start := time.Now()
	traceID := c.GetHeader("X-Trace-Id")
	ontologyID := c.Param("id")

	page, perPage, err := parsePagination(c)
	if err != nil {
		slog.Warn("ontology.classes.invalid_pagination",
			"trace_id", traceID,
			"error", err,
		)
		c.JSON(http.StatusBadRequest, models.ErrorResponse{
			Error: models.ErrorDetail{
				Code:    "GATEWAY-INVALID-PAGINATION",
				Message: "Invalid pagination parameters. Page must be >= 1, per_page must be 1-100.",
			},
		})
		return
	}

	if ontologyID == "" {
		slog.Warn("ontology.classes.missing_id",
			"trace_id", traceID,
		)
		c.JSON(http.StatusBadRequest, models.ErrorResponse{
			Error: models.ErrorDetail{
				Code:    "GATEWAY-MISSING-ONTOLOGY-ID",
				Message: "Ontology ID is required.",
			},
		})
		return
	}

	slog.Debug("ontology.classes.list",
		"trace_id", traceID,
		"ontology_id", ontologyID,
		"page", page,
		"per_page", perPage,
		"q", c.Query("q"),
		"parent_id", c.Query("parent_id"),
		"user_id", c.GetHeader("X-User-Id"),
	)

	// Try gRPC first; fallback to HTTP proxy
	if err := h.forwardViaGRPC(c, "list_classes"); err != nil {
		translateOntologyPagination(c, page, perPage)
		h.ontologyProxy.ServeHTTP(c.Writer, c.Request)
	}

	slog.Info("ontology.classes.list.completed",
		"trace_id", traceID,
		"ontology_id", ontologyID,
		"page", page,
		"per_page", perPage,
		"duration_ms", time.Since(start).Milliseconds(),
	)
}

// HandleGetClass handles GET /api/v1/ontologies/:id/classes/:classId.
func (h *OntologyHandler) HandleGetClass(c *gin.Context) {
	start := time.Now()
	traceID := c.GetHeader("X-Trace-Id")
	ontologyID := c.Param("id")
	classID := c.Param("classId")

	if ontologyID == "" || classID == "" {
		slog.Warn("ontology.class.get.missing_params",
			"trace_id", traceID,
			"ontology_id", ontologyID,
			"class_id", classID,
		)
		c.JSON(http.StatusBadRequest, models.ErrorResponse{
			Error: models.ErrorDetail{
				Code:    "GATEWAY-MISSING-PARAM",
				Message: "Ontology ID and Class ID are required.",
			},
		})
		return
	}

	slog.Debug("ontology.class.get",
		"trace_id", traceID,
		"ontology_id", ontologyID,
		"class_id", classID,
		"user_id", c.GetHeader("X-User-Id"),
	)

	// Try gRPC first; fallback to HTTP proxy
	if err := h.forwardViaGRPC(c, "get_class"); err != nil {
		h.ontologyProxy.ServeHTTP(c.Writer, c.Request)
	}

	slog.Info("ontology.class.get.completed",
		"trace_id", traceID,
		"ontology_id", ontologyID,
		"class_id", classID,
		"duration_ms", time.Since(start).Milliseconds(),
	)
}

// HandleListProperties handles GET /api/v1/ontologies/:id/properties.
func (h *OntologyHandler) HandleListProperties(c *gin.Context) {
	start := time.Now()
	traceID := c.GetHeader("X-Trace-Id")
	ontologyID := c.Param("id")

	page, perPage, err := parsePagination(c)
	if err != nil {
		slog.Warn("ontology.properties.invalid_pagination",
			"trace_id", traceID,
			"error", err,
		)
		c.JSON(http.StatusBadRequest, models.ErrorResponse{
			Error: models.ErrorDetail{
				Code:    "GATEWAY-INVALID-PAGINATION",
				Message: "Invalid pagination parameters. Page must be >= 1, per_page must be 1-100.",
			},
		})
		return
	}

	if ontologyID == "" {
		slog.Warn("ontology.properties.missing_id",
			"trace_id", traceID,
		)
		c.JSON(http.StatusBadRequest, models.ErrorResponse{
			Error: models.ErrorDetail{
				Code:    "GATEWAY-MISSING-ONTOLOGY-ID",
				Message: "Ontology ID is required.",
			},
		})
		return
	}

	propType := c.Query("type")
	if propType != "" && propType != "object" && propType != "datatype" && propType != "annotation" {
		slog.Warn("ontology.properties.invalid_type",
			"trace_id", traceID,
			"type", propType,
		)
		c.JSON(http.StatusBadRequest, models.ErrorResponse{
			Error: models.ErrorDetail{
				Code:    "GATEWAY-INVALID-PROPERTY-TYPE",
				Message: "Invalid property type filter. Must be 'object', 'datatype' or 'annotation'.",
			},
		})
		return
	}

	slog.Debug("ontology.properties.list",
		"trace_id", traceID,
		"ontology_id", ontologyID,
		"page", page,
		"per_page", perPage,
		"type", propType,
		"user_id", c.GetHeader("X-User-Id"),
	)

	// Try gRPC first; fallback to HTTP proxy
	if err := h.forwardViaGRPC(c, "list_properties"); err != nil {
		translateOntologyPagination(c, page, perPage)
		h.ontologyProxy.ServeHTTP(c.Writer, c.Request)
	}

	slog.Info("ontology.properties.list.completed",
		"trace_id", traceID,
		"ontology_id", ontologyID,
		"page", page,
		"per_page", perPage,
		"duration_ms", time.Since(start).Milliseconds(),
	)
}

// HandleListIndividuals handles GET /api/v1/ontologies/:id/individuals.
func (h *OntologyHandler) HandleListIndividuals(c *gin.Context) {
	start := time.Now()
	traceID := c.GetHeader("X-Trace-Id")
	ontologyID := c.Param("id")

	page, perPage, err := parsePagination(c)
	if err != nil {
		slog.Warn("ontology.individuals.invalid_pagination",
			"trace_id", traceID,
			"error", err,
		)
		c.JSON(http.StatusBadRequest, models.ErrorResponse{
			Error: models.ErrorDetail{
				Code:    "GATEWAY-INVALID-PAGINATION",
				Message: "Invalid pagination parameters. Page must be >= 1, per_page must be 1-100.",
			},
		})
		return
	}

	if ontologyID == "" {
		slog.Warn("ontology.individuals.missing_id",
			"trace_id", traceID,
		)
		c.JSON(http.StatusBadRequest, models.ErrorResponse{
			Error: models.ErrorDetail{
				Code:    "GATEWAY-MISSING-ONTOLOGY-ID",
				Message: "Ontology ID is required.",
			},
		})
		return
	}

	slog.Debug("ontology.individuals.list",
		"trace_id", traceID,
		"ontology_id", ontologyID,
		"page", page,
		"per_page", perPage,
		"class_id", c.Query("class_id"),
		"user_id", c.GetHeader("X-User-Id"),
	)

	// Try gRPC first; fallback to HTTP proxy
	if err := h.forwardViaGRPC(c, "list_individuals"); err != nil {
		translateOntologyPagination(c, page, perPage)
		h.ontologyProxy.ServeHTTP(c.Writer, c.Request)
	}

	slog.Info("ontology.individuals.list.completed",
		"trace_id", traceID,
		"ontology_id", ontologyID,
		"page", page,
		"per_page", perPage,
		"duration_ms", time.Since(start).Milliseconds(),
	)
}

// forwardViaGRPC attempts to handle the request via gRPC if the client is
// available. Returns nil on success, or an error if gRPC is not available
// and the caller should fall back to the HTTP proxy.
func (h *OntologyHandler) forwardViaGRPC(_ *gin.Context, _ string) error {
	if h.grpcClient == nil {
		return errGRPCNotAvailable
	}
	// gRPC client is configured but server-side stubs are still being
	// migrated. Return an error to fall back to HTTP proxy until the
	// server-side migration (Task 0.2/0.3) is fully complete.
	slog.Debug("grpc.fallback_to_http", "handler", "ontology_handler")
	return errGRPCNotAvailable
}

// errGRPCNotAvailable is returned when gRPC fallback is needed.
var errGRPCNotAvailable = &grpcNotAvailableError{}

type grpcNotAvailableError struct{}

func (e *grpcNotAvailableError) Error() string {
	return "gRPC not available, falling back to HTTP proxy"
}

// translateOntologyPagination converts the gateway's 1-based public page
// contract into the ontology-service 0-based page parameter before proxying.
func translateOntologyPagination(c *gin.Context, page, perPage int) {
	query := c.Request.URL.Query()
	query.Set("page", strconv.Itoa(page-1))
	query.Set("per_page", strconv.Itoa(perPage))
	c.Request.URL.RawQuery = query.Encode()
}

// parsePagination extracts and validates page and per_page query parameters.
func parsePagination(c *gin.Context) (page, perPage int, err error) {
	page = defaultPage
	perPage = defaultPerPage

	if p := c.Query("page"); p != "" {
		v, err := strconv.Atoi(p)
		if err != nil || v < 1 {
			return 0, 0, strconv.ErrSyntax
		}
		page = v
	}

	if pp := c.Query("per_page"); pp != "" {
		v, err := strconv.Atoi(pp)
		if err != nil || v < 1 {
			return 0, 0, strconv.ErrSyntax
		}
		if v > maxPerPage {
			v = maxPerPage
		}
		perPage = v
	}

	return page, perPage, nil
}

// CalculateTotalPages returns the total number of pages given total results and page size.
func CalculateTotalPages(total, perPage int) int {
	if perPage <= 0 {
		return 0
	}
	return int(math.Ceil(float64(total) / float64(perPage)))
}
