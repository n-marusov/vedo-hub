package cli

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"vedo-core/src/cli/internal/backup"
	"vedo-core/src/cli/internal/diagnostics"
	"vedo-core/src/cli/internal/executil"
	"vedo-core/src/cli/internal/operr"
)

type opsFakeRunner struct {
	calls [][]string
}

func (r *opsFakeRunner) Run(ctx context.Context, name string, args []string, env []string) (string, string, error) {
	r.calls = append(r.calls, append([]string{name}, args...))
	base := filepath.Base(name)
	switch {
	case base == "pg_dump":
		outputFile := args[len(args)-1]
		if err := os.WriteFile(outputFile, []byte("PG-DUMP"), 0o640); err != nil {
			return "", err.Error(), err
		}
		return "", "", nil
	case base == "neo4j-admin":
		if len(args) >= 3 && args[0] == "database" && args[1] == "load" {
			return "loaded", "", nil
		}
		toPath := ""
		for _, arg := range args {
			if strings.HasPrefix(arg, "--to-path=") {
				toPath = strings.TrimPrefix(arg, "--to-path=")
			}
		}
		if toPath == "" {
			return "", "missing --to-path", errors.New("exit status 1")
		}
		if err := os.MkdirAll(toPath, 0o750); err != nil {
			return "", err.Error(), err
		}
		if err := os.WriteFile(filepath.Join(toPath, "neo4j.dump"), []byte("NEO4J-DUMP"), 0o640); err != nil {
			return "", err.Error(), err
		}
		return "", "", nil
	case base == "mc":
		if len(args) >= 3 && args[0] == "mirror" {
			destination := args[len(args)-1]
			if strings.HasPrefix(destination, "local/") {
				return "", "", nil
			}
			if err := os.MkdirAll(destination, 0o750); err != nil {
				return "", err.Error(), err
			}
			if err := os.WriteFile(filepath.Join(destination, "object.txt"), []byte("MINIO-OBJECT"), 0o640); err != nil {
				return "", err.Error(), err
			}
		}
		return "", "", nil
	case base == "psql", base == "cypher-shell":
		return "1\n", "", nil
	case base == "pg_restore":
		return "restored", "", nil
	default:
		return "", "unsupported command " + name, errors.New("exit status 1")
	}
}

func newOpsBackupService(t *testing.T, runner executil.Runner) *backup.Service {
	t.Helper()
	return backup.NewService(backup.Config{
		Dir:    t.TempDir(),
		Runner: runner,
		Now:    func() time.Time { return time.Date(2026, 6, 10, 12, 0, 0, 0, time.UTC) },
		PG: backup.PGSettings{
			Host:        "localhost",
			Port:        "5432",
			User:        "postgres",
			PasswordEnv: "OPS_TEST_PG_PASSWORD",
			Databases:   []string{"vedo_versioning"},
		},
		Neo4j: backup.Neo4jSettings{
			Database:    "neo4j",
			User:        "neo4j",
			PasswordEnv: "OPS_TEST_NEO4J_PASSWORD",
		},
		MinIO:      backup.MinIOSettings{Alias: "local", Bucket: "vedo"},
		PostChecks: []backup.PostCheck{},
	})
}

func TestDiagnoseTrace_MissingID_ReturnsRequiredError(t *testing.T) {
	// given: a diagnose trace invocation without a trace id
	input := CliInput{Command: CmdDiagnoseTrace, OutputFormat: FormatJSON, RequestID: "req-trace-missing"}

	// when: the command executes
	output := ExecuteCommand(input)

	// then: the missing trace id is rejected
	if output.Error == nil || output.Error.Code != "CLI_TRACE_ID_REQUIRED" {
		t.Fatalf("expected CLI_TRACE_ID_REQUIRED, got %+v", output.Error)
	}
}

