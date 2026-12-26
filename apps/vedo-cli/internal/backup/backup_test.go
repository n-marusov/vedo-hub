package backup

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"vedo-core/src/cli/internal/operr"
)

type recordedCall struct {
	Name string
	Args []string
	Env  []string
}

func (c recordedCall) joined() string {
	return c.Name + " " + strings.Join(c.Args, " ")
}

type scriptedRunner struct {
	calls      []recordedCall
	failOn     string
	failStderr string
}

func (r *scriptedRunner) Run(ctx context.Context, name string, args []string, env []string) (string, string, error) {
	call := recordedCall{Name: name, Args: append([]string{}, args...), Env: append([]string{}, env...)}
	r.calls = append(r.calls, call)
	base := filepath.Base(name)
	joined := call.joined()

	if r.failOn != "" && strings.Contains(joined, r.failOn) {
		message := r.failStderr
		if message == "" {
			message = "scripted failure"
		}
		return "", message, errors.New("exit status 1")
	}

	switch {
	case base == "pg_dump":
		outputFile := flagValue(args, "-f")
		if outputFile == "" {
			return "", "missing -f", errors.New("exit status 1")
		}
		if err := os.WriteFile(outputFile, []byte("PG-DUMP:"+flagValue(args, "-d")), 0o640); err != nil {
			return "", err.Error(), err
		}
		return "", "", nil
	case base == "pg_restore":
		return "restored", "", nil
	case base == "neo4j-admin":
		if len(args) >= 3 && args[0] == "database" && args[1] == "dump" {
			toPath := prefixValue(args, "--to-path=")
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
		}
		return "loaded", "", nil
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
			return "", "", nil
		}
		if len(args) >= 1 && args[0] == "ls" {
			return "object.txt\n", "", nil
		}
		return "", "", nil
	case base == "psql":
		return "1\n", "", nil
	case base == "cypher-shell":
		return "1\n", "", nil
	default:
		return "", "unsupported command " + name, errors.New("exit status 1")
	}
}

func flagValue(args []string, flag string) string {
	for index := range len(args) - 1 {
		if args[index] == flag {
			return args[index+1]
		}
	}
	return ""
}

func prefixValue(args []string, prefix string) string {
	for _, arg := range args {
		if strings.HasPrefix(arg, prefix) {
			return strings.TrimPrefix(arg, prefix)
		}
	}
	return ""
}

func testConfig(t *testing.T, runner *scriptedRunner) Config {
	t.Helper()
	return Config{
		Dir:    t.TempDir(),
		Runner: runner,
		Now:    func() time.Time { return time.Date(2026, 6, 10, 12, 0, 0, 0, time.UTC) },
		PG: PGSettings{
			Host:        "localhost",
			Port:        "5432",
			User:        "postgres",
			PasswordEnv: "TEST_PG_PASSWORD",
			Databases:   []string{"vedo_versioning", "vedo_org"},
		},
		Neo4j: Neo4jSettings{
			Database:    "neo4j",
			User:        "neo4j",
			PasswordEnv: "TEST_NEO4J_PASSWORD",
		},
		MinIO: MinIOSettings{Alias: "local", Bucket: "vedo"},
	}
}

