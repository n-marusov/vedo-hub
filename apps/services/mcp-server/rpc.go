// @ctx: JSON-RPC 2.0 MCP transport and audit query endpoints.
package main

import (
	"context"
	"encoding/json"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"time"
)

type rpcRequest struct {
	JSONRPC string          `json:"jsonrpc"`
	ID      json.RawMessage `json:"id,omitempty"`
	Method  string          `json:"method"`
	Params  json.RawMessage `json:"params,omitempty"`
}

type rpcError struct {
	Code    int            `json:"code"`
	Message string         `json:"message"`
	Data    map[string]any `json:"data,omitempty"`
}

type rpcResponse struct {
	JSONRPC string          `json:"jsonrpc"`
	ID      json.RawMessage `json:"id"`
	Result  any             `json:"result,omitempty"`
	Error   *rpcError       `json:"error,omitempty"`
}

func rpcErrorResponse(id json.RawMessage, code int, message string, data map[string]any) rpcResponse {
	return rpcResponse{
		JSONRPC: "2.0",
		ID:      id,
		Error:   &rpcError{Code: code, Message: message, Data: data},
	}
}

func (s *Server) handleMCP(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	var req rpcRequest
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 2<<20)).Decode(&req); err != nil {
		writeRPC(w, rpcErrorResponse(nil, -32700, "parse error", map[string]any{"code": "PARSE_ERROR"}))
		return
	}
	if req.ID == nil {
		req.ID = json.RawMessage("null")
	}

	slog.Debug("mcp.rpc.received", "method", req.Method, "trace_id", r.Header.Get("X-Trace-Id"))

	switch req.Method {
	case "initialize":
		writeRPC(w, rpcResponse{
			JSONRPC: "2.0",
			ID:      req.ID,
			Result: map[string]any{
				"protocolVersion": "2025-03-26",
				"capabilities":    map[string]any{"tools": map[string]any{}},
				"serverInfo":      map[string]any{"name": "vedo-mcp-server", "version": "0.1.0"},
			},
		})
	case "notifications/initialized":
		w.WriteHeader(http.StatusAccepted)
	case "tools/list":
		writeRPC(w, rpcResponse{
			JSONRPC: "2.0",
			ID:      req.ID,
			Result:  map[string]any{"tools": toolDefinitions()},
		})
	case "tools/call":
		s.handleToolCall(w, r, req)
	default:
		writeRPC(w, rpcErrorResponse(req.ID, -32601, "method not found", map[string]any{"code": "METHOD_NOT_FOUND"}))
	}
}

type toolCallParams struct {
	Name      string         `json:"name"`
	Arguments map[string]any `json:"arguments"`
}

func (s *Server) handleToolCall(w http.ResponseWriter, r *http.Request, req rpcRequest) {
	var params toolCallParams
	if err := json.Unmarshal(req.Params, &params); err != nil {
		writeRPC(w, rpcErrorResponse(req.ID, -32602, "invalid params", map[string]any{"code": "INVALID_PARAMS"}))
		return
	}
	if params.Arguments == nil {
		params.Arguments = map[string]any{}
	}

	token := bearerFromRequest(r)
	traceID := r.Header.Get("X-Trace-Id")
	if traceID == "" {
		traceID = "mcp-" + auditID()
	}
	claims := parseTokenClaims(token)
	if token == "" {
		s.recordAudit(claims, params.Name, params.Arguments, "", "denied", traceID, 0)
		writeRPC(w, rpcErrorResponse(req.ID, -32001, "authentication required", map[string]any{
			"code": "UNAUTHENTICATED",
		}))
		return
	}
	if !claims.hasReadCapability() {
		s.recordAudit(claims, params.Name, params.Arguments, "", "denied", traceID, 0)
		slog.Warn("mcp.capability.denied", "tool", params.Name, "user_id", claims.UserID, "trace_id", traceID)
		writeRPC(w, rpcErrorResponse(req.ID, -32003, "capability scope 'read' is required", map[string]any{
			"code": "FORBIDDEN_CAPABILITY_SCOPE",
		}))
		return
	}

	start := time.Now()
	ctx, cancel := context.WithTimeout(r.Context(), s.toolTimeout)
	defer cancel()

	branch := argString(params.Arguments, "branch")
	commit := argString(params.Arguments, "commit")
	result, toolErr := s.executeTool(ctx, params.Name, params.Arguments, token, traceID, branch, commit)
	duration := time.Since(start).Milliseconds()

	if toolErr != nil {
		status := toolErr.AuditStatus
		if status == "" {
			status = "error"
		}
		s.recordAudit(claims, params.Name, params.Arguments, toolErr.Message, status, traceID, duration)
		slog.Warn("mcp.tool.error", "tool", params.Name, "code", toolErr.CodeName, "status", status, "trace_id", traceID)
		writeRPC(w, rpcErrorResponse(req.ID, toolErr.Code, toolErr.Message, map[string]any{
			"code":   toolErr.CodeName,
			"status": status,
		}))
		return
	}

	encoded, err := json.Marshal(result)
	if err != nil {
		encoded = []byte(`{"error":"failed to encode result"}`)
	}
	s.recordAudit(claims, params.Name, params.Arguments, string(encoded), "ok", traceID, duration)
	writeRPC(w, rpcResponse{
		JSONRPC: "2.0",
		ID:      req.ID,
		Result: map[string]any{
			"content": []map[string]any{
				{"type": "text", "text": string(encoded)},
			},
			"isError": false,
		},
	})
}

