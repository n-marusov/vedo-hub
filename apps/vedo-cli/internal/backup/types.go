// Package backup implements vedo-cli full backup, verification, schedule, and
// ordered restore for PostgreSQL, Neo4j, and MinIO.
package backup

import (
	"context"
	"net/http"
	"time"

	"vedo-core/src/cli/internal/executil"
)

const (
	defaultBackupDir     = "backups"
	defaultScheduleCron  = "0 2 * * *"
	defaultIncremental   = "0 * * * *"
	defaultRetentionDays = 90
	manifestVersion      = "vedo-backup/v1"
)

// PGSettings configures PostgreSQL dump/restore connectivity.
type PGSettings struct {
	Host        string
	Port        string
	User        string
	PasswordEnv string
	Databases   []string
	Binaries    BinaryPaths
}

// BinaryPaths allows overriding external tools (useful in air-gapped or container setups).
type BinaryPaths struct {
	PGDump      string
	PGRestore   string
	PSQL        string
	Neo4jAdmin  string
	CypherShell string
	MC          string
}

// Neo4jSettings configures Neo4j dump/restore and health checks.
type Neo4jSettings struct {
	Database    string
	User        string
	PasswordEnv string
	BoltURL     string
}

// MinIOSettings configures the MinIO bucket snapshot.
type MinIOSettings struct {
	Alias  string
	Bucket string
}

// PostCheck is one post-restore verification.
type PostCheck struct {
	Name string
	Run  func(ctx context.Context) (string, error)
}

// Config controls backup/restore behavior.
type Config struct {
	Dir              string
	Runner           executil.Runner
	HTTPClient       *http.Client
	Now              func() time.Time
	PG               PGSettings
	Neo4j            Neo4jSettings
	MinIO            MinIOSettings
	GatewayHealthURL string
	PostChecks       []PostCheck
	ScheduleCron     string
	IncrementalCron  string
	RetentionDays    int
}

// Artifact describes one stored backup component.
type Artifact struct {
	Name      string `json:"name"`
	Component string `json:"component"` // postgresql, neo4j, minio
	Database  string `json:"database,omitempty"`
	Path      string `json:"path"`
	Kind      string `json:"kind"` // file, directory
	SHA256    string `json:"sha256"`
	Size      int64  `json:"size"`
}

// StepResult records one backup or restore step.
type StepResult struct {
	Name       string `json:"name"`
	Status     string `json:"status"` // ok, failed
	Detail     string `json:"detail,omitempty"`
	DurationMS int64  `json:"duration_ms"`
}

// Manifest is persisted as <backup_dir>/<id>/manifest.json.
type Manifest struct {
	ID         string       `json:"id"`
	Name       string       `json:"name"`
	Full       bool         `json:"full"`
	Status     string       `json:"status"` // ok, failed, valid, invalid
	Version    string       `json:"version"`
	CreatedAt  string       `json:"created_at"`
	VerifiedAt string       `json:"verified_at,omitempty"`
	Artifacts  []Artifact   `json:"artifacts"`
	Steps      []StepResult `json:"steps"`
}

// Report is the structured result of backup create.
type Report struct {
	ID           string        `json:"id"`
	Name         string        `json:"name"`
	Full         bool          `json:"full"`
	Status       string        `json:"status"`
	Directory    string        `json:"directory"`
	ManifestPath string        `json:"manifest_path"`
	CreatedAt    string        `json:"created_at"`
	Steps        []StepResult  `json:"steps"`
	Artifacts    []Artifact    `json:"artifacts"`
	Verification *VerifyReport `json:"verification,omitempty"`
	DurationMS   int64         `json:"duration_ms"`
}

// ArtifactCheck is one artifact result in a verification report.
type ArtifactCheck struct {
	Name   string `json:"name"`
	Path   string `json:"path"`
	Status string `json:"status"` // ok, failed
	Error  string `json:"error,omitempty"`
}

// VerifyReport is the structured result of backup verify.
type VerifyReport struct {
	ID         string          `json:"id"`
	Status     string          `json:"status"` // valid, invalid
	Checked    int             `json:"checked"`
	Failed     []string        `json:"failed"`
	Artifacts  []ArtifactCheck `json:"artifacts"`
	VerifiedAt string          `json:"verified_at"`
	DurationMS int64           `json:"duration_ms"`
}

// SchedulePlan is the structured result of backup schedule.
type SchedulePlan struct {
	FullCron        string `json:"full_cron"`
	IncrementalCron string `json:"incremental_cron"`
	RetentionDays   int    `json:"retention_days"`
	Timezone        string `json:"timezone"`
	Directory       string `json:"directory"`
	Path            string `json:"path"`
	GeneratedAt     string `json:"generated_at"`
	Command         string `json:"command"`
}

// CheckResult records one post-restore check.
type CheckResult struct {
	Name       string `json:"name"`
	Status     string `json:"status"` // ok, failed
	Detail     string `json:"detail,omitempty"`
	DurationMS int64  `json:"duration_ms"`
}

// RestoreReport is the structured result of restore.
type RestoreReport struct {
	ID          string        `json:"id"`
	Status      string        `json:"status"` // ok, error
	StartedAt   string        `json:"started_at"`
	CompletedAt string        `json:"completed_at,omitempty"`
	Steps       []StepResult  `json:"steps"`
	Checks      []CheckResult `json:"checks"`
	DurationMS  int64         `json:"duration_ms"`
}

// Service performs backup and restore operations.
type Service struct {
	cfg Config
}

// NewService creates a backup service with normalized defaults.
func NewService(cfg Config) *Service {
	return &Service{cfg: normalizeConfig(cfg)}
}
