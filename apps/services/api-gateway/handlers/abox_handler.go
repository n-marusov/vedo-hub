// @hlv:artifact abox-handler implements REQ-FR-ui.experience.gui-implementation
// @ctx: Project-scoped ABox handlers — individual search/CRUD via the ontology
// service write path (branch/commit), bulk edit/delete, linked-individual
// reads, and XLSX export (US-abox.individuals.*).
package handlers

import (
	"archive/zip"
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/gin-gonic/gin"

	"vedo-core/src/services/api-gateway/models"
)

// AboxHandler serves project-scoped ABox operations backed by ontology-service.
type AboxHandler struct {
	ontologyBaseURL string
	httpClient      *http.Client
}

// NewAboxHandler creates a project-scoped ABox handler.
func NewAboxHandler(ontologyBaseURL string) *AboxHandler {
	if ontologyBaseURL == "" {
		ontologyBaseURL = "http://localhost:8082"
	}
	return &AboxHandler{
		ontologyBaseURL: strings.TrimRight(ontologyBaseURL, "/"),
		httpClient:      &http.Client{Timeout: 15 * time.Second},
	}
}

func (h *AboxHandler) mutationQuery(c *gin.Context) url.Values {
	q := url.Values{}
	ref := c.Query("ref")
	if ref == "" {
		ref = c.GetHeader("X-Branch")
	}
	if ref != "" {
		q.Set("ref", ref)
	}
	if userID := c.GetHeader("X-User-Id"); userID != "" {
		q.Set("author_id", userID)
	}
	if name := c.GetHeader("X-User-Name"); name != "" {
		q.Set("author_name", name)
	}
	return q
}

func (h *AboxHandler) callOntology(c *gin.Context, method, path string, query url.Values, body any) (int, []byte, error) {
	endpoint := h.ontologyBaseURL + path
	if len(query) > 0 {
		endpoint += "?" + query.Encode()
	}
	var reader io.Reader
	if body != nil {
		encoded, err := json.Marshal(body)
		if err != nil {
			return 0, nil, err
		}
		reader = bytes.NewReader(encoded)
	}
	req, err := http.NewRequestWithContext(c.Request.Context(), method, endpoint, reader)
	if err != nil {
		return 0, nil, err
	}
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	if uid := c.GetHeader("X-User-Id"); uid != "" {
		req.Header.Set("X-User-Id", uid)
	}
	if traceID := c.GetHeader("X-Trace-Id"); traceID != "" {
		req.Header.Set("X-Trace-Id", traceID)
	}
	resp, err := h.httpClient.Do(req)
	if err != nil {
		return 0, nil, err
	}
	defer resp.Body.Close()
	data, err := io.ReadAll(io.LimitReader(resp.Body, 8<<20))
	if err != nil {
		return 0, nil, err
	}
	return resp.StatusCode, data, nil
}

func (h *AboxHandler) forward(c *gin.Context, method, path string, query url.Values, body any) {
	status, data, err := h.callOntology(c, method, path, query, body)
	if err != nil {
		slog.Error("abox.upstream_failed", "path", path, "error", err.Error(), "trace_id", c.GetHeader("X-Trace-Id"))
		c.JSON(http.StatusBadGateway, models.ErrorResponse{Error: models.ErrorDetail{
			Code: "GATEWAY-ONTOLOGY-UNAVAILABLE", Message: "Ontology service is unavailable.",
		}})
		return
	}
	if commitID := extractCommitHeader(data); commitID != "" {
		c.Header("x-commit-id", commitID)
	}
	contentType := "application/json"
	if status == http.StatusNoContent || len(data) == 0 {
		c.Status(status)
		return
	}
	c.Data(status, contentType, data)
}

func extractCommitHeader(data []byte) string {
	var payload struct {
		CommitID string `json:"commit_id"`
	}
	if err := json.Unmarshal(data, &payload); err != nil {
		return ""
	}
	return payload.CommitID
}