func (s *Server) recordAudit(
	claims tokenClaims,
	toolName string,
	args map[string]any,
	response string,
	status string,
	traceID string,
	durationMs int64,
) {
	requestPreview := ""
	if query := argString(args, "query"); query != "" {
		requestPreview = query
	} else {
		encoded, _ := json.Marshal(args)
		requestPreview = string(encoded)
	}
	record := s.audit.Add(AuditRecord{
		TenantID:          claims.TenantID,
		UserID:            claims.UserID,
		ClientID:          claims.ClientID,
		ToolName:          toolName,
		Parameters:        args,
		RequestPreview:    requestPreview,
		ResponseTruncated: response,
		Status:            status,
		TraceID:           traceID,
		DurationMs:        durationMs,
	})
	slog.Info("mcp.audit.recorded",
		"audit_id", record.ID,
		"tool", record.ToolName,
		"status", record.Status,
		"user_id", record.UserID,
		"duration_ms", record.DurationMs,
		"trace_id", record.TraceID,
	)
}

func bearerFromRequest(r *http.Request) string {
	header := r.Header.Get("Authorization")
	if !strings.HasPrefix(header, "Bearer ") {
		return ""
	}
	return strings.TrimPrefix(header, "Bearer ")
}

func writeRPC(w http.ResponseWriter, response rpcResponse) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)
	_ = json.NewEncoder(w).Encode(response)
}

func parseAuditFilter(r *http.Request) AuditFilter {
	q := r.URL.Query()
	limit, _ := strconv.Atoi(q.Get("limit"))
	offset, _ := strconv.Atoi(q.Get("offset"))
	return AuditFilter{
		StartDate: q.Get("start_date"),
		EndDate:   q.Get("end_date"),
		UserID:    q.Get("user_id"),
		ToolName:  q.Get("tool_name"),
		Status:    q.Get("status"),
		Source:    q.Get("source"),
		Limit:     limit,
		Offset:    offset,
	}
}

func (s *Server) handleAuditList(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	filter := parseAuditFilter(r)
	records := s.audit.List(filter)
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]any{
		"records": records,
		"total":   s.audit.Count(),
		"count":   len(records),
	})
}

func (s *Server) handleAuditGet(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	id := strings.TrimPrefix(r.URL.Path, "/audit/logs/")
	record, ok := s.audit.Get(id)
	if !ok {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(record)
}

func (s *Server) handleHealth(w http.ResponseWriter, _ *http.Request) {
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]any{"status": "healthy", "service": "mcp-server"})
}

func (s *Server) handleReady(w http.ResponseWriter, _ *http.Request) {
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]any{"status": "ready", "service": "mcp-server"})
}