func TestDiagnoseTrace_ValidTrace_ReturnsStructuredDiagnosis(t *testing.T) {
	// given: diagnostics returns a correlated trace diagnosis
	original := diagnoseTraceFn
	t.Cleanup(func() { diagnoseTraceFn = original })
	diagnoseTraceFn = func(ctx context.Context, cfg diagnostics.Config, traceID string) (*diagnostics.TraceDiagnosis, error) {
		return &diagnostics.TraceDiagnosis{
			TraceID:         traceID,
			Found:           true,
			MatchedSpans:    5,
			MatchedLogs:     3,
			MatchedMetrics:  2,
			FailingServices: []string{"ontology-service"},
			Backends:        []diagnostics.BackendStatus{{Name: "tempo", Status: "ok"}},
		}, nil
	}
	input := CliInput{Command: CmdDiagnoseTrace, OutputFormat: FormatJSON, TraceID: "abc123", RequestID: "req-trace-ok"}

	// when: the command executes
	output := ExecuteCommand(input)

	// then: structured trace diagnosis is returned
	if output.Status != "ok" || output.Data == nil || output.Data.Trace == nil {
		t.Fatalf("expected trace diagnosis, got %+v", output)
	}
	if output.Data.Trace.TraceID != "abc123" || output.Data.Trace.MatchedSpans != 5 {
		t.Fatalf("unexpected diagnosis: %+v", output.Data.Trace)
	}
	if !strings.Contains(output.Data.Result, "spans=5") || !strings.Contains(output.Data.Result, "logs=3") {
		t.Fatalf("unexpected result summary: %q", output.Data.Result)
	}
	if len(output.Data.GuardrailsApplied) == 0 {
		t.Fatal("expected guardrails to be recorded")
	}
}

func TestDiagnoseTrace_TraceNotFound_ReturnsErrorWithDiagnosis(t *testing.T) {
	// given: Tempo does not contain the trace
	original := diagnoseTraceFn
	t.Cleanup(func() { diagnoseTraceFn = original })
	diagnoseTraceFn = func(ctx context.Context, cfg diagnostics.Config, traceID string) (*diagnostics.TraceDiagnosis, error) {
		return &diagnostics.TraceDiagnosis{
			TraceID:        traceID,
			Found:          false,
			Recommendation: "check retention and propagation",
			Backends:       []diagnostics.BackendStatus{{Name: "tempo", Status: "not_found"}},
		}, operr.New("DIAGNOSE_TRACE_NOT_FOUND", "trace not found in Tempo")
	}
	input := CliInput{Command: CmdDiagnoseTrace, OutputFormat: FormatJSON, TraceID: "missing", RequestID: "req-trace-missing-tempo"}

	// when: the command executes
	output := ExecuteCommand(input)

	// then: the error includes the partial diagnosis
	if output.Status != "error" || output.Error == nil || output.Error.Code != "DIAGNOSE_TRACE_NOT_FOUND" {
		t.Fatalf("expected DIAGNOSE_TRACE_NOT_FOUND, got %+v", output.Error)
	}
	if output.Data == nil || output.Data.Trace == nil || output.Data.Result != "trace-not-found" {
		t.Fatalf("expected trace diagnosis on error, got %+v", output.Data)
	}
}

func TestDiagnoseCompose_Healthy_ReturnsComposeDiagnostics(t *testing.T) {
	// given: compose reports all services healthy
	original := diagnoseComposeFn
	t.Cleanup(func() { diagnoseComposeFn = original })
	diagnoseComposeFn = func(ctx context.Context, cfg diagnostics.Config, opts diagnostics.ComposeOptions) (*diagnostics.ComposeDiagnosis, error) {
		return &diagnostics.ComposeDiagnosis{
			ComposeFile: "deploy/docker-compose.dev.yml",
			Total:       3,
			Healthy:     3,
			Unhealthy:   []string{},
		}, nil
	}
	input := CliInput{Command: CmdDiagnoseCompose, OutputFormat: FormatJSON, RequestID: "req-compose-ok"}

	// when: the command executes
	output := ExecuteCommand(input)

	// then: compose health totals are returned
	if output.Status != "ok" || output.Data == nil || output.Data.Diagnostics == nil {
		t.Fatalf("expected compose diagnostics, got %+v", output)
	}
	if output.Data.Diagnostics.ComposeServicesTotal != 3 || output.Data.Diagnostics.ComposeServicesHealthy != 3 {
		t.Fatalf("unexpected diagnostics: %+v", output.Data.Diagnostics)
	}
	if output.Data.Result != "compose-diag-ok healthy=3/3" {
		t.Fatalf("unexpected result: %q", output.Data.Result)
	}
}