func TestBackupCreate_FullName_ProducesVerifiedManifest(t *testing.T) {
	// given: a backup service with scripted external tools
	runner := &scriptedRunner{}
	cfg := testConfig(t, runner)
	service := NewService(cfg)

	// when: a full backup is created
	report, err := service.Create(context.Background(), "pre-upgrade", true)

	// then: manifest, artifacts, and verification are produced
	if err != nil {
		t.Fatalf("expected no error, got %v", err)
	}
	if report.Status != "ok" {
		t.Fatalf("expected ok status, got %s", report.Status)
	}
	if report.ID != "backup-20260610-120000-pre-upgrade" {
		t.Fatalf("unexpected backup id %q", report.ID)
	}
	if len(report.Artifacts) != 4 {
		t.Fatalf("expected 4 artifacts (2 postgres, neo4j, minio), got %d", len(report.Artifacts))
	}
	if report.Verification == nil || report.Verification.Status != "valid" || report.Verification.Checked != 4 {
		t.Fatalf("expected valid verification of 4 artifacts, got %+v", report.Verification)
	}
	if _, err := os.Stat(report.ManifestPath); err != nil {
		t.Fatalf("expected manifest at %s: %v", report.ManifestPath, err)
	}
	if len(runner.calls) != 4 {
		t.Fatalf("expected 4 tool calls, got %d", len(runner.calls))
	}
	if !strings.Contains(runner.calls[0].joined(), "pg_dump -Fc") {
		t.Fatalf("expected pg_dump -Fc first, got %s", runner.calls[0].joined())
	}
	if !strings.Contains(runner.calls[2].joined(), "neo4j-admin database dump neo4j --to-path=") {
		t.Fatalf("expected neo4j dump third, got %s", runner.calls[2].joined())
	}
	if !strings.Contains(runner.calls[3].joined(), "mc mirror --overwrite local/vedo") {
		t.Fatalf("expected minio mirror fourth, got %s", runner.calls[3].joined())
	}
}

func TestBackupCreate_PgDumpFails_ReturnsErrorAndFailedManifest(t *testing.T) {
	// given: pg_dump fails
	runner := &scriptedRunner{failOn: "pg_dump", failStderr: "connection refused"}
	cfg := testConfig(t, runner)
	service := NewService(cfg)

	// when: backup create runs
	report, err := service.Create(context.Background(), "broken", true)

	// then: the command fails and the manifest records the failed step
	code, ok := operr.CodeOf(err)
	if !ok || code != "CLI_BACKUP_CREATE_FAILED" {
		t.Fatalf("expected CLI_BACKUP_CREATE_FAILED, got %v", err)
	}
	if report.Status != "error" || len(report.Steps) == 0 || report.Steps[0].Status != "failed" {
		t.Fatalf("expected failed step in report, got %+v", report)
	}
	manifest, loadErr := loadManifest(filepath.Join(cfg.Dir, report.ID))
	if loadErr != nil {
		t.Fatalf("expected failed manifest to be written: %v", loadErr)
	}
	if manifest.Status != "failed" {
		t.Fatalf("expected manifest status failed, got %s", manifest.Status)
	}
}

func TestBackupCreate_InvalidNames_ReturnExplicitErrors(t *testing.T) {
	// given: a backup service
	service := NewService(testConfig(t, &scriptedRunner{}))

	// when: invalid names are supplied
	cases := map[string]string{
		"":          "CLI_BACKUP_NAME_REQUIRED",
		"  ":        "CLI_BACKUP_NAME_REQUIRED",
		"../escape": "CLI_BACKUP_INVALID_NAME",
		"a/b":       "CLI_BACKUP_INVALID_NAME",
		"bad$name":  "CLI_BACKUP_INVALID_NAME",
	}
	for name, wantCode := range cases {
		_, err := service.Create(context.Background(), name, true)
		// then: an explicit validation error is returned
		code, ok := operr.CodeOf(err)
		if !ok || code != wantCode {
			t.Fatalf("name %q: expected %s, got %v", name, wantCode, err)
		}
	}
}

func TestBackupVerify_UntamperedBackup_ReturnsValid(t *testing.T) {
	// given: a backup was created
	service := NewService(testConfig(t, &scriptedRunner{}))
	created, err := service.Create(context.Background(), "nightly", true)
	if err != nil {
		t.Fatalf("create failed: %v", err)
	}

	// when: the backup is verified
	report, err := service.Verify(context.Background(), created.ID)

	// then: verification succeeds for every artifact
	if err != nil {
		t.Fatalf("expected no error, got %v", err)
	}
	if report.Status != "valid" || report.Checked != 4 || len(report.Failed) != 0 {
		t.Fatalf("unexpected verify report: %+v", report)
	}
}