func (h *AboxHandler) ontologyPath(projectID, suffix string) string {
	return "/api/v1/ontologies/" + url.PathEscape(projectID) + suffix
}

// HandleListIndividuals handles GET /projects/:id/abox/individuals.
func (h *AboxHandler) HandleListIndividuals(c *gin.Context) {
	q := url.Values{}
	for _, key := range []string{"q", "class_id", "page", "per_page", "property_filter"} {
		if v := c.Query(key); v != "" {
			q.Set(key, v)
		}
	}
	if ref := c.Query("ref"); ref != "" {
		q.Set("ref", ref)
	}
	h.forward(c, http.MethodGet, h.ontologyPath(c.Param("id"), "/individuals"), q, nil)
}

// HandleSearchIndividuals handles GET /projects/:id/abox/search.
func (h *AboxHandler) HandleSearchIndividuals(c *gin.Context) {
	search := strings.TrimSpace(c.Query("q"))
	if search == "" {
		c.JSON(http.StatusBadRequest, models.ErrorResponse{Error: models.ErrorDetail{
			Code: "GATEWAY-MISSING-SEARCH-QUERY", Message: "q is required for individual search.",
		}})
		return
	}
	q := url.Values{}
	q.Set("q", search)
	if classID := c.Query("class_id"); classID != "" {
		q.Set("class_id", classID)
	}
	q.Set("per_page", "50")
	h.forward(c, http.MethodGet, h.ontologyPath(c.Param("id"), "/individuals"), q, nil)
}

// HandleCreateIndividual handles POST /projects/:id/abox/individuals.
func (h *AboxHandler) HandleCreateIndividual(c *gin.Context) {
	var body json.RawMessage
	if err := c.ShouldBindJSON(&body); err != nil {
		c.JSON(http.StatusBadRequest, models.ErrorResponse{Error: models.ErrorDetail{Code: "GATEWAY-INVALID-BODY", Message: "Invalid request body."}})
		return
	}
	h.forward(c, http.MethodPost, h.ontologyPath(c.Param("id"), "/individuals"), h.mutationQuery(c), body)
}

// HandleGetIndividual handles GET /projects/:id/abox/individuals/:individualId.
func (h *AboxHandler) HandleGetIndividual(c *gin.Context) {
	q := url.Values{}
	if ref := c.Query("ref"); ref != "" {
		q.Set("ref", ref)
	}
	h.forward(c, http.MethodGet, h.ontologyPath(c.Param("id"), "/individuals/"+url.PathEscape(c.Param("individualId"))), q, nil)
}

// HandleUpdateIndividual handles PUT /projects/:id/abox/individuals/:individualId.
func (h *AboxHandler) HandleUpdateIndividual(c *gin.Context) {
	var body json.RawMessage
	if err := c.ShouldBindJSON(&body); err != nil {
		c.JSON(http.StatusBadRequest, models.ErrorResponse{Error: models.ErrorDetail{Code: "GATEWAY-INVALID-BODY", Message: "Invalid request body."}})
		return
	}
	h.forward(c, http.MethodPut, h.ontologyPath(c.Param("id"), "/individuals/"+url.PathEscape(c.Param("individualId"))), h.mutationQuery(c), body)
}

// HandleDeleteIndividual handles DELETE /projects/:id/abox/individuals/:individualId.
func (h *AboxHandler) HandleDeleteIndividual(c *gin.Context) {
	q := h.mutationQuery(c)
	if cascade := c.Query("cascade"); cascade != "" {
		q.Set("cascade", cascade)
	}
	h.forward(c, http.MethodDelete, h.ontologyPath(c.Param("id"), "/individuals/"+url.PathEscape(c.Param("individualId"))), q, nil)
}