func TestDiagnoseCompose_Unhealthy_ReturnsErrorWithDiagnostics(t *testing.T) {
	// given: one compose service is unhealthy
	original := diagnoseComposeFn
	t.Cleanup(func() { diagnoseComposeFn = original })
	diagnoseComposeFn = func(ctx context.Context, cfg diagnostics.Config, opts diagnostics.ComposeOptions) (*diagnostics.ComposeDiagnosis, error) {
		return &diagnostics.ComposeDiagnosis{
			ComposeFile: "deploy/docker-compose.dev.yml",
			Total:       2,
			Healthy:     1,
			Unhealthy:   []string{"vedo-neo4j-1"},
		}, operr.New("CLI_DIAGNOSE_COMPOSE_UNHEALTHY", "1 of 2 compose services unhealthy")
	}
	input := CliInput{Command: CmdDiagnoseCompose, OutputFormat: FormatJSON, RequestID: "req-compose-bad"}

	// when: the command executes
	output := ExecuteCommand(input)

	// then: the error carries the unhealthy service list
	if output.Status != "error" || output.Error == nil || output.Error.Code != "CLI_DIAGNOSE_COMPOSE_UNHEALTHY" {
		t.Fatalf("expected CLI_DIAGNOSE_COMPOSE_UNHEALTHY, got %+v", output.Error)
	}
	if output.Data == nil || output.Data.Diagnostics == nil || len(output.Data.Diagnostics.UnhealthyServices) != 1 {
		t.Fatalf("expected unhealthy service diagnostics, got %+v", output.Data)
	}
}

func TestBackupCreate_MissingFullFlag_ReturnsError(t *testing.T) {
	// given: backup create without --full
	input := CliInput{Command: CmdBackupCreate, OutputFormat: FormatJSON, BackupName: "pre-upgrade", RequestID: "req-backup-nofull"}

	// when: the command executes
	output := ExecuteCommand(input)

	// then: the explicit full flag is required
	if output.Error == nil || output.Error.Code != "CLI_BACKUP_FULL_REQUIRED" {
		t.Fatalf("expected CLI_BACKUP_FULL_REQUIRED, got %+v", output.Error)
	}
}

func TestBackupCreate_FullFlag_ReturnsVerifiedBackup(t *testing.T) {
	// given: a backup service with scripted tools
	original := newBackupService
	t.Cleanup(func() { newBackupService = original })
	newBackupService = func() *backup.Service { return newOpsBackupService(t, &opsFakeRunner{}) }
	input := CliInput{Command: CmdBackupCreate, OutputFormat: FormatJSON, BackupName: "pre-upgrade", Full: true, RequestID: "req-backup-ok"}

	// when: the command executes
	output := ExecuteCommand(input)

	// then: backup id and verification result are returned
	if output.Status != "ok" || output.Data == nil || output.Data.Backup == nil {
		t.Fatalf("expected backup report, got %+v", output)
	}
	if output.Data.Backup.ID != "backup-20260610-120000-pre-upgrade" {
		t.Fatalf("unexpected backup id %q", output.Data.Backup.ID)
	}
	if output.Data.Backup.Verification == nil || output.Data.Backup.Verification.Status != "valid" {
		t.Fatalf("expected verified backup, got %+v", output.Data.Backup.Verification)
	}
	if !strings.Contains(output.Data.Result, "backup-created") {
		t.Fatalf("unexpected result %q", output.Data.Result)
	}
}

func TestBackupVerify_MissingID_ReturnsRequiredError(t *testing.T) {
	// given: backup verify without an id
	input := CliInput{Command: CmdBackupVerify, OutputFormat: FormatJSON, RequestID: "req-verify-noid"}

	// when: the command executes
	output := ExecuteCommand(input)

	// then: the missing id is rejected
	if output.Error == nil || output.Error.Code != "CLI_BACKUP_ID_REQUIRED" {
		t.Fatalf("expected CLI_BACKUP_ID_REQUIRED, got %+v", output.Error)
	}
}

