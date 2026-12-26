package main

import (
	"bytes"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestMain_DiagnoseTraceMissingID_ReturnsNonZeroWithJSONError(t *testing.T) {
	// given: diagnose trace invoked without --id
	var stdout, stderr bytes.Buffer

	// when: the CLI runs
	code := run([]string{"diagnose", "trace", "--format", "json"}, &stdout, &stderr)

	// then: exit code is non-zero and structured error is printed
	if code == 0 {
		t.Fatalf("expected non-zero exit code, stdout=%s", stdout.String())
	}
	if !strings.Contains(stdout.String(), `"code": "CLI_TRACE_ID_REQUIRED"`) {
		t.Fatalf("expected CLI_TRACE_ID_REQUIRED in output, got %s", stdout.String())
	}
}

func TestMain_BackupVerifyUnknownID_ReturnsNonZero(t *testing.T) {
	// given: an empty backup directory and an unknown backup id
	t.Setenv("VEDO_BACKUP_DIR", t.TempDir())
	var stdout, stderr bytes.Buffer

	// when: backup verify runs
	code := run([]string{"backup", "verify", "--id", "backup-missing", "--format", "json"}, &stdout, &stderr)

	// then: exit code is non-zero with a structured error
	if code == 0 {
		t.Fatalf("expected non-zero exit code, stdout=%s", stdout.String())
	}
	if !strings.Contains(stdout.String(), "CLI_BACKUP_NOT_FOUND") {
		t.Fatalf("expected CLI_BACKUP_NOT_FOUND in output, got %s", stdout.String())
	}
}

func TestMain_BackupSchedule_WritesScheduleAndExitsZero(t *testing.T) {
	// given: a temporary backup directory
	backupDir := t.TempDir()
	t.Setenv("VEDO_BACKUP_DIR", backupDir)
	var stdout, stderr bytes.Buffer

	// when: backup schedule runs
	code := run([]string{"backup", "schedule", "--format", "json"}, &stdout, &stderr)

	// then: exit code is zero and the schedule file is written
	if code != 0 {
		t.Fatalf("expected exit code 0, got %d: %s %s", code, stdout.String(), stderr.String())
	}
	if !strings.Contains(stdout.String(), `"full_cron": "0 2 * * *"`) {
		t.Fatalf("expected schedule plan in output, got %s", stdout.String())
	}
	if _, err := os.Stat(filepath.Join(backupDir, "schedule.json")); err != nil {
		t.Fatalf("expected schedule.json: %v", err)
	}
}

func TestMain_RestoreWithoutMFA_ReturnsNonZero(t *testing.T) {
	// given: restore invoked without an MFA challenge
	t.Setenv("VEDO_BACKUP_DIR", t.TempDir())
	var stdout, stderr bytes.Buffer

	// when: restore runs
	code := run([]string{"restore", "--id", "backup-1", "--format", "json"}, &stdout, &stderr)

	// then: exit code is non-zero with CLI_MFA_REQUIRED
	if code == 0 {
		t.Fatalf("expected non-zero exit code, stdout=%s", stdout.String())
	}
	if !strings.Contains(stdout.String(), "CLI_MFA_REQUIRED") {
		t.Fatalf("expected CLI_MFA_REQUIRED, got %s", stdout.String())
	}
}

func TestMain_BackupCreateWithoutFull_ReturnsNonZero(t *testing.T) {
	// given: backup create invoked without --full
	var stdout, stderr bytes.Buffer

	// when: backup create runs
	code := run([]string{"backup", "create", "--name", "pre-upgrade", "--format", "json"}, &stdout, &stderr)

	// then: the missing full flag is rejected
	if code == 0 {
		t.Fatalf("expected non-zero exit code, stdout=%s", stdout.String())
	}
	if !strings.Contains(stdout.String(), "CLI_BACKUP_FULL_REQUIRED") {
		t.Fatalf("expected CLI_BACKUP_FULL_REQUIRED, got %s", stdout.String())
	}
}

func TestMain_DiagnoseComposeInvalidComposeFile_ReturnsDiagnosticsError(t *testing.T) {
	// given: diagnose compose with a non-existent compose file
	var stdout, stderr bytes.Buffer

	// when: the CLI runs
	code := run([]string{"diagnose", "compose", "--compose-file", filepath.Join(t.TempDir(), "missing.yml"), "--format", "json"}, &stdout, &stderr)

	// then: the command reaches diagnostics and fails with its own error code
	if code == 0 {
		t.Fatalf("expected non-zero exit code, stdout=%s", stdout.String())
	}
	if !strings.Contains(stdout.String(), "CLI_DIAGNOSE_COMPOSE_FAILED") {
		t.Fatalf("expected CLI_DIAGNOSE_COMPOSE_FAILED, got %s", stdout.String())
	}
	if strings.Contains(stdout.String(), "CLI_COMMAND_NOT_SUPPORTED") {
		t.Fatalf("diagnose compose must be dispatched, got %s", stdout.String())
	}
}

func TestMain_Help_ReturnsZeroAndUsage(t *testing.T) {
	// given: --help
	var stdout, stderr bytes.Buffer

	// when: the CLI runs
	code := run([]string{"--help"}, &stdout, &stderr)

	// then: usage is printed with zero exit code
	if code != 0 {
		t.Fatalf("expected exit code 0, got %d", code)
	}
	if !strings.Contains(stdout.String(), "vedo-cli diagnose trace") || !strings.Contains(stdout.String(), "vedo-cli backup create") {
		t.Fatalf("expected usage text, got %s", stdout.String())
	}
}

func TestMain_UnknownCommand_ReturnsNonZero(t *testing.T) {
	// given: an unknown command
	var stdout, stderr bytes.Buffer

	// when: the CLI runs
	code := run([]string{"unknown-command"}, &stdout, &stderr)

	// then: exit code is non-zero and stderr explains
	if code == 0 {
		t.Fatal("expected non-zero exit code")
	}
	if !strings.Contains(stderr.String(), "unsupported command") {
		t.Fatalf("expected unsupported command message, got %s", stderr.String())
	}
}