// HandleIndividualLinks handles GET /projects/:id/abox/individuals/:individualId/links.
func (h *AboxHandler) HandleIndividualLinks(c *gin.Context) {
	q := url.Values{}
	if ref := c.Query("ref"); ref != "" {
		q.Set("ref", ref)
	}
	h.forward(c, http.MethodGet, h.ontologyPath(c.Param("id"), "/individuals/"+url.PathEscape(c.Param("individualId"))+"/links"), q, nil)
}

type bulkEditBody struct {
	IndividualIDs []string       `json:"individual_ids"`
	Changes       map[string]any `json:"changes"`
}

// HandleBulkEdit handles POST /projects/:id/abox/bulk_edit.
func (h *AboxHandler) HandleBulkEdit(c *gin.Context) {
	var body bulkEditBody
	if err := c.ShouldBindJSON(&body); err != nil || len(body.IndividualIDs) == 0 {
		c.JSON(http.StatusBadRequest, models.ErrorResponse{Error: models.ErrorDetail{
			Code: "GATEWAY-INVALID-BULK-EDIT", Message: "individual_ids and changes are required.",
		}})
		return
	}
	if body.Changes == nil {
		body.Changes = map[string]any{}
	}
	h.forward(c, http.MethodPost, h.ontologyPath(c.Param("id"), "/individuals/bulk-edit"), h.mutationQuery(c), body)
}

type bulkDeleteBody struct {
	IndividualIDs []string `json:"individual_ids"`
	Cascade       bool     `json:"cascade"`
}

// HandleBulkDelete handles POST /projects/:id/abox/bulk_delete.
func (h *AboxHandler) HandleBulkDelete(c *gin.Context) {
	var body bulkDeleteBody
	if err := c.ShouldBindJSON(&body); err != nil || len(body.IndividualIDs) == 0 {
		c.JSON(http.StatusBadRequest, models.ErrorResponse{Error: models.ErrorDetail{
			Code: "GATEWAY-INVALID-BULK-DELETE", Message: "individual_ids is required.",
		}})
		return
	}
	h.forward(c, http.MethodPost, h.ontologyPath(c.Param("id"), "/individuals/bulk-delete"), h.mutationQuery(c), body)
}

type exportXlsxBody struct {
	IndividualIDs []string `json:"individual_ids"`
	Columns       []string `json:"columns"`
}

