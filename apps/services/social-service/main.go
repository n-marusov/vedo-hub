// @hlv:artifact social-service implements ADR-DES.INFRA.publishing-extension
// @ctx: Social Hub service — stars, issues, public author profiles,
// sponsorships, commissions/payouts. DOI/release storage stays in publisher.
package main

import (
	"encoding/json"
	"log/slog"
	"net/http"
	"os"
	"strings"
	"time"
)

type server struct {
	store           *Store
	paymentsEnabled bool
}

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}

func writeError(w http.ResponseWriter, status int, code, message string) {
	writeJSON(w, status, map[string]any{"error": map[string]string{"code": code, "message": message}})
}

func userID(r *http.Request) string {
	return strings.TrimSpace(r.Header.Get("X-User-Id"))
}

func (s *server) routes() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /health", func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(w, http.StatusOK, map[string]string{"status": "healthy", "service": "social-service"})
	})
	mux.HandleFunc("GET /ready", func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(w, http.StatusOK, map[string]string{"status": "ready", "service": "social-service"})
	})

	mux.HandleFunc("GET /api/v1/projects/{id}/star", s.handleStarState)
	mux.HandleFunc("POST /api/v1/projects/{id}/star", s.handleStar)
	mux.HandleFunc("DELETE /api/v1/projects/{id}/star", s.handleUnstar)
	mux.HandleFunc("GET /api/v1/projects/{id}/issues", s.handleListIssues)
	mux.HandleFunc("POST /api/v1/projects/{id}/issues", s.handleCreateIssue)
	mux.HandleFunc("GET /api/v1/projects/{id}/issues/{issueId}", s.handleGetIssue)
	mux.HandleFunc("GET /api/v1/projects/{id}/issue_templates", s.handleIssueTemplates)
	mux.HandleFunc("GET /api/v1/public/profiles/{handle}", s.handlePublicProfile)
	mux.HandleFunc("GET /api/v1/public/profiles/{handle}/ontologies", s.handlePublicOntologies)
	mux.HandleFunc("GET /api/v1/authors/{handle}/sponsorship_tiers", s.handleSponsorshipTiers)
	mux.HandleFunc("POST /api/v1/authors/{handle}/sponsorships", s.handleCreateSponsorship)
	mux.HandleFunc("GET /api/v1/commissions", s.handleListCommissions)
	mux.HandleFunc("POST /api/v1/commissions/{commissionId}/payout", s.handleRequestPayout)
	return mux
}

func (s *server) handleStarState(w http.ResponseWriter, r *http.Request) {
	uid := userID(r)
	starred, count := s.store.StarState(r.PathValue("id"), uid)
	writeJSON(w, http.StatusOK, map[string]any{"starred": starred, "count": count})
}

func (s *server) handleStar(w http.ResponseWriter, r *http.Request) {
	uid := userID(r)
	if uid == "" {
		writeError(w, http.StatusUnauthorized, "UNAUTHENTICATED", "User identity is required.")
		return
	}
	projectID := r.PathValue("id")
	starred, count := s.store.Star(projectID, uid)
	slog.Info("social.star.added", "project_id", projectID, "user_id", uid, "count", count)
	writeJSON(w, http.StatusOK, map[string]any{"starred": starred, "count": count})
}

func (s *server) handleUnstar(w http.ResponseWriter, r *http.Request) {
	uid := userID(r)
	if uid == "" {
		writeError(w, http.StatusUnauthorized, "UNAUTHENTICATED", "User identity is required.")
		return
	}
	projectID := r.PathValue("id")
	starred, count := s.store.Unstar(projectID, uid)
	slog.Info("social.star.removed", "project_id", projectID, "user_id", uid, "count", count)
	writeJSON(w, http.StatusOK, map[string]any{"starred": starred, "count": count})
}

func (s *server) handleListIssues(w http.ResponseWriter, r *http.Request) {
	projectID := r.PathValue("id")
	issues := s.store.ListIssues(projectID, r.URL.Query().Get("status"))
	writeJSON(w, http.StatusOK, map[string]any{"issues": issues, "total": len(issues)})
}

