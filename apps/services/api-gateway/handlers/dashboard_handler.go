// @ctx: Dashboard aggregate handler — project list + inbox counters +
// versioning/commenting activity with partial-failure metadata.
package handlers

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"net/url"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
)

// DashboardWidget is a KPI card projected from an aggregate source.
type DashboardWidget struct {
	ID       string `json:"id"`
	Title    string `json:"title"`
	Count    int    `json:"count"`
	Icon     string `json:"icon"`
	Subtitle string `json:"subtitle"`
	Time     string `json:"time"`
	Error    string `json:"error,omitempty"`
}

// DashboardDemoProject is a typed demo-project entry for the quick-start cards.
type DashboardDemoProject struct {
	ID            string `json:"id"`
	Name          string `json:"name"`
	Description   string `json:"description"`
	ClassCount    *int   `json:"classCount,omitempty"`
	PropertyCount *int   `json:"propertyCount,omitempty"`
	Domain        string `json:"domain,omitempty"`
}

// DashboardRecentOntology is a recent project entry on the dashboard.
type DashboardRecentOntology struct {
	ID          string  `json:"id"`
	Name        string  `json:"name"`
	Description *string `json:"description"`
	Visibility  string  `json:"visibility"`
	UpdatedAt   string  `json:"updatedAt"`
}

// DashboardActivityItem is one activity-feed row.
type DashboardActivityItem struct {
	ID        string `json:"id"`
	Text      string `json:"text"`
	Author    string `json:"author"`
	Timestamp string `json:"timestamp"`
	Type      string `json:"type"`
}

// DashboardAttentionItem is one attention-queue row.
type DashboardAttentionItem struct {
	ID       string `json:"id"`
	Text     string `json:"text"`
	Severity string `json:"severity"`
	Count    int    `json:"count"`
}

// DashboardData is the response payload for GET /api/v1/dashboard.
type DashboardData struct {
	Widgets          []DashboardWidget         `json:"widgets"`
	DemoProjects     []DashboardDemoProject    `json:"demoProjects"`
	RecentOntologies []DashboardRecentOntology `json:"recentOntologies"`
	ActivityFeed     []DashboardActivityItem   `json:"activityFeed"`
	AttentionItems   []DashboardAttentionItem  `json:"attentionItems"`
}

// DashboardHandler aggregates dashboard data from org, inbox, versioning,
// and commenting sources. Sub-source failures degrade to partial data with
// metadata.errors instead of failing the whole dashboard.
type DashboardHandler struct {
	scopes            ScopeSource
	inbox             *InboxStore
	httpClient        *http.Client
	versioningBaseURL string
	commentingBaseURL string
}

// NewDashboardHandler creates a dashboard handler.
func NewDashboardHandler(scopes ScopeSource, inbox *InboxStore, versioningBaseURL, commentingBaseURL string) *DashboardHandler {
	if inbox == nil {
		inbox = NewInboxStore()
	}
	return &DashboardHandler{
		scopes:            scopes,
		inbox:             inbox,
		httpClient:        aggregationHTTPClient(),
		versioningBaseURL: strings.TrimRight(versioningBaseURL, "/"),
		commentingBaseURL: strings.TrimRight(commentingBaseURL, "/"),
	}
}