func TestBackupSchedule_ValidCron_ReturnsSchedulePlan(t *testing.T) {
	// given: a backup service with a temp directory
	original := newBackupService
	t.Cleanup(func() { newBackupService = original })
	service := newOpsBackupService(t, &opsFakeRunner{})
	newBackupService = func() *backup.Service { return service }
	input := CliInput{Command: CmdBackupSchedule, OutputFormat: FormatJSON, Cron: "0 3 * * *", RequestID: "req-schedule"}

	// when: the command executes
	output := ExecuteCommand(input)

	// then: the schedule plan is returned and written
	if output.Status != "ok" || output.Data == nil || output.Data.BackupSchedule == nil {
		t.Fatalf("expected schedule plan, got %+v", output)
	}
	if output.Data.BackupSchedule.FullCron != "0 3 * * *" {
		t.Fatalf("unexpected cron %q", output.Data.BackupSchedule.FullCron)
	}
	if _, err := os.Stat(output.Data.BackupSchedule.Path); err != nil {
		t.Fatalf("expected schedule file: %v", err)
	}
}

func TestRestore_ServiceAccount_ReturnsGuardrailNotSatisfied(t *testing.T) {
	// given: a service account attempts restore
	resetMFAChallengesForTests()
	input := CliInput{
		Command:        CmdRestore,
		OutputFormat:   FormatJSON,
		BackupID:       "backup-1",
		ActorType:      ActorServiceAccount,
		MFAChallengeID: "mfa-sa",
		RequestID:      "req-restore-sa",
	}

	// when: the command executes
	output := ExecuteCommand(input)

	// then: category A/B guardrail blocks the service account
	if output.Error == nil || output.Error.Code != "CLI_GUARDRAIL_NOT_SATISFIED" {
		t.Fatalf("expected CLI_GUARDRAIL_NOT_SATISFIED, got %+v", output.Error)
	}
}

func TestRestore_MissingMFA_ReturnsMFARequired(t *testing.T) {
	// given: a user attempts restore without a fresh MFA challenge
	resetMFAChallengesForTests()
	input := CliInput{Command: CmdRestore, OutputFormat: FormatJSON, BackupID: "backup-1", ActorType: ActorUser, RequestID: "req-restore-nomfa"}

	// when: the command executes
	output := ExecuteCommand(input)

	// then: MFA is required
	if output.Error == nil || output.Error.Code != "CLI_MFA_REQUIRED" {
		t.Fatalf("expected CLI_MFA_REQUIRED, got %+v", output.Error)
	}
}

func TestRestore_ProductionWithoutTicket_ReturnsPAMError(t *testing.T) {
	// given: a production restore without an incident ticket
	resetMFAChallengesForTests()
	input := CliInput{
		Command:           CmdRestore,
		OutputFormat:      FormatJSON,
		BackupID:          "backup-1",
		TargetEnvironment: EnvProduction,
		ActorRole:         "SRE",
		MFAFactor:         "webauthn",
		TTLMinutes:        30,
		MFAChallengeID:    "mfa-prod-ticket",
		RequestID:         "req-restore-pam-ticket",
	}

	// when: the command executes
	output := ExecuteCommand(input)

	// then: PAM denies the session without a ticket
	if output.Error == nil || output.Error.Code != "PAM_TICKET_REQUIRED" {
		t.Fatalf("expected PAM_TICKET_REQUIRED, got %+v", output.Error)
	}
}