func (s *server) handleCreateIssue(w http.ResponseWriter, r *http.Request) {
	uid := userID(r)
	if uid == "" {
		writeError(w, http.StatusUnauthorized, "UNAUTHENTICATED", "User identity is required.")
		return
	}
	var body struct {
		Title      string `json:"title"`
		Body       string `json:"body"`
		TemplateID string `json:"template_id"`
		Template   string `json:"template"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, "INVALID_BODY", "Invalid request body.")
		return
	}
	if strings.TrimSpace(body.Title) == "" {
		writeError(w, http.StatusBadRequest, "INVALID_ISSUE", "Issue title is required.")
		return
	}
	templateID := body.TemplateID
	if templateID == "" {
		templateID = body.Template
	}
	projectID := r.PathValue("id")
	issue := s.store.CreateIssue(projectID, uid, body.Title, body.Body, templateID)
	slog.Info("social.issue.created", "issue_id", issue.ID, "project_id", projectID, "user_id", uid)
	writeJSON(w, http.StatusCreated, issue)
}

func (s *server) handleGetIssue(w http.ResponseWriter, r *http.Request) {
	issue, ok := s.store.GetIssue(r.PathValue("id"), r.PathValue("issueId"))
	if !ok {
		writeError(w, http.StatusNotFound, "ISSUE_NOT_FOUND", "Issue not found.")
		return
	}
	writeJSON(w, http.StatusOK, issue)
}

func (s *server) handleIssueTemplates(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, http.StatusOK, s.store.IssueTemplates())
}

func (s *server) handlePublicProfile(w http.ResponseWriter, r *http.Request) {
	profile, ok := s.store.PublicProfile(r.PathValue("handle"))
	if !ok {
		writeError(w, http.StatusNotFound, "PROFILE_NOT_FOUND", "Author profile not found.")
		return
	}
	writeJSON(w, http.StatusOK, profile)
}

func (s *server) handlePublicOntologies(w http.ResponseWriter, r *http.Request) {
	ontologies, ok := s.store.PublicOntologies(r.PathValue("handle"))
	if !ok {
		writeError(w, http.StatusNotFound, "PROFILE_NOT_FOUND", "Author profile not found.")
		return
	}
	writeJSON(w, http.StatusOK, ontologies)
}

func (s *server) handleSponsorshipTiers(w http.ResponseWriter, r *http.Request) {
	tiers, ok := s.store.Tiers(r.PathValue("handle"))
	if !ok {
		writeError(w, http.StatusNotFound, "PROFILE_NOT_FOUND", "Author profile not found.")
		return
	}
	writeJSON(w, http.StatusOK, tiers)
}

func (s *server) handleCreateSponsorship(w http.ResponseWriter, r *http.Request) {
	if !s.paymentsEnabled {
		writeError(w, http.StatusServiceUnavailable, "PAYMENT_PROVIDER_UNAVAILABLE", "Payment provider is unavailable.")
		return
	}
	uid := userID(r)
	if uid == "" {
		writeError(w, http.StatusUnauthorized, "UNAUTHENTICATED", "User identity is required.")
		return
	}
	var body struct {
		TierID string `json:"tier_id"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, "INVALID_BODY", "Invalid request body.")
		return
	}
	sponsorship, errCode := s.store.CreateSponsorship(r.PathValue("handle"), uid, body.TierID)
	switch errCode {
	case "NOT_FOUND":
		writeError(w, http.StatusNotFound, "PROFILE_NOT_FOUND", "Author profile not found.")
		return
	case "INVALID_TIER":
		writeError(w, http.StatusBadRequest, "INVALID_TIER", "Unknown sponsorship tier.")
		return
	}
	slog.Info("social.sponsorship.created", "sponsorship_id", sponsorship.ID, "handle", sponsorship.Handle, "sponsor_id", uid)
	writeJSON(w, http.StatusCreated, sponsorship)
}

func (s *server) handleListCommissions(w http.ResponseWriter, r *http.Request) {
	uid := userID(r)
	if uid == "" {
		writeError(w, http.StatusUnauthorized, "UNAUTHENTICATED", "User identity is required.")
		return
	}
	commissions := s.store.ListCommissions(uid)
	writeJSON(w, http.StatusOK, commissions)
}

func (s *server) handleRequestPayout(w http.ResponseWriter, r *http.Request) {
	uid := userID(r)
	if uid == "" {
		writeError(w, http.StatusUnauthorized, "UNAUTHENTICATED", "User identity is required.")
		return
	}
	payout, status, code := s.store.RequestPayout(r.PathValue("commissionId"), uid)
	if code != "" {
		writeError(w, status, code, "Commission payout is not permitted.")
		return
	}
	slog.Info("social.commission.payout_requested", "payout_id", payout.ID, "commission_id", payout.CommissionID, "owner_id", uid)
	writeJSON(w, http.StatusOK, payout)
}

func main() {
	slog.SetDefault(slog.New(slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{Level: slog.LevelDebug})))
	port := os.Getenv("SERVICE_PORT")
	if port == "" {
		port = "8094"
	}
	paymentsEnabled := !strings.EqualFold(os.Getenv("SOCIAL_PAYMENTS_ENABLED"), "false")
	s := &server{store: NewStore(), paymentsEnabled: paymentsEnabled}
	slog.Info("social.service.starting", "port", port, "payments_enabled", paymentsEnabled)
	httpServer := &http.Server{
		Addr:              ":" + port,
		Handler:           s.routes(),
		ReadHeaderTimeout: 10 * time.Second,
	}
	if err := httpServer.ListenAndServe(); err != nil && err != http.ErrServerClosed {
		slog.Error("social.service.failed", "error", err)
		os.Exit(1)
	}
}