// HandleGetDashboard serves GET /api/v1/dashboard.
func (h *DashboardHandler) HandleGetDashboard(c *gin.Context) {
	start := time.Now()
	reqID := requestID(c)
	userID := currentUserID(c)
	errorsMap := map[string]string{}
	partial := false

	slog.Debug("gateway.dashboard.start",
		"request_id", reqID,
		"route", "GET /api/v1/dashboard",
	)

	ctx, cancel := context.WithTimeout(c.Request.Context(), 4*time.Second)
	defer cancel()

	projects := make([]ProjectSummary, 0)
	if h.scopes == nil {
		errorsMap["projects"] = "unavailable"
		partial = true
	} else {
		var err error
		projects, err = h.scopes.ListProjects(ctx, bearerToken(c), "")
		if err != nil {
			logUpstreamFailure("GET /api/v1/dashboard", reqID, "auth-service", err)
			errorsMap["projects"] = "unavailable"
			partial = true
			projects = make([]ProjectSummary, 0)
		}
	}

	activity, activityFailed := h.collectActivity(ctx, c, projects, reqID)
	if activityFailed {
		errorsMap["activity"] = "unavailable"
		partial = true
	}

	counters := h.inbox.Counters(userID)
	widgets := []DashboardWidget{
		{
			ID:       "review_requested",
			Title:    "Review requested",
			Count:    counters.ReviewRequested,
			Icon:     "git-merge",
			Subtitle: "Merge requests awaiting your review",
			Time:     "",
		},
		{
			ID:       "mentions",
			Title:    "Mentions",
			Count:    counters.Mentions,
			Icon:     "message-square",
			Subtitle: "Mentions in discussions",
			Time:     "",
		},
		{
			ID:       "waiting_for_me",
			Title:    "Waiting for me",
			Count:    counters.WaitingForMe,
			Icon:     "user-check",
			Subtitle: "Items waiting on your action",
			Time:     "",
		},
	}
	projectWidget := DashboardWidget{
		ID:       "projects",
		Title:    "Projects",
		Count:    len(projects),
		Icon:     "folder",
		Subtitle: "Visible projects",
		Time:     "",
	}
	if msg, failed := errorsMap["projects"]; failed {
		projectWidget.Error = msg
	}
	widgets = append(widgets, projectWidget)

	recent := make([]DashboardRecentOntology, 0, len(projects))
	for _, p := range projects {
		var desc *string
		if p.Description != "" {
			d := p.Description
			desc = &d
		}
		recent = append(recent, DashboardRecentOntology{
			ID:          p.ID,
			Name:        p.Name,
			Description: desc,
			Visibility:  p.Visibility,
			UpdatedAt:   "",
		})
	}

	attention := make([]DashboardAttentionItem, 0)
	for _, item := range h.inbox.List(userID, "all") {
		if item.Done {
			continue
		}
		attention = append(attention, DashboardAttentionItem{
			ID:       item.ID,
			Text:     item.Title,
			Severity: item.Kind,
			Count:    1,
		})
	}

	demoProjects, demosFailed := h.collectDemoProjects(ctx, c, projects)
	if demosFailed {
		errorsMap["demoProjects"] = "unavailable"
		partial = true
	}

	data := DashboardData{
		Widgets:          widgets,
		DemoProjects:     demoProjects,
		RecentOntologies: recent,
		ActivityFeed:     activity,
		AttentionItems:   attention,
	}
	metadata := map[string]any{
		"generatedAt": time.Now().UTC().Format(time.RFC3339),
		"partial":     partial,
	}
	if len(errorsMap) > 0 {
		metadata["errors"] = errorsMap
	}

	writeEnvelope(c, http.StatusOK, data, metadata)
	logRequestFinished(c, "GET /api/v1/dashboard", start)
}

// collectDemoProjects resolves the five VEDO Demos projects from the
// caller-visible scopes. Returns a failure flag for partial-degradation metadata.
func (h *DashboardHandler) collectDemoProjects(
	ctx context.Context,
	c *gin.Context,
	projects []ProjectSummary,
) ([]DashboardDemoProject, bool) {
	if h.scopes == nil {
		return []DashboardDemoProject{}, true
	}
	groups, err := h.scopes.ListGroups(ctx, bearerToken(c), "")
	if err != nil {
		logUpstreamFailure("GET /api/v1/dashboard", requestID(c), "auth-service", err)
		return []DashboardDemoProject{}, true
	}
	group, ok := findDemoGroup(groups)
	if !ok {
		return []DashboardDemoProject{}, false
	}
	demoScopes := filterProjectsByGroup(projects, groups, group.ID)
	out := make([]DashboardDemoProject, 0, len(demoScopes))
	for _, p := range demoScopes {
		out = append(out, DashboardDemoProject{
			ID:          p.ID,
			Name:        p.Name,
			Description: p.Description,
		})
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Name < out[j].Name })
	return out, false
}

type versioningCommitsResponse struct {
	Items []struct {
		ID         string `json:"id"`
		Message    string `json:"message"`
		AuthorName string `json:"author_name"`
		CreatedAt  string `json:"created_at"`
	} `json:"items"`
}

type commentingFeedResponse struct {
	Comments []struct {
		ID        string `json:"id"`
		Body      string `json:"body"`
		AuthorID  string `json:"author_id"`
		CreatedAt string `json:"created_at"`
	} `json:"comments"`
}

const dashboardActivityProjectLimit = 3
const dashboardActivityPerSourceLimit = 3
const dashboardActivityMaxItems = 10

