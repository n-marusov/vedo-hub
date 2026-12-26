package backup

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"

	"vedo-core/src/cli/internal/audit"
	"vedo-core/src/cli/internal/operr"
)

type backupStep func(ctx context.Context, dir string) ([]Artifact, error)

// Create performs a full backup of PostgreSQL, Neo4j, and MinIO and verifies it.
func (s *Service) Create(ctx context.Context, name string, full bool) (Report, error) {
	start := time.Now()
	slug, err := slugifyBackupName(name)
	if err != nil {
		return Report{Status: "error"}, err
	}

	now := s.now()
	backupID := fmt.Sprintf("backup-%s-%s", now.Format("20060102-150405"), slug)
	dir := filepath.Join(s.cfg.Dir, backupID)
	report := Report{
		ID:           backupID,
		Name:         name,
		Full:         full,
		Status:       "error",
		Directory:    dir,
		ManifestPath: manifestPathFor(dir),
		CreatedAt:    now.Format(time.RFC3339),
		Steps:        []StepResult{},
		Artifacts:    []Artifact{},
	}
	manifest := Manifest{
		ID:        backupID,
		Name:      name,
		Full:      full,
		Status:    "failed",
		Version:   manifestVersion,
		CreatedAt: report.CreatedAt,
		Artifacts: []Artifact{},
		Steps:     []StepResult{},
	}

	slog.Info("backup.create.enter", "backup_id", backupID, "name", name, "full", full, "directory", dir)
	defer func() {
		slog.Info("backup.create.exit", "backup_id", backupID, "status", report.Status, "duration_ms", time.Since(start).Milliseconds())
	}()

	if err := os.MkdirAll(dir, 0o750); err != nil {
		slog.Error("backup.create.mkdir_failed", "backup_id", backupID, "error", err.Error())
		return report, operr.Wrap("CLI_BACKUP_CREATE_FAILED", "failed to create backup directory", err)
	}

	fail := func(stepName string, stepErr error) (Report, error) {
		manifest.Status = "failed"
		_ = saveManifest(dir, manifest)
		report.Status = "error"
		report.Steps = manifest.Steps
		report.Artifacts = manifest.Artifacts
		report.DurationMS = time.Since(start).Milliseconds()
		slog.Error("backup.create.failed", "backup_id", backupID, "step", stepName, "duration_ms", report.DurationMS)
		return report, operr.Wrap("CLI_BACKUP_CREATE_FAILED", "backup create failed at "+stepName, stepErr)
	}

	for _, database := range s.cfg.PG.Databases {
		db := database
		stepName := "postgresql:" + db
		stepErr := s.executeBackupStep(ctx, backupID, dir, stepName, &manifest, func(ctx context.Context, dir string) ([]Artifact, error) {
			return s.dumpPostgreSQL(ctx, dir, db)
		})
		if stepErr != nil {
			return fail(stepName, stepErr)
		}
	}

	neo4jStep := "neo4j:" + s.cfg.Neo4j.Database
	if stepErr := s.executeBackupStep(ctx, backupID, dir, neo4jStep, &manifest, s.dumpNeo4j); stepErr != nil {
		return fail(neo4jStep, stepErr)
	}

	minioStep := "minio:" + s.cfg.MinIO.Bucket
	if stepErr := s.executeBackupStep(ctx, backupID, dir, minioStep, &manifest, s.snapshotMinIO); stepErr != nil {
		return fail(minioStep, stepErr)
	}

	manifest.Status = "ok"
	if err := saveManifest(dir, manifest); err != nil {
		return fail("manifest", err)
	}

	verifyReport, verifyErr := s.verifyManifest(dir, &manifest, true)
	report.Steps = manifest.Steps
	report.Artifacts = manifest.Artifacts
	report.Verification = &verifyReport
	if verifyErr != nil {
		report.Status = "error"
		report.DurationMS = time.Since(start).Milliseconds()
		return report, verifyErr
	}

	report.Status = "ok"
	report.DurationMS = time.Since(start).Milliseconds()
	slog.Info("backup.create.summary", "backup_id", backupID, "artifacts", len(manifest.Artifacts), "verified", verifyReport.Status, "duration_ms", report.DurationMS)
	return report, nil
}

func (s *Service) executeBackupStep(ctx context.Context, backupID, dir, name string, manifest *Manifest, fn backupStep) error {
	stepStart := time.Now()
	artifacts, err := fn(ctx, dir)
	step := StepResult{Name: name, Status: "ok", DurationMS: time.Since(stepStart).Milliseconds()}
	if err != nil {
		step.Status = "failed"
		step.Detail = sanitizeDetail(err.Error())
	}
	manifest.Steps = append(manifest.Steps, step)
	slog.Info("backup.step", "backup_id", backupID, "step", name, "status", step.Status, "duration_ms", step.DurationMS)
	if err != nil {
		return err
	}
	manifest.Artifacts = append(manifest.Artifacts, artifacts...)
	return nil
}

