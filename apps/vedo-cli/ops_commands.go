package cli

import (
	"context"
	"fmt"
	"log/slog"
	"strings"
	"time"

	"vedo-core/src/cli/internal/audit"
	"vedo-core/src/cli/internal/backup"
	"vedo-core/src/cli/internal/diagnostics"
	"vedo-core/src/cli/internal/operr"
)

// Package-level seams allow deterministic unit tests without live observability
// backends, Docker, or external database tools.
var (
	diagnoseTraceFn   = diagnostics.DiagnoseTrace
	diagnoseComposeFn = diagnostics.DiagnoseCompose
	newBackupService  = backup.NewServiceFromEnv
)

func executeDiagnoseTrace(input CliInput, traceID string, correlationID string, controls []string) CliOutput {
	start := time.Now()
	slog.Info("cli.diagnose_trace.enter", "request_id", input.RequestID, "trace_id", traceID, "target", input.TraceID)

	diagnosis, err := diagnoseTraceFn(context.Background(), diagnostics.ConfigFromEnv(), input.TraceID)
	output := CliOutput{Status: "ok"}
	data := &CliData{
		Command:           string(input.Command),
		TraceID:           traceID,
		CorrelationID:     correlationID,
		GuardrailsApplied: controls,
		Trace:             diagnosis,
	}

	switch {
	case err != nil:
		cliErr := mapOpsError(err)
		slog.Error("cli.diagnose_trace.failed",
			"request_id", input.RequestID,
			"trace_id", traceID,
			"target", input.TraceID,
			"error_code", cliErr.Code,
			"duration_ms", time.Since(start).Milliseconds(),
		)
		data.Result = "trace-diagnose-failed"
		if cliErr.Code == "DIAGNOSE_TRACE_NOT_FOUND" {
			data.Result = "trace-not-found"
		}
		output.Status = "error"
		output.Error = cliErr
		output.Data = data
		emitOpsAudit(input, traceID, correlationID, "error", cliErr.Code, "trace_id="+input.TraceID)
		return output
	case diagnosis == nil:
		cliErr := &CliError{Code: "CLI_DIAGNOSE_TRACE_FAILED", Message: "diagnostics returned no result"}
		output.Status = "error"
		output.Error = cliErr
		output.Data = data
		emitOpsAudit(input, traceID, correlationID, "error", cliErr.Code, "trace_id="+input.TraceID)
		return output
	}

	data.Result = fmt.Sprintf("trace-correlated spans=%d logs=%d metrics=%d failing_services=%d",
		diagnosis.MatchedSpans, diagnosis.MatchedLogs, diagnosis.MatchedMetrics, len(diagnosis.FailingServices))
	output.Data = data
	slog.Info("cli.diagnose_trace.complete",
		"request_id", input.RequestID,
		"trace_id", traceID,
		"target", input.TraceID,
		"matched_spans", diagnosis.MatchedSpans,
		"matched_logs", diagnosis.MatchedLogs,
		"failing_services", len(diagnosis.FailingServices),
		"duration_ms", time.Since(start).Milliseconds(),
	)
	emitOpsAudit(input, traceID, correlationID, "ok", "", "trace_id="+input.TraceID)
	return output
}

func executeDiagnoseCompose(input CliInput, traceID string, correlationID string, controls []string) CliOutput {
	start := time.Now()
	cfg := diagnostics.ConfigFromEnv()
	opts := diagnostics.ComposeOptions{ComposeFile: input.ComposeFile, EnvFile: input.EnvFile}
	slog.Info("cli.diagnose_compose.enter", "request_id", input.RequestID, "trace_id", traceID, "compose_file", opts.ComposeFile)

	diagnosis, err := diagnoseComposeFn(context.Background(), cfg, opts)
	output := CliOutput{Status: "ok"}
	data := &CliData{
		Command:           string(input.Command),
		TraceID:           traceID,
		CorrelationID:     correlationID,
		GuardrailsApplied: controls,
	}
	if diagnosis != nil {
		data.Diagnostics = &Diagnostics{
			ComposeServicesTotal:   diagnosis.Total,
			ComposeServicesHealthy: diagnosis.Healthy,
			ComposeFile:            diagnosis.ComposeFile,
			UnhealthyServices:      diagnosis.Unhealthy,
			Services:               diagnosis.Services,
		}
	}

	if err != nil {
		cliErr := mapOpsError(err)
		data.Result = "compose-diag-failed"
		if diagnosis != nil {
			data.Result = fmt.Sprintf("compose-unhealthy healthy=%d/%d", diagnosis.Healthy, diagnosis.Total)
		}
		output.Status = "error"
		output.Error = cliErr
		output.Data = data
		slog.Error("cli.diagnose_compose.failed",
			"request_id", input.RequestID,
			"trace_id", traceID,
			"compose_file", opts.ComposeFile,
			"error_code", cliErr.Code,
			"duration_ms", time.Since(start).Milliseconds(),
		)
		emitOpsAudit(input, traceID, correlationID, "error", cliErr.Code, "compose_file="+opts.ComposeFile+" env_file="+opts.EnvFile)
		return output
	}

	data.Result = fmt.Sprintf("compose-diag-ok healthy=%d/%d", diagnosis.Healthy, diagnosis.Total)
	output.Data = data
	slog.Info("cli.diagnose_compose.complete",
		"request_id", input.RequestID,
		"trace_id", traceID,
		"compose_file", opts.ComposeFile,
		"total", diagnosis.Total,
		"healthy", diagnosis.Healthy,
		"duration_ms", time.Since(start).Milliseconds(),
	)
	emitOpsAudit(input, traceID, correlationID, "ok", "", "compose_file="+opts.ComposeFile+" env_file="+opts.EnvFile)
	return output
}

