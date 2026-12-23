// @ctx: deterministic telemetry event classifier — maps event type/source to ticket category
// @hlv:sec [INPUT_VALIDATION] — classification determines ticket category

package main

import (
	"log/slog"
	"strings"

	"vedo-core/src/services/ticket-api/ticketapi"
)

type ClassifyResult struct {
	Category ticketapi.TicketCategory
	Source   string
}

type RuleClassifier struct{}

func NewRuleClassifier() *RuleClassifier {
	return &RuleClassifier{}
}

func (r *RuleClassifier) Classify(event TelemetryEvent) *ClassifyResult {
	category := r.determineCategory(event)
	slog.Info("classifier.rules",
		"event_type", event.EventType,
		"source", event.Source,
		"category", category,
	)
	return &ClassifyResult{
		Category: category,
		Source:   "rules",
	}
}

func (r *RuleClassifier) determineCategory(event TelemetryEvent) ticketapi.TicketCategory {
	switch event.EventType {
	case "alert":
		if isSourceRelated(event.Source, []string{"sparql", "api", "gateway", "endpoint", "service"}) {
			return ticketapi.TicketCategoryPerformance
		}
		if isSourceRelated(event.Source, []string{"redis", "cache", "memcache", "cluster", "neo4j"}) {
			return ticketapi.TicketCategoryAccess
		}
		return ticketapi.TicketCategoryNeedsAnalysis
	case "log":
		return ticketapi.TicketCategoryBug
	case "metric":
		return ticketapi.TicketCategoryNeedsAnalysis
	default:
		return ticketapi.TicketCategoryNeedsAnalysis
	}
}

func isSourceRelated(source string, keywords []string) bool {
	sourceLower := strings.ToLower(source)
	for _, kw := range keywords {
		if strings.Contains(sourceLower, kw) {
			return true
		}
	}
	return false
}
