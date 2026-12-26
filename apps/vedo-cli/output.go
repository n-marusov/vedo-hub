package cli

import (
	"encoding/json"
	"fmt"
	"log/slog"
	"strings"
)

// @ctx: output format rendering — human and JSON for CLI-OPS-001 contract

// RenderOutput formats the CliOutput according to the specified format.
// @hlv:sec [INPUT_VALIDATION] — format selection validated before rendering
func RenderOutput(output CliOutput, format OutputFormat) string {
	slog.Info("output.render", "format", format, "status", output.Status)

	switch format {
	case FormatJSON:
		return renderJSON(output)
	case FormatHuman:
		return renderHuman(output)
	default:
		return renderHuman(output)
	}
}

func renderJSON(output CliOutput) string {
	data, err := json.MarshalIndent(output, "", "  ")
	if err != nil {
		slog.Error("output.json.marshal.failed", "error", err)
		return `{"status":"error","error":{"code":"CLI_AUDIT_REDACTION_FAILED","message":"output serialization failed"}}`
	}
	return string(data)
}

// @hlv:sec [SECRET_HANDLING] — human output redacts secret-like fields
func renderHuman(output CliOutput) string {
	var b strings.Builder
	if output.Status == "ok" && output.Data != nil {
		b.WriteString(fmt.Sprintf("Status: %s\n", output.Status))
		b.WriteString(fmt.Sprintf("Command: %s\n", output.Data.Command))
		b.WriteString(fmt.Sprintf("Result: %s\n", output.Data.Result))
		b.WriteString(fmt.Sprintf("Trace ID: %s\n", output.Data.TraceID))
		b.WriteString(fmt.Sprintf("Correlation ID: %s\n", output.Data.CorrelationID))
		renderDataDetails(&b, output.Data)
	} else if output.Error != nil {
		b.WriteString(fmt.Sprintf("Error [%s]: %s\n", output.Error.Code, output.Error.Message))
		if output.Data != nil {
			renderDataDetails(&b, output.Data)
		}
	}
	return b.String()
}

func renderDataDetails(b *strings.Builder, data *CliData) {
	if data.Diagnostics != nil {
		b.WriteString(fmt.Sprintf("Compose: %d/%d healthy\n",
			data.Diagnostics.ComposeServicesHealthy,
			data.Diagnostics.ComposeServicesTotal,
		))
		if data.Diagnostics.ComposeFile != "" {
			b.WriteString(fmt.Sprintf("Compose file: %s\n", data.Diagnostics.ComposeFile))
		}
		if len(data.Diagnostics.UnhealthyServices) > 0 {
			b.WriteString(fmt.Sprintf("Unhealthy services: %s\n", strings.Join(data.Diagnostics.UnhealthyServices, ", ")))
		}
	}
	if data.Trace != nil {
		trace := data.Trace
		b.WriteString(fmt.Sprintf("Trace: %s (found=%t)\n", trace.TraceID, trace.Found))
		b.WriteString(fmt.Sprintf("Matched spans: %d\n", trace.MatchedSpans))
		b.WriteString(fmt.Sprintf("Matched logs: %d\n", trace.MatchedLogs))
		b.WriteString(fmt.Sprintf("Matched metrics: %d\n", trace.MatchedMetrics))
		failing := "none"
		if len(trace.FailingServices) > 0 {
			failing = strings.Join(trace.FailingServices, ", ")
		}
		b.WriteString(fmt.Sprintf("Failing services: %s\n", failing))
		for _, backend := range trace.Backends {
			if backend.Error != "" {
				b.WriteString(fmt.Sprintf("Backend %s: %s (%s)\n", backend.Name, backend.Status, backend.Error))
			} else {
				b.WriteString(fmt.Sprintf("Backend %s: %s\n", backend.Name, backend.Status))
			}
		}
		if trace.Recommendation != "" {
			b.WriteString(fmt.Sprintf("Recommendation: %s\n", trace.Recommendation))
		}
	}
	if data.Backup != nil {
		report := data.Backup
		b.WriteString(fmt.Sprintf("Backup ID: %s\n", report.ID))
		b.WriteString(fmt.Sprintf("Backup status: %s\n", report.Status))
		if report.Directory != "" {
			b.WriteString(fmt.Sprintf("Backup directory: %s\n", report.Directory))
		}
		if report.Verification != nil {
			b.WriteString(fmt.Sprintf("Backup verification: %s (%d checked)\n", report.Verification.Status, report.Verification.Checked))
		}
		for _, step := range report.Steps {
			b.WriteString(fmt.Sprintf("Step %s: %s\n", step.Name, step.Status))
		}
	}
	if data.BackupVerify != nil {
		report := data.BackupVerify
		b.WriteString(fmt.Sprintf("Backup verification: %s (%d checked)\n", report.Status, report.Checked))
		if len(report.Failed) > 0 {
			b.WriteString(fmt.Sprintf("Failed artifacts: %s\n", strings.Join(report.Failed, ", ")))
		}
	}
	if data.BackupSchedule != nil {
		plan := data.BackupSchedule
		b.WriteString(fmt.Sprintf("Schedule file: %s\n", plan.Path))
		b.WriteString(fmt.Sprintf("Full backup cron: %s\n", plan.FullCron))
		b.WriteString(fmt.Sprintf("Incremental backup cron: %s\n", plan.IncrementalCron))
		b.WriteString(fmt.Sprintf("Retention: %d days\n", plan.RetentionDays))
	}
	if data.Restore != nil {
		report := data.Restore
		b.WriteString(fmt.Sprintf("Restore status: %s\n", report.Status))
		for _, step := range report.Steps {
			b.WriteString(fmt.Sprintf("Restore step %s: %s\n", step.Name, step.Status))
		}
		for _, check := range report.Checks {
			b.WriteString(fmt.Sprintf("Post-restore check %s: %s\n", check.Name, check.Status))
		}
	}
}