func executeBackupCreate(input CliInput, traceID string, correlationID string, controls []string) CliOutput {
	start := time.Now()
	slog.Info("cli.backup_create.enter", "request_id", input.RequestID, "trace_id", traceID, "target", input.BackupName, "full", input.Full)
	if !input.Full {
		cliErr := &CliError{Code: "CLI_BACKUP_FULL_REQUIRED", Message: "backup create requires --full"}
		emitOpsAudit(input, traceID, correlationID, "error", cliErr.Code, "name="+input.BackupName)
		return CliOutput{Status: "error", Error: cliErr}
	}

	svc := newBackupService()
	report, err := svc.Create(context.Background(), input.BackupName, input.Full)
	output := CliOutput{Status: "ok"}
	data := &CliData{
		Command:           string(input.Command),
		TraceID:           traceID,
		CorrelationID:     correlationID,
		GuardrailsApplied: controls,
	}
	if err != nil {
		cliErr := mapOpsError(err)
		data.Result = "backup-create-failed"
		if report.ID != "" {
			data.Backup = &report
			data.Result = "backup-create-failed id=" + report.ID
		}
		output.Status = "error"
		output.Error = cliErr
		output.Data = data
		slog.Error("cli.backup_create.failed",
			"request_id", input.RequestID,
			"trace_id", traceID,
			"target", input.BackupName,
			"error_code", cliErr.Code,
			"duration_ms", time.Since(start).Milliseconds(),
		)
		emitOpsAudit(input, traceID, correlationID, "error", cliErr.Code, fmt.Sprintf("name=%s full=%t", input.BackupName, input.Full))
		return output
	}

	verified := "unknown"
	if report.Verification != nil {
		verified = report.Verification.Status
	}
	data.Backup = &report
	data.Result = fmt.Sprintf("backup-created id=%s verified=%s", report.ID, verified)
	output.Data = data
	slog.Info("cli.backup_create.complete",
		"request_id", input.RequestID,
		"trace_id", traceID,
		"target", input.BackupName,
		"backup_id", report.ID,
		"verified", verified,
		"duration_ms", time.Since(start).Milliseconds(),
	)
	emitOpsAudit(input, traceID, correlationID, "ok", "", fmt.Sprintf("name=%s full=%t backup_id=%s", input.BackupName, input.Full, report.ID))
	return output
}

func executeBackupVerify(input CliInput, traceID string, correlationID string, controls []string) CliOutput {
	start := time.Now()
	slog.Info("cli.backup_verify.enter", "request_id", input.RequestID, "trace_id", traceID, "target", input.BackupID)
	svc := newBackupService()
	report, err := svc.Verify(context.Background(), input.BackupID)
	output := CliOutput{Status: "ok"}
	data := &CliData{
		Command:           string(input.Command),
		TraceID:           traceID,
		CorrelationID:     correlationID,
		GuardrailsApplied: controls,
	}
	if report.ID != "" || len(report.Artifacts) > 0 {
		data.BackupVerify = &report
	}
	if err != nil {
		cliErr := mapOpsError(err)
		data.Result = "backup-verify-failed"
		output.Status = "error"
		output.Error = cliErr
		output.Data = data
		slog.Error("cli.backup_verify.failed",
			"request_id", input.RequestID,
			"trace_id", traceID,
			"target", input.BackupID,
			"error_code", cliErr.Code,
			"duration_ms", time.Since(start).Milliseconds(),
		)
		emitOpsAudit(input, traceID, correlationID, "error", cliErr.Code, "backup_id="+input.BackupID)
		return output
	}
	data.Result = fmt.Sprintf("backup-valid checked=%d", report.Checked)
	output.Data = data
	slog.Info("cli.backup_verify.complete",
		"request_id", input.RequestID,
		"trace_id", traceID,
		"target", input.BackupID,
		"checked", report.Checked,
		"duration_ms", time.Since(start).Milliseconds(),
	)
	emitOpsAudit(input, traceID, correlationID, "ok", "", "backup_id="+input.BackupID)
	return output
}