func TestBackupVerify_TamperedArtifact_ReturnsInvalid(t *testing.T) {
	// given: a backup artifact is modified after creation
	cfg := testConfig(t, &scriptedRunner{})
	service := NewService(cfg)
	created, err := service.Create(context.Background(), "nightly", true)
	if err != nil {
		t.Fatalf("create failed: %v", err)
	}
	dumpPath := filepath.Join(cfg.Dir, created.ID, "postgres-vedo_versioning.dump")
	if err := os.WriteFile(dumpPath, []byte("TAMPERED"), 0o640); err != nil {
		t.Fatalf("tamper failed: %v", err)
	}

	// when: the backup is verified
	report, err := service.Verify(context.Background(), created.ID)

	// then: verification fails and identifies the artifact
	code, ok := operr.CodeOf(err)
	if !ok || code != "CLI_BACKUP_VERIFY_FAILED" {
		t.Fatalf("expected CLI_BACKUP_VERIFY_FAILED, got %v", err)
	}
	if report.Status != "invalid" || len(report.Failed) == 0 {
		t.Fatalf("expected invalid report, got %+v", report)
	}
	if !strings.Contains(strings.Join(report.Failed, ","), "checksum mismatch") {
		t.Fatalf("expected checksum mismatch detail, got %v", report.Failed)
	}
}

func TestBackupVerify_UnknownOrUnsafeID_ReturnsNotFound(t *testing.T) {
	// given: a backup service
	service := NewService(testConfig(t, &scriptedRunner{}))

	// when: unknown or path-traversal ids are verified
	_, err := service.Verify(context.Background(), "backup-does-not-exist")
	code, ok := operr.CodeOf(err)
	// then: not found is returned
	if !ok || code != "CLI_BACKUP_NOT_FOUND" {
		t.Fatalf("expected CLI_BACKUP_NOT_FOUND, got %v", err)
	}

	_, err = service.Verify(context.Background(), "../escape")
	code, ok = operr.CodeOf(err)
	if !ok || code != "CLI_BACKUP_NOT_FOUND" {
		t.Fatalf("expected CLI_BACKUP_NOT_FOUND for traversal id, got %v", err)
	}

	_, err = service.Verify(context.Background(), "")
	code, ok = operr.CodeOf(err)
	if !ok || code != "CLI_BACKUP_ID_REQUIRED" {
		t.Fatalf("expected CLI_BACKUP_ID_REQUIRED, got %v", err)
	}
}

func TestBackupVerify_ManifestPathTraversal_ReturnsInvalid(t *testing.T) {
	// given: a manifest whose artifact path escapes the backup directory
	cfg := testConfig(t, &scriptedRunner{})
	service := NewService(cfg)
	created, err := service.Create(context.Background(), "nightly", true)
	if err != nil {
		t.Fatalf("create failed: %v", err)
	}
	manifestPath := created.ManifestPath
	data, err := os.ReadFile(manifestPath)
	if err != nil {
		t.Fatalf("read manifest failed: %v", err)
	}
	var manifest Manifest
	if err := json.Unmarshal(data, &manifest); err != nil {
		t.Fatalf("unmarshal manifest failed: %v", err)
	}
	manifest.Artifacts[0].Path = "../outside.dump"
	if err := saveManifest(filepath.Join(cfg.Dir, created.ID), manifest); err != nil {
		t.Fatalf("save manifest failed: %v", err)
	}

	// when: the backup is verified
	report, err := service.Verify(context.Background(), created.ID)

	// then: the unsafe path is rejected
	code, ok := operr.CodeOf(err)
	if !ok || code != "CLI_BACKUP_VERIFY_FAILED" {
		t.Fatalf("expected CLI_BACKUP_VERIFY_FAILED, got %v", err)
	}
	if len(report.Failed) == 0 || !strings.Contains(strings.Join(report.Failed, ","), "escapes") {
		t.Fatalf("expected path escape failure, got %v", report.Failed)
	}
}