func TestRestore_ValidLocalBackup_RunsRestore(t *testing.T) {
	// given: a verified backup and a fresh MFA challenge
	resetMFAChallengesForTests()
	service := newOpsBackupService(t, &opsFakeRunner{})
	created, err := service.Create(context.Background(), "pre-upgrade", true)
	if err != nil {
		t.Fatalf("setup backup failed: %v", err)
	}
	original := newBackupService
	t.Cleanup(func() { newBackupService = original })
	newBackupService = func() *backup.Service { return service }
	input := CliInput{
		Command:        CmdRestore,
		OutputFormat:   FormatJSON,
		BackupID:       created.ID,
		ActorType:      ActorUser,
		MFAChallengeID: "mfa-restore-local",
		RequestID:      "req-restore-local",
	}

	// when: the command executes
	output := ExecuteCommand(input)

	// then: restore completes with steps and post-checks
	if output.Status != "ok" || output.Data == nil || output.Data.Restore == nil {
		t.Fatalf("expected restore report, got %+v error=%+v", output, output.Error)
	}
	if output.Data.Restore.Status != "ok" || len(output.Data.Restore.Steps) < 4 {
		t.Fatalf("unexpected restore report: %+v", output.Data.Restore)
	}
	if !output.Data.MFAChallengePerformed {
		t.Fatal("expected MFA challenge to be recorded")
	}
}

func TestRestore_ProductionWithPAMAndTicket_RunsRestore(t *testing.T) {
	// given: a verified backup and a production PAM-approved session
	resetMFAChallengesForTests()
	service := newOpsBackupService(t, &opsFakeRunner{})
	created, err := service.Create(context.Background(), "pre-upgrade", true)
	if err != nil {
		t.Fatalf("setup backup failed: %v", err)
	}
	original := newBackupService
	t.Cleanup(func() { newBackupService = original })
	newBackupService = func() *backup.Service { return service }
	input := CliInput{
		Command:           CmdRestore,
		OutputFormat:      FormatJSON,
		BackupID:          created.ID,
		TargetEnvironment: EnvProduction,
		TicketID:          "INC-2026-001",
		ActorRole:         "SRE",
		MFAFactor:         "webauthn",
		TTLMinutes:        30,
		MFAChallengeID:    "mfa-restore-prod",
		RequestID:         "req-restore-prod",
	}

	// when: the command executes
	output := ExecuteCommand(input)

	// then: PAM approves and restore completes
	if output.Status != "ok" || output.Data == nil || output.Data.Restore == nil || output.Data.Restore.Status != "ok" {
		t.Fatalf("expected production restore to complete, got %+v error=%+v", output, output.Error)
	}
}

func TestExecuteCommand_OperationsLogging_IncludesTargetAndExitReason(t *testing.T) {
	// given: a failing operations command
	input := CliInput{Command: CmdBackupVerify, OutputFormat: FormatJSON, BackupID: "backup-missing", RequestID: "req-ops-log"}

	// when: the command executes with log capture
	output := captureSlog(t, func() { ExecuteCommand(input) })

	// then: command, target, duration, and exit reason are logged
	for _, field := range []string{`command="backup verify"`, "target=backup-missing", "duration_ms=", "exit_reason=CLI_BACKUP_NOT_FOUND"} {
		if !strings.Contains(output, field) {
			t.Fatalf("expected %q in logs, got: %s", field, output)
		}
	}
}

func TestBackupCreate_SecretsStayOutOfOutputAndLogs(t *testing.T) {
	// given: a database password in the environment
	t.Setenv("OPS_TEST_PG_PASSWORD", "ops-super-secret")
	original := newBackupService
	t.Cleanup(func() { newBackupService = original })
	newBackupService = func() *backup.Service { return newOpsBackupService(t, &opsFakeRunner{}) }
	input := CliInput{Command: CmdBackupCreate, OutputFormat: FormatJSON, BackupName: "secret-check", Full: true, RequestID: "req-secret"}

	// when: backup create executes with log capture
	var result CliOutput
	logs := captureSlog(t, func() { result = ExecuteCommand(input) })
	rendered := RenderOutput(result, FormatJSON)

	// then: the password never appears in logs or rendered output
	if strings.Contains(logs, "ops-super-secret") {
		t.Fatalf("logs leaked password: %s", logs)
	}
	if strings.Contains(rendered, "ops-super-secret") {
		t.Fatalf("output leaked password: %s", rendered)
	}
}