// HandleExportXlsx handles POST /projects/:id/abox/export_xlsx.
func (h *AboxHandler) HandleExportXlsx(c *gin.Context) {
	var body exportXlsxBody
	if err := c.ShouldBindJSON(&body); err != nil || len(body.IndividualIDs) == 0 {
		c.JSON(http.StatusBadRequest, models.ErrorResponse{Error: models.ErrorDetail{
			Code: "GATEWAY-EXPORT-EMPTY-SELECTION", Message: "At least one individual must be selected for export.",
		}})
		return
	}
	columns := body.Columns
	if len(columns) == 0 {
		columns = []string{"label", "class_id"}
	}

	rows := make([][]string, 0, len(body.IndividualIDs)+1)
	rows = append(rows, columns)
	for _, id := range body.IndividualIDs {
		status, data, err := h.callOntology(c, http.MethodGet, h.ontologyPath(c.Param("id"), "/individuals/"+url.PathEscape(id)), url.Values{}, nil)
		if err != nil || status >= 400 {
			slog.Warn("abox.export_xlsx.fetch_failed", "individual_id", id, "status", status, "error", err)
			c.JSON(http.StatusBadGateway, models.ErrorResponse{Error: models.ErrorDetail{
				Code: "GATEWAY-INDIVIDUAL-FETCH-FAILED", Message: "Failed to fetch selected individual.",
			}})
			return
		}
		var individual struct {
			ID            string `json:"id"`
			Label         string `json:"label"`
			ClassID       string `json:"class_id"`
			LiteralValues []struct {
				PropertyID string `json:"property_id"`
				Value      string `json:"value"`
			} `json:"literal_values"`
			ReferenceValues []struct {
				PropertyID string `json:"property_id"`
				TargetID   string `json:"target_id"`
			} `json:"reference_values"`
		}
		if err := json.Unmarshal(data, &individual); err != nil {
			slog.Error("abox.export_xlsx.invalid_individual", "individual_id", id, "error", err)
			c.JSON(http.StatusBadGateway, models.ErrorResponse{Error: models.ErrorDetail{
				Code: "GATEWAY-INDIVIDUAL-PARSE-FAILED", Message: "Invalid individual payload from ontology service.",
			}})
			return
		}
		row := make([]string, 0, len(columns))
		for _, column := range columns {
			row = append(row, individualValue(individual.ID, individual.Label, individual.ClassID, column,
				individual.LiteralValues, individual.ReferenceValues))
		}
		rows = append(rows, row)
	}

	workbook, err := buildXLSX(rows, "Individuals")
	if err != nil {
		slog.Error("abox.export_xlsx.build_failed", "error", err)
		c.JSON(http.StatusInternalServerError, models.ErrorResponse{Error: models.ErrorDetail{
			Code: "GATEWAY-XLSX-FAILED", Message: "Failed to generate XLSX workbook.",
		}})
		return
	}
	slog.Info("abox.export_xlsx.generated", "project_id", c.Param("id"), "rows", len(body.IndividualIDs), "columns", len(columns))
	c.Header("Content-Disposition", fmt.Sprintf("attachment; filename=%q", "individuals.xlsx"))
	c.Data(http.StatusOK, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", workbook)
}

func individualValue(
	id, label, classID, column string,
	literals []struct {
		PropertyID string `json:"property_id"`
		Value      string `json:"value"`
	},
	references []struct {
		PropertyID string `json:"property_id"`
		TargetID   string `json:"target_id"`
	},
) string {
	switch column {
	case "id":
		return id
	case "label":
		return label
	case "class_id":
		return classID
	}
	for _, lv := range literals {
		if lv.PropertyID == column {
			return lv.Value
		}
	}
	for _, rv := range references {
		if rv.PropertyID == column {
			return rv.TargetID
		}
	}
	return ""
}

func xmlEscape(value string) string {
	replacer := strings.NewReplacer("&", "&amp;", "<", "&lt;", ">", "&gt;", "\"", "&quot;", "'", "&apos;")
	return replacer.Replace(value)
}

func columnName(index int) string {
	name := ""
	for index >= 0 {
		name = string(rune('A'+index%26)) + name
		index = index/26 - 1
	}
	return name
}

// buildXLSX builds a minimal single-sheet XLSX workbook with inline strings.
func buildXLSX(rows [][]string, sheetName string) ([]byte, error) {
	var sheet strings.Builder
	sheet.WriteString(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`)
	sheet.WriteString(`<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>`)
	for r, row := range rows {
		sheet.WriteString(`<row r="` + strconv.Itoa(r+1) + `">`)
		for c, value := range row {
			ref := columnName(c) + strconv.Itoa(r+1)
			sheet.WriteString(`<c r="` + ref + `" t="inlineStr"><is><t xml:space="preserve">` + xmlEscape(value) + `</t></is></c>`)
		}
		sheet.WriteString(`</row>`)
	}
	sheet.WriteString(`</sheetData></worksheet>`)

	files := map[string]string{
		"[Content_Types].xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
</Types>`,
		"_rels/.rels": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`,
		"xl/workbook.xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheets><sheet name="` + xmlEscape(sheetName) + `" sheetId="1" r:id="rId1"/></sheets>
</workbook>`,
		"xl/_rels/workbook.xml.rels": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
</Relationships>`,
		"xl/worksheets/sheet1.xml": sheet.String(),
	}

	buf := &bytes.Buffer{}
	zw := zip.NewWriter(buf)
	for name, content := range files {
		w, err := zw.Create(name)
		if err != nil {
			return nil, err
		}
		if _, err := w.Write([]byte(content)); err != nil {
			return nil, err
		}
	}
	if err := zw.Close(); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}