func TestBackupSchedule_DefaultCron_WritesManifest(t *testing.T) {
	// given: a backup service
	cfg := testConfig(t, &scriptedRunner{})
	service := NewService(cfg)

	// when: the schedule is configured
	plan, err := service.Schedule(context.Background(), "")

	// then: the default full/incremental plan is written
	if err != nil {
		t.Fatalf("expected no error, got %v", err)
	}
	if plan.FullCron != "0 2 * * *" || plan.IncrementalCron != "0 * * * *" || plan.RetentionDays != 90 {
		t.Fatalf("unexpected schedule plan: %+v", plan)
	}
	if _, err := os.Stat(plan.Path); err != nil {
		t.Fatalf("expected schedule file %s: %v", plan.Path, err)
	}
	if plan.Command != "vedo-cli backup create --full --name scheduled-20260610" {
		t.Fatalf("unexpected scheduled command %q", plan.Command)
	}

	// when: an invalid cron is supplied
	_, err = service.Schedule(context.Background(), "not-a-cron")
	code, ok := operr.CodeOf(err)
	// then: it is rejected
	if !ok || code != "CLI_BACKUP_SCHEDULE_FAILED" {
		t.Fatalf("expected CLI_BACKUP_SCHEDULE_FAILED, got %v", err)
	}
}

func TestRestore_ValidBackup_RunsOrderedStepsAndChecks(t *testing.T) {
	// given: a verified backup
	runner := &scriptedRunner{}
	cfg := testConfig(t, runner)
	service := NewService(cfg)
	created, err := service.Create(context.Background(), "pre-upgrade", true)
	if err != nil {
		t.Fatalf("create failed: %v", err)
	}
	runner.calls = nil

	// when: the backup is restored
	report, err := service.Restore(context.Background(), created.ID)

	// then: restore runs in PostgreSQL → Neo4j → MinIO order and passes post-checks
	if err != nil {
		t.Fatalf("expected no error, got %v", err)
	}
	if report.Status != "ok" {
		t.Fatalf("expected ok status, got %s", report.Status)
	}
	wantSteps := []string{"verify", "postgresql:vedo_versioning", "postgresql:vedo_org", "neo4j:neo4j", "minio:vedo"}
	if len(report.Steps) != len(wantSteps) {
		t.Fatalf("expected %d steps, got %+v", len(wantSteps), report.Steps)
	}
	for index, want := range wantSteps {
		if report.Steps[index].Name != want || report.Steps[index].Status != "ok" {
			t.Fatalf("step %d: expected %s ok, got %+v", index, want, report.Steps[index])
		}
	}
	if len(report.Checks) != 3 {
		t.Fatalf("expected 3 post-restore checks, got %+v", report.Checks)
	}
	for _, check := range report.Checks {
		if check.Status != "ok" {
			t.Fatalf("expected check %s ok, got %+v", check.Name, check)
		}
	}

	// then: external commands respect the restore order
	order := make([]string, 0, len(runner.calls))
	for _, call := range runner.calls {
		order = append(order, filepath.Base(call.Name))
	}
	wantOrder := []string{"pg_restore", "pg_restore", "neo4j-admin", "mc", "psql", "cypher-shell", "mc"}
	if strings.Join(order, ",") != strings.Join(wantOrder, ",") {
		t.Fatalf("expected command order %v, got %v", wantOrder, order)
	}
}

