package handlers

import "time"

// SeedDevInbox populates the in-memory inbox for the development owner so the
// inbox page, dashboard counters, and attention queue are not empty in dev.
// Callers gate this behind VEDO_DEV_SEED=true; production routes never call it.
func SeedDevInbox(store *InboxStore) {
	if store == nil {
		return
	}
	now := time.Now().UTC()
	at := func(minutesAgo int) string {
		return now.Add(-time.Duration(minutesAgo) * time.Minute).Format(time.RFC3339)
	}
	store.Seed("user-123", []InboxItem{
		{
			ID:        "dev-inbox-review-1",
			Kind:      "review_requested",
			Title:     "Review requested: Add review note class",
			Subtitle:  "VEDO Hub Domain · merge request !1",
			DeepLink:  "/dashboard/merge_requests",
			CreatedAt: at(12),
		},
		{
			ID:        "dev-inbox-mention-1",
			Kind:      "mention",
			Title:     "Alice mentioned you in a comment on Commit",
			Subtitle:  "VEDO Hub Domain · ontology discussion",
			DeepLink:  "/comments",
			CreatedAt: at(35),
		},
		{
			ID:        "dev-inbox-returned-1",
			Kind:      "returned",
			Title:     "Changes requested on Document merge request notes",
			Subtitle:  "VEDO Hub Domain · merge request !2",
			DeepLink:  "/dashboard/merge_requests",
			CreatedAt: at(80),
		},
		{
			ID:        "dev-inbox-validation-1",
			Kind:      "failed_validation",
			Title:     "Validation needs attention on Organization",
			Subtitle:  "Organization · ontology validation",
			DeepLink:  "/dashboard/projects",
			CreatedAt: at(140),
		},
		{
			ID:        "dev-inbox-waiting-1",
			Kind:      "waiting_for_me",
			Title:     "Approval needed for release v1.0.0",
			Subtitle:  "VEDO Hub Domain · release checklist",
			DeepLink:  "/dashboard/deployments",
			CreatedAt: at(220),
		},
	})
}