func (s *Service) dumpPostgreSQL(ctx context.Context, dir, database string) ([]Artifact, error) {
	outputFile := filepath.Join(dir, "postgres-"+database+".dump")
	args := []string{
		"-Fc",
		"-h", s.cfg.PG.Host,
		"-p", s.cfg.PG.Port,
		"-U", s.cfg.PG.User,
		"-d", database,
		"-f", outputFile,
	}
	stdout, stderr, err := s.cfg.Runner.Run(ctx, s.cfg.PG.Binaries.PGDump, args, s.pgPasswordEnv())
	if err != nil {
		return nil, fmt.Errorf("pg_dump failed for %s: %s", database, sanitizeDetail(firstNonEmpty(stderr, stdout, err.Error())))
	}
	if _, err := os.Stat(outputFile); err != nil {
		return nil, fmt.Errorf("pg_dump did not produce %s", filepath.Base(outputFile))
	}
	artifact, err := createArtifact(dir, outputFile, "postgresql:"+database, "postgresql", database)
	if err != nil {
		return nil, err
	}
	return []Artifact{artifact}, nil
}

func (s *Service) dumpNeo4j(ctx context.Context, dir string) ([]Artifact, error) {
	neo4jDir := filepath.Join(dir, "neo4j")
	if err := os.MkdirAll(neo4jDir, 0o750); err != nil {
		return nil, err
	}
	args := []string{"database", "dump", s.cfg.Neo4j.Database, "--to-path=" + neo4jDir}
	stdout, stderr, err := s.cfg.Runner.Run(ctx, s.cfg.PG.Binaries.Neo4jAdmin, args, nil)
	if err != nil {
		return nil, fmt.Errorf("neo4j-admin dump failed: %s", sanitizeDetail(firstNonEmpty(stderr, stdout, err.Error())))
	}
	entries, err := os.ReadDir(neo4jDir)
	if err != nil {
		return nil, err
	}
	names := make([]string, 0, len(entries))
	for _, entry := range entries {
		if entry.IsDir() {
			continue
		}
		names = append(names, entry.Name())
	}
	sort.Strings(names)
	if len(names) == 0 {
		return nil, fmt.Errorf("neo4j-admin dump produced no files in %s", neo4jDir)
	}
	artifacts := make([]Artifact, 0, len(names))
	for _, fileName := range names {
		artifact, err := createArtifact(dir, filepath.Join(neo4jDir, fileName), "neo4j:"+fileName, "neo4j", s.cfg.Neo4j.Database)
		if err != nil {
			return nil, err
		}
		artifacts = append(artifacts, artifact)
	}
	return artifacts, nil
}

func (s *Service) snapshotMinIO(ctx context.Context, dir string) ([]Artifact, error) {
	bucketDir := filepath.Join(dir, "minio", s.cfg.MinIO.Bucket)
	if err := os.MkdirAll(bucketDir, 0o750); err != nil {
		return nil, err
	}
	source := s.cfg.MinIO.Alias + "/" + s.cfg.MinIO.Bucket
	args := []string{"mirror", "--overwrite", source, bucketDir}
	stdout, stderr, err := s.cfg.Runner.Run(ctx, s.cfg.PG.Binaries.MC, args, nil)
	if err != nil {
		return nil, fmt.Errorf("mc mirror failed for %s: %s", source, sanitizeDetail(firstNonEmpty(stderr, stdout, err.Error())))
	}
	artifact, err := createArtifact(dir, bucketDir, "minio:"+s.cfg.MinIO.Bucket, "minio", "")
	if err != nil {
		return nil, err
	}
	return []Artifact{artifact}, nil
}