func executeBackupSchedule(input CliInput, traceID string, correlationID string, controls []string) CliOutput {
	start := time.Now()
	slog.Info("cli.backup_schedule.enter", "request_id", input.RequestID, "trace_id", traceID, "cron", input.Cron)
	svc := newBackupService()
	plan, err := svc.Schedule(context.Background(), input.Cron)
	output := CliOutput{Status: "ok"}
	data := &CliData{
		Command:           string(input.Command),
		TraceID:           traceID,
		CorrelationID:     correlationID,
		GuardrailsApplied: controls,
	}
	if err != nil {
		cliErr := mapOpsError(err)
		data.Result = "backup-schedule-failed"
		output.Status = "error"
		output.Error = cliErr
		output.Data = data
		slog.Error("cli.backup_schedule.failed",
			"request_id", input.RequestID,
			"trace_id", traceID,
			"error_code", cliErr.Code,
			"duration_ms", time.Since(start).Milliseconds(),
		)
		emitOpsAudit(input, traceID, correlationID, "error", cliErr.Code, "cron="+input.Cron)
		return output
	}
	data.BackupSchedule = &plan
	data.Result = "backup-schedule-configured path=" + plan.Path
	output.Data = data
	slog.Info("cli.backup_schedule.complete",
		"request_id", input.RequestID,
		"trace_id", traceID,
		"path", plan.Path,
		"duration_ms", time.Since(start).Milliseconds(),
	)
	emitOpsAudit(input, traceID, correlationID, "ok", "", "cron="+plan.FullCron)
	return output
}

func executeRestore(input CliInput, traceID string, correlationID string, controls []string) CliOutput {
	start := time.Now()
	slog.Info("cli.restore.enter", "request_id", input.RequestID, "trace_id", traceID, "target", input.BackupID, "environment", input.TargetEnvironment)

	if input.TargetEnvironment == EnvProduction {
		ttl := input.TTLMinutes
		if ttl <= 0 {
			ttl = 30
		}
		role := input.ActorRole
		if role == "" {
			role = "platform-admin"
		}
		pam := EvaluatePAMAccess(PAMRequest{
			ActorRole:           role,
			TicketID:            input.TicketID,
			Scope:               "restore",
			RequestedTTLMinutes: ttl,
			MFAFactor:           input.MFAFactor,
			RequestID:           input.RequestID,
			EntityID:            input.BackupID,
		})
		if pam.Error != nil {
			slog.Error("cli.restore.pam_denied",
				"request_id", input.RequestID,
				"trace_id", traceID,
				"target", input.BackupID,
				"error_code", pam.Error.Code,
				"duration_ms", time.Since(start).Milliseconds(),
			)
			emitOpsAudit(input, traceID, correlationID, "error", pam.Error.Code, "backup_id="+input.BackupID)
			return CliOutput{Status: "error", Error: pam.Error}
		}
	}

	svc := newBackupService()
	report, err := svc.Restore(context.Background(), input.BackupID)
	output := CliOutput{Status: "ok"}
	data := &CliData{
		Command:               string(input.Command),
		TraceID:               traceID,
		CorrelationID:         correlationID,
		GuardrailsApplied:     controls,
		MFAChallengePerformed: true,
	}
	if report.ID != "" || len(report.Steps) > 0 {
		data.Restore = &report
	}
	if err != nil {
		cliErr := mapOpsError(err)
		data.Result = "restore-failed"
		output.Status = "error"
		output.Error = cliErr
		output.Data = data
		slog.Error("cli.restore.failed",
			"request_id", input.RequestID,
			"trace_id", traceID,
			"target", input.BackupID,
			"error_code", cliErr.Code,
			"duration_ms", time.Since(start).Milliseconds(),
		)
		emitOpsAudit(input, traceID, correlationID, "error", cliErr.Code, "backup_id="+input.BackupID)
		return output
	}
	data.Result = fmt.Sprintf("restore-complete steps=%d checks=%d", len(report.Steps), len(report.Checks))
	output.Data = data
	slog.Info("cli.restore.complete",
		"request_id", input.RequestID,
		"trace_id", traceID,
		"target", input.BackupID,
		"steps", len(report.Steps),
		"checks", len(report.Checks),
		"duration_ms", time.Since(start).Milliseconds(),
	)
	emitOpsAudit(input, traceID, correlationID, "ok", "", "backup_id="+input.BackupID)
	return output
}

func mapOpsError(err error) *CliError {
	if err == nil {
		return nil
	}
	code, ok := operr.CodeOf(err)
	if !ok {
		code = "CLI_COMMAND_FAILED"
	}
	message := strings.TrimPrefix(err.Error(), code+": ")
	message = strings.TrimSpace(audit.RedactInput(message))
	if len(message) > 300 {
		message = message[:300]
	}
	return &CliError{Code: code, Message: message}
}

func emitOpsAudit(input CliInput, traceID, correlationID, result, errorCode, summary string) {
	audit.EmitAuditEvent(audit.AuditEvent{
		Actor:         string(input.ActorType),
		Role:          input.ActorRole,
		Command:       string(input.Command),
		Environment:   string(input.TargetEnvironment),
		TraceID:       traceID,
		CorrelationID: correlationID,
		Result:        result,
		ErrorCode:     errorCode,
		InputSummary:  audit.RedactInput(summary),
	})
}