func (h *DashboardHandler) collectActivity(
	ctx context.Context,
	c *gin.Context,
	projects []ProjectSummary,
	reqID string,
) ([]DashboardActivityItem, bool) {
	items := make([]DashboardActivityItem, 0)
	if len(projects) == 0 {
		return items, false
	}
	limit := len(projects)
	if limit > dashboardActivityProjectLimit {
		limit = dashboardActivityProjectLimit
	}
	authorization := c.GetHeader("Authorization")
	traceID := c.GetHeader("X-Trace-Id")

	var (
		mu     sync.Mutex
		wg     sync.WaitGroup
		failed bool
	)
	for _, project := range projects[:limit] {
		project := project
		wg.Add(1)
		go func() {
			defer wg.Done()
			if h.versioningBaseURL != "" {
				var resp versioningCommitsResponse
				u := fmt.Sprintf("%s/api/v1/projects/%s/repository/commits?per_page=%d",
					h.versioningBaseURL, url.PathEscape(project.ID), dashboardActivityPerSourceLimit)
				status, err := fetchUpstreamJSON(ctx, h.httpClient, u, authorization, traceID, &resp)
				if err != nil || status < 200 || status >= 300 {
					if err != nil {
						logUpstreamFailure("GET /api/v1/dashboard", reqID, "versioning-service", err)
					} else {
						logUpstreamFailure("GET /api/v1/dashboard", reqID, "versioning-service", nil)
					}
					mu.Lock()
					failed = true
					mu.Unlock()
				} else {
					mu.Lock()
					for _, commit := range resp.Items {
						items = append(items, DashboardActivityItem{
							ID:        "commit-" + commit.ID,
							Text:      commit.Message,
							Author:    commit.AuthorName,
							Timestamp: commit.CreatedAt,
							Type:      "commit",
						})
					}
					mu.Unlock()
				}
			}
			ontologyID := project.OntologyID
			if ontologyID == "" {
				ontologyID = project.ID
			}
			if h.commentingBaseURL != "" {
				slog.Debug("gateway.dashboard.comment_feed",
					"project_id", project.ID,
					"canonical_ontology_id", ontologyID,
					"request_id", reqID,
				)
				var resp commentingFeedResponse
				u := fmt.Sprintf("%s/api/v1/ontologies/%s/comment-feed?limit=%d",
					h.commentingBaseURL, url.PathEscape(ontologyID), dashboardActivityPerSourceLimit)
				status, err := fetchUpstreamJSON(ctx, h.httpClient, u, authorization, traceID, &resp)
				if err != nil || status < 200 || status >= 300 {
					if err != nil {
						logUpstreamFailure("GET /api/v1/dashboard", reqID, "commenting-service", err)
					} else {
						logUpstreamFailure("GET /api/v1/dashboard", reqID, "commenting-service", nil)
					}
					mu.Lock()
					failed = true
					mu.Unlock()
				} else {
					mu.Lock()
					for _, comment := range resp.Comments {
						items = append(items, DashboardActivityItem{
							ID:        "comment-" + comment.ID,
							Text:      comment.Body,
							Author:    comment.AuthorID,
							Timestamp: comment.CreatedAt,
							Type:      "comment",
						})
					}
					mu.Unlock()
				}
			}
		}()
	}
	wg.Wait()

	if len(items) > dashboardActivityMaxItems {
		items = items[:dashboardActivityMaxItems]
	}
	// Stable ordering by timestamp (newest first) keeps the response deterministic.
	for i := 1; i < len(items); i++ {
		for j := i; j > 0 && items[j].Timestamp > items[j-1].Timestamp; j-- {
			items[j], items[j-1] = items[j-1], items[j]
		}
	}
	return items, failed
}

// MarshalJSON keeps dashboard payload stable even if slices are nil.
func (d DashboardData) MarshalJSON() ([]byte, error) {
	type alias DashboardData
	if d.DemoProjects == nil {
		d.DemoProjects = []DashboardDemoProject{}
	}
	if d.RecentOntologies == nil {
		d.RecentOntologies = []DashboardRecentOntology{}
	}
	if d.ActivityFeed == nil {
		d.ActivityFeed = []DashboardActivityItem{}
	}
	if d.AttentionItems == nil {
		d.AttentionItems = []DashboardAttentionItem{}
	}
	if d.Widgets == nil {
		d.Widgets = []DashboardWidget{}
	}
	return json.Marshal(alias(d))
}