// Verify checks backup artifacts against the stored manifest.
func (s *Service) Verify(ctx context.Context, backupID string) (VerifyReport, error) {
	start := time.Now()
	backupID = strings.TrimSpace(backupID)
	if backupID == "" {
		return VerifyReport{ID: backupID, Status: "invalid", Failed: []string{}, Artifacts: []ArtifactCheck{}}, operr.New("CLI_BACKUP_ID_REQUIRED", "backup id is required (--id <backup_id>)")
	}
	if !safeBackupID(backupID) {
		return VerifyReport{ID: backupID, Status: "invalid", Failed: []string{}, Artifacts: []ArtifactCheck{}}, operr.New("CLI_BACKUP_NOT_FOUND", "backup not found")
	}
	dir := filepath.Join(s.cfg.Dir, backupID)
	manifest, err := loadManifest(dir)
	if err != nil {
		return VerifyReport{ID: backupID, Status: "invalid", Failed: []string{}, Artifacts: []ArtifactCheck{}}, err
	}
	report, verifyErr := s.verifyManifest(dir, &manifest, true)
	report.DurationMS = time.Since(start).Milliseconds()
	slog.Info("backup.verify.exit", "backup_id", backupID, "status", report.Status, "checked", report.Checked, "failed", len(report.Failed), "duration_ms", report.DurationMS)
	return report, verifyErr
}

func (s *Service) verifyManifest(dir string, manifest *Manifest, persist bool) (VerifyReport, error) {
	report := VerifyReport{
		ID:        manifest.ID,
		Status:    "invalid",
		Failed:    []string{},
		Artifacts: []ArtifactCheck{},
	}
	if manifest.Status == "failed" {
		report.Failed = append(report.Failed, "manifest:status=failed")
	}
	if len(manifest.Artifacts) == 0 {
		report.Failed = append(report.Failed, "manifest:no-artifacts")
	}
	for _, artifact := range manifest.Artifacts {
		report.Checked++
		check := ArtifactCheck{Name: artifact.Name, Path: artifact.Path, Status: "ok"}
		fullPath, err := resolveInside(dir, artifact.Path)
		if err != nil {
			check.Status = "failed"
			check.Error = err.Error()
		} else {
			digest, size, hashErr := hashPath(fullPath)
			switch {
			case hashErr != nil:
				check.Status = "failed"
				check.Error = "missing or unreadable artifact"
			case digest != artifact.SHA256 || size != artifact.Size:
				check.Status = "failed"
				check.Error = "checksum mismatch"
			}
		}
		report.Artifacts = append(report.Artifacts, check)
		if check.Status != "ok" {
			report.Failed = append(report.Failed, artifact.Name+": "+check.Error)
		}
	}

	verifiedAt := s.now().Format(time.RFC3339)
	report.VerifiedAt = verifiedAt
	if len(report.Failed) == 0 {
		report.Status = "valid"
		manifest.Status = "valid"
	} else {
		report.Status = "invalid"
		manifest.Status = "invalid"
	}
	manifest.VerifiedAt = verifiedAt

	slog.Info("backup.verify.summary", "backup_id", manifest.ID, "status", report.Status, "checked", report.Checked, "failed", len(report.Failed))
	if persist {
		if err := saveManifest(dir, *manifest); err != nil {
			return report, operr.Wrap("CLI_BACKUP_VERIFY_FAILED", "failed to persist verification result", err)
		}
	}
	if report.Status != "valid" {
		return report, operr.New("CLI_BACKUP_VERIFY_FAILED", "backup verification failed: "+strings.Join(report.Failed, "; "))
	}
	return report, nil
}

// Schedule writes the backup schedule manifest and returns the effective plan.
func (s *Service) Schedule(ctx context.Context, cronOverride string) (SchedulePlan, error) {
	start := time.Now()
	cron := strings.TrimSpace(cronOverride)
	if cron == "" {
		cron = s.cfg.ScheduleCron
	}
	if len(strings.Fields(cron)) != 5 {
		return SchedulePlan{}, operr.New("CLI_BACKUP_SCHEDULE_FAILED", "full backup cron expression must have 5 fields")
	}
	if len(strings.Fields(s.cfg.IncrementalCron)) != 5 {
		return SchedulePlan{}, operr.New("CLI_BACKUP_SCHEDULE_FAILED", "incremental backup cron expression must have 5 fields")
	}
	now := s.now()
	plan := SchedulePlan{
		FullCron:        cron,
		IncrementalCron: s.cfg.IncrementalCron,
		RetentionDays:   s.cfg.RetentionDays,
		Timezone:        "UTC",
		Directory:       s.cfg.Dir,
		Path:            filepath.Join(s.cfg.Dir, "schedule.json"),
		GeneratedAt:     now.Format(time.RFC3339),
		Command:         fmt.Sprintf("vedo-cli backup create --full --name scheduled-%s", now.Format("20060102")),
	}
	if err := os.MkdirAll(s.cfg.Dir, 0o750); err != nil {
		return SchedulePlan{}, operr.Wrap("CLI_BACKUP_SCHEDULE_FAILED", "failed to create backup directory", err)
	}
	data, err := json.MarshalIndent(plan, "", "  ")
	if err != nil {
		return SchedulePlan{}, operr.Wrap("CLI_BACKUP_SCHEDULE_FAILED", "failed to serialize schedule", err)
	}
	data = append(data, '\n')
	if err := os.WriteFile(plan.Path, data, 0o640); err != nil {
		return SchedulePlan{}, operr.Wrap("CLI_BACKUP_SCHEDULE_FAILED", "failed to write schedule manifest", err)
	}
	slog.Info("backup.schedule.written", "path", plan.Path, "full_cron", plan.FullCron, "incremental_cron", plan.IncrementalCron, "retention_days", plan.RetentionDays, "duration_ms", time.Since(start).Milliseconds())
	return plan, nil
}