func TestRestore_TamperedBackup_StopsBeforeRestoreCommands(t *testing.T) {
	// given: a backup artifact is tampered with after creation
	runner := &scriptedRunner{}
	cfg := testConfig(t, runner)
	service := NewService(cfg)
	created, err := service.Create(context.Background(), "pre-upgrade", true)
	if err != nil {
		t.Fatalf("create failed: %v", err)
	}
	if err := os.WriteFile(filepath.Join(cfg.Dir, created.ID, "postgres-vedo_versioning.dump"), []byte("TAMPERED"), 0o640); err != nil {
		t.Fatalf("tamper failed: %v", err)
	}
	runner.calls = nil

	// when: the backup is restored
	report, err := service.Restore(context.Background(), created.ID)

	// then: restore stops at verification and no restore commands run
	code, ok := operr.CodeOf(err)
	if !ok || code != "CLI_RESTORE_PRECONDITION_FAILED" {
		t.Fatalf("expected CLI_RESTORE_PRECONDITION_FAILED, got %v", err)
	}
	if report.Status != "error" || len(runner.calls) != 0 {
		t.Fatalf("expected no restore commands, got calls=%v report=%+v", runner.calls, report)
	}
}

func TestRestore_PostCheckFails_ReturnsPostCheckError(t *testing.T) {
	// given: a valid backup and a failing post-restore check
	runner := &scriptedRunner{}
	cfg := testConfig(t, runner)
	cfg.PostChecks = []PostCheck{{
		Name: "gateway-health",
		Run: func(ctx context.Context) (string, error) {
			return "", errors.New("gateway unhealthy")
		},
	}}
	service := NewService(cfg)
	created, err := service.Create(context.Background(), "pre-upgrade", true)
	if err != nil {
		t.Fatalf("create failed: %v", err)
	}

	// when: the backup is restored
	report, err := service.Restore(context.Background(), created.ID)

	// then: the restore fails on the post-restore check
	code, ok := operr.CodeOf(err)
	if !ok || code != "CLI_RESTORE_POST_CHECK_FAILED" {
		t.Fatalf("expected CLI_RESTORE_POST_CHECK_FAILED, got %v", err)
	}
	if report.Status != "error" || len(report.Checks) != 1 || report.Checks[0].Status != "failed" {
		t.Fatalf("expected failed check, got %+v", report)
	}
}

func TestRestore_UnknownBackup_ReturnsNotFound(t *testing.T) {
	// given: a backup service
	service := NewService(testConfig(t, &scriptedRunner{}))

	// when: an unknown backup id is restored
	_, err := service.Restore(context.Background(), "backup-missing")

	// then: not found is returned
	code, ok := operr.CodeOf(err)
	if !ok || code != "CLI_BACKUP_NOT_FOUND" {
		t.Fatalf("expected CLI_BACKUP_NOT_FOUND, got %v", err)
	}
}

func TestBackupCreate_SecretsStayOutOfLogsAndManifest(t *testing.T) {
	// given: a database password configured through the environment
	t.Setenv("TEST_PG_PASSWORD", "super-secret-password")
	runner := &scriptedRunner{}
	cfg := testConfig(t, runner)
	service := NewService(cfg)

	var logs bytes.Buffer
	original := slog.Default()
	slog.SetDefault(slog.New(slog.NewTextHandler(&logs, &slog.HandlerOptions{Level: slog.LevelDebug})))
	t.Cleanup(func() { slog.SetDefault(original) })

	// when: a backup is created
	report, err := service.Create(context.Background(), "secret-check", true)

	// then: the password reaches the command env but never logs or manifest
	if err != nil {
		t.Fatalf("expected no error, got %v", err)
	}
	if strings.Contains(logs.String(), "super-secret-password") {
		t.Fatalf("backup logs leaked database password: %s", logs.String())
	}
	manifestData, err := os.ReadFile(report.ManifestPath)
	if err != nil {
		t.Fatalf("read manifest failed: %v", err)
	}
	if strings.Contains(string(manifestData), "super-secret-password") {
		t.Fatal("backup manifest leaked database password")
	}
	if len(runner.calls) == 0 || !strings.Contains(strings.Join(runner.calls[0].Env, ","), "PGPASSWORD=super-secret-password") {
		t.Fatalf("expected PGPASSWORD env passed to pg_dump, got %v", runner.calls)
	}
}
