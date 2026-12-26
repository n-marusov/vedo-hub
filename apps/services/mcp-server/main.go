// @hlv:artifact mcp-server implements ADR-DES.INTEGRATION.mcp-server-query-adoption
// @ctx: MCP server entrypoint — thin read/query proxy with shared auth and audit.
// No LLM client is embedded: every tool forwards to API Gateway / ontology-service.
package main

import (
	"context"
	"log/slog"
	"net/http"
	"os"
	"strconv"
	"time"
)

const serviceName = "mcp-server"

// Server is the MCP JSON-RPC server and audit store holder.
type Server struct {
	gatewayURL  string
	httpClient  *http.Client
	audit       *AuditStore
	maxLimit    int
	toolTimeout time.Duration
}

func getEnv(key, fallback string) string {
	if value := os.Getenv(key); value != "" {
		return value
	}
	return fallback
}

func envInt(key string, fallback int) int {
	value := os.Getenv(key)
	if value == "" {
		return fallback
	}
	n, err := strconv.Atoi(value)
	if err != nil || n <= 0 {
		return fallback
	}
	return n
}

func slogError(msg string, args ...any) {
	slog.Error(msg, args...)
}

func newServer() *Server {
	timeoutSeconds := envInt("UPSTREAM_TIMEOUT", 10)
	return &Server{
		gatewayURL:  getEnv("API_GATEWAY_URL", "http://localhost:8080"),
		httpClient:  &http.Client{Timeout: time.Duration(timeoutSeconds) * time.Second},
		audit:       NewAuditStoreFromEnv(context.Background()),
		maxLimit:    envInt("MCP_MAX_LIMIT", 1000),
		toolTimeout: time.Duration(timeoutSeconds) * time.Second,
	}
}

func (s *Server) routes() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("/health", s.handleHealth)
	mux.HandleFunc("/ready", s.handleReady)
	mux.HandleFunc("/mcp", s.handleMCP)
	mux.HandleFunc("/audit/logs", s.handleAuditList)
	mux.HandleFunc("/audit/logs/", s.handleAuditGet)
	return mux
}

func main() {
	slog.SetDefault(slog.New(slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{Level: slog.LevelDebug})))
	port := getEnv("SERVICE_PORT", "8095")
	server := newServer()

	slog.Info("mcp.server.starting", "port", port, "service", serviceName, "gateway", server.gatewayURL)
	httpServer := &http.Server{
		Addr:              ":" + port,
		Handler:           server.routes(),
		ReadHeaderTimeout: 10 * time.Second,
	}
	if err := httpServer.ListenAndServe(); err != nil && err != http.ErrServerClosed {
		slog.Error("mcp.server.failed", "error", err.Error())
		os.Exit(1)
	}
}