// Restore verifies the backup and restores PostgreSQL, Neo4j, and MinIO in order.
func (s *Service) Restore(ctx context.Context, backupID string) (RestoreReport, error) {
	start := time.Now()
	backupID = strings.TrimSpace(backupID)
	report := RestoreReport{
		ID:        backupID,
		Status:    "error",
		StartedAt: s.now().Format(time.RFC3339),
		Steps:     []StepResult{},
		Checks:    []CheckResult{},
	}
	finish := func(err error) (RestoreReport, error) {
		report.CompletedAt = s.now().Format(time.RFC3339)
		report.DurationMS = time.Since(start).Milliseconds()
		slog.Info("restore.exit", "backup_id", backupID, "status", report.Status, "steps", len(report.Steps), "checks", len(report.Checks), "duration_ms", report.DurationMS)
		return report, err
	}

	slog.Info("restore.enter", "backup_id", backupID)
	if backupID == "" {
		return finish(operr.New("CLI_BACKUP_ID_REQUIRED", "backup id is required (--id <backup_id>)"))
	}
	if !safeBackupID(backupID) {
		return finish(operr.New("CLI_BACKUP_NOT_FOUND", "backup not found"))
	}
	dir := filepath.Join(s.cfg.Dir, backupID)
	manifest, err := loadManifest(dir)
	if err != nil {
		return finish(err)
	}

	verifyReport, verifyErr := s.verifyManifest(dir, &manifest, true)
	if verifyErr != nil {
		report.Steps = append(report.Steps, StepResult{Name: "verify", Status: "failed", Detail: sanitizeDetail(verifyErr.Error()), DurationMS: verifyReport.DurationMS})
		slog.Error("restore.precondition_failed", "backup_id", backupID, "error_code", "CLI_RESTORE_PRECONDITION_FAILED")
		return finish(operr.Wrap("CLI_RESTORE_PRECONDITION_FAILED", "backup verification failed before restore", verifyErr))
	}
	report.Steps = append(report.Steps, StepResult{Name: "verify", Status: "ok", DurationMS: verifyReport.DurationMS})

	runStep := func(name string, fn func() error) error {
		stepStart := time.Now()
		stepErr := fn()
		step := StepResult{Name: name, Status: "ok", DurationMS: time.Since(stepStart).Milliseconds()}
		if stepErr != nil {
			step.Status = "failed"
			step.Detail = sanitizeDetail(stepErr.Error())
		}
		report.Steps = append(report.Steps, step)
		slog.Info("restore.step", "backup_id", backupID, "step", name, "status", step.Status, "duration_ms", step.DurationMS)
		return stepErr
	}

	postgresArtifacts := filterArtifacts(manifest.Artifacts, "postgresql")
	for _, artifact := range postgresArtifacts {
		current := artifact
		stepName := "postgresql:" + current.Database
		if err := runStep(stepName, func() error { return s.restorePostgreSQL(ctx, dir, current) }); err != nil {
			return finish(operr.Wrap("CLI_RESTORE_FAILED", "postgresql restore failed for "+current.Database, err))
		}
	}

	neo4jArtifacts := filterArtifacts(manifest.Artifacts, "neo4j")
	if len(neo4jArtifacts) > 0 {
		database := neo4jArtifacts[0].Database
		stepName := "neo4j:" + database
		if err := runStep(stepName, func() error { return s.restoreNeo4j(ctx, dir, database, neo4jArtifacts) }); err != nil {
			return finish(operr.Wrap("CLI_RESTORE_FAILED", "neo4j restore failed for "+database, err))
		}
	}

	minioArtifacts := filterArtifacts(manifest.Artifacts, "minio")
	if len(minioArtifacts) > 0 {
		stepName := "minio:" + s.cfg.MinIO.Bucket
		if err := runStep(stepName, func() error { return s.restoreMinIO(ctx, dir, minioArtifacts[0]) }); err != nil {
			return finish(operr.Wrap("CLI_RESTORE_FAILED", "minio restore failed for "+s.cfg.MinIO.Bucket, err))
		}
	}

	checks := s.cfg.PostChecks
	if checks == nil {
		checks = s.defaultPostChecks()
	}
	for _, check := range checks {
		current := check
		checkStart := time.Now()
		detail, checkErr := current.Run(ctx)
		result := CheckResult{Name: current.Name, Status: "ok", Detail: sanitizeDetail(detail), DurationMS: time.Since(checkStart).Milliseconds()}
		if checkErr != nil {
			result.Status = "failed"
			result.Detail = sanitizeDetail(firstNonEmpty(checkErr.Error(), detail))
		}
		report.Checks = append(report.Checks, result)
		slog.Info("restore.check", "backup_id", backupID, "check", current.Name, "status", result.Status, "duration_ms", result.DurationMS)
		if checkErr != nil {
			return finish(operr.Wrap("CLI_RESTORE_POST_CHECK_FAILED", "post-restore check failed: "+current.Name, checkErr))
		}
	}

	report.Status = "ok"
	slog.Info("restore.summary", "backup_id", backupID, "status", report.Status, "steps", len(report.Steps), "checks", len(report.Checks))
	return finish(nil)
}

func (s *Service) restorePostgreSQL(ctx context.Context, dir string, artifact Artifact) error {
	filePath, err := resolveInside(dir, artifact.Path)
	if err != nil {
		return err
	}
	database := artifact.Database
	if database == "" {
		database = s.cfg.PG.Databases[0]
	}
	args := []string{
		"--clean",
		"--if-exists",
		"--no-owner",
		"-h", s.cfg.PG.Host,
		"-p", s.cfg.PG.Port,
		"-U", s.cfg.PG.User,
		"-d", database,
		filePath,
	}
	stdout, stderr, err := s.cfg.Runner.Run(ctx, s.cfg.PG.Binaries.PGRestore, args, s.pgPasswordEnv())
	if err != nil {
		return fmt.Errorf("pg_restore failed: %s", sanitizeDetail(firstNonEmpty(stderr, stdout, err.Error())))
	}
	return nil
}

func (s *Service) restoreNeo4j(ctx context.Context, dir, database string, artifacts []Artifact) error {
	if len(artifacts) == 0 {
		return fmt.Errorf("no neo4j artifacts in backup")
	}
	dumpFile, err := resolveInside(dir, artifacts[0].Path)
	if err != nil {
		return err
	}
	fromPath := filepath.Dir(dumpFile)
	args := []string{"database", "load", database, "--from-path=" + fromPath, "--overwrite-destination=true"}
	stdout, stderr, err := s.cfg.Runner.Run(ctx, s.cfg.PG.Binaries.Neo4jAdmin, args, nil)
	if err != nil {
		return fmt.Errorf("neo4j-admin load failed: %s", sanitizeDetail(firstNonEmpty(stderr, stdout, err.Error())))
	}
	return nil
}

func (s *Service) restoreMinIO(ctx context.Context, dir string, artifact Artifact) error {
	sourceDir, err := resolveInside(dir, artifact.Path)
	if err != nil {
		return err
	}
	destination := s.cfg.MinIO.Alias + "/" + s.cfg.MinIO.Bucket
	args := []string{"mirror", "--overwrite", sourceDir, destination}
	stdout, stderr, err := s.cfg.Runner.Run(ctx, s.cfg.PG.Binaries.MC, args, nil)
	if err != nil {
		return fmt.Errorf("mc mirror failed: %s", sanitizeDetail(firstNonEmpty(stderr, stdout, err.Error())))
	}
	return nil
}

func filterArtifacts(artifacts []Artifact, component string) []Artifact {
	filtered := make([]Artifact, 0)
	for _, artifact := range artifacts {
		if artifact.Component == component {
			filtered = append(filtered, artifact)
		}
	}
	return filtered
}

func sanitizeDetail(value string) string {
	trimmed := strings.TrimSpace(value)
	if trimmed == "" {
		return ""
	}
	if idx := strings.IndexByte(trimmed, '\n'); idx >= 0 {
		trimmed = strings.TrimSpace(trimmed[:idx])
	}
	trimmed = audit.RedactInput(trimmed)
	if len(trimmed) > 240 {
		trimmed = trimmed[:240]
	}
	return trimmed
}

func firstNonEmpty(values ...string) string {
	for _, value := range values {
		trimmed := strings.TrimSpace(value)
		if trimmed != "" {
			return trimmed
		}
	}
	return ""
}
