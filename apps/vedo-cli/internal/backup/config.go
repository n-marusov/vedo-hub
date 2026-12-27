package backup

import (
	"net/http"
	"os"
	"strconv"
	"strings"
	"time"

	"vedo-core/src/cli/internal/executil"
)

var defaultDatabases = []string{
	"vedo_versioning",
	"vedo_org",
	"vedo_comments",
	"vedo_social",
	"vedo_support",
	"vedo_queries",
}

// ConfigFromEnv builds backup configuration from environment variables.
func ConfigFromEnv() Config {
	databases := defaultDatabases
	if raw := strings.TrimSpace(os.Getenv("VEDO_BACKUP_PG_DATABASES")); raw != "" {
		parsed := make([]string, 0)
		for _, item := range strings.Split(raw, ",") {
			trimmed := strings.TrimSpace(item)
			if trimmed != "" {
				parsed = append(parsed, trimmed)
			}
		}
		if len(parsed) > 0 {
			databases = parsed
		}
	}

	healthURL := "http://localhost:8080/health"
	if value, ok := os.LookupEnv("VEDO_HEALTH_URL"); ok {
		trimmed := strings.TrimSpace(value)
		if trimmed == "" || strings.EqualFold(trimmed, "off") || strings.EqualFold(trimmed, "skip") {
			healthURL = ""
		} else {
			healthURL = trimmed
		}
	}

	retentionDays := defaultRetentionDays
	if raw := strings.TrimSpace(os.Getenv("VEDO_BACKUP_RETENTION_DAYS")); raw != "" {
		if parsed, err := strconv.Atoi(raw); err == nil && parsed > 0 {
			retentionDays = parsed
		}
	}

	return Config{
		Dir: envOr("VEDO_BACKUP_DIR", defaultBackupDir),
		PG: PGSettings{
			Host:        envOr("POSTGRES_HOST", "localhost"),
			Port:        envOr("POSTGRES_PORT", "5432"),
			User:        envOr("POSTGRES_USER", "postgres"),
			PasswordEnv: "POSTGRES_PASSWORD",
			Databases:   databases,
			Binaries: BinaryPaths{
				PGDump:      envOr("VEDO_PG_DUMP_BIN", "pg_dump"),
				PGRestore:   envOr("VEDO_PG_RESTORE_BIN", "pg_restore"),
				PSQL:        envOr("VEDO_PSQL_BIN", "psql"),
				Neo4jAdmin:  envOr("VEDO_NEO4J_ADMIN_BIN", "neo4j-admin"),
				CypherShell: envOr("VEDO_CYPHER_SHELL_BIN", "cypher-shell"),
				MC:          envOr("VEDO_MC_BIN", "mc"),
			},
		},
		Neo4j: Neo4jSettings{
			Database:    envOr("NEO4J_DATABASE", "neo4j"),
			User:        envOr("NEO4J_USER", "neo4j"),
			PasswordEnv: "NEO4J_PASSWORD",
			BoltURL:     envOr("NEO4J_BOLT_URL", "bolt://localhost:7687"),
		},
		MinIO: MinIOSettings{
			Alias:  envOr("VEDO_BACKUP_MINIO_ALIAS", "local"),
			Bucket: envOr("VEDO_BACKUP_MINIO_BUCKET", "vedo"),
		},
		GatewayHealthURL: healthURL,
		ScheduleCron:     envOr("VEDO_BACKUP_SCHEDULE", defaultScheduleCron),
		IncrementalCron:  defaultIncremental,
		RetentionDays:    retentionDays,
		Now:              time.Now,
		Runner:           executil.ExecRunner{},
		HTTPClient:       &http.Client{Timeout: 10 * time.Second},
	}
}

// NewServiceFromEnv creates a backup service from environment configuration.
func NewServiceFromEnv() *Service {
	return NewService(ConfigFromEnv())
}

func normalizeConfig(cfg Config) Config {
	if strings.TrimSpace(cfg.Dir) == "" {
		cfg.Dir = defaultBackupDir
	}
	if cfg.Runner == nil {
		cfg.Runner = executil.ExecRunner{}
	}
	if cfg.Now == nil {
		cfg.Now = time.Now
	}
	if cfg.HTTPClient == nil {
		cfg.HTTPClient = &http.Client{Timeout: 10 * time.Second}
	}
	if cfg.PG.Host == "" {
		cfg.PG.Host = "localhost"
	}
	if cfg.PG.Port == "" {
		cfg.PG.Port = "5432"
	}
	if cfg.PG.User == "" {
		cfg.PG.User = "postgres"
	}
	if cfg.PG.PasswordEnv == "" {
		cfg.PG.PasswordEnv = "POSTGRES_PASSWORD"
	}
	if len(cfg.PG.Databases) == 0 {
		cfg.PG.Databases = append([]string{}, defaultDatabases...)
	}
	if cfg.PG.Binaries.PGDump == "" {
		cfg.PG.Binaries.PGDump = "pg_dump"
	}
	if cfg.PG.Binaries.PGRestore == "" {
		cfg.PG.Binaries.PGRestore = "pg_restore"
	}
	if cfg.PG.Binaries.PSQL == "" {
		cfg.PG.Binaries.PSQL = "psql"
	}
	if cfg.PG.Binaries.Neo4jAdmin == "" {
		cfg.PG.Binaries.Neo4jAdmin = "neo4j-admin"
	}
	if cfg.PG.Binaries.CypherShell == "" {
		cfg.PG.Binaries.CypherShell = "cypher-shell"
	}
	if cfg.PG.Binaries.MC == "" {
		cfg.PG.Binaries.MC = "mc"
	}
	if cfg.Neo4j.Database == "" {
		cfg.Neo4j.Database = "neo4j"
	}
	if cfg.Neo4j.User == "" {
		cfg.Neo4j.User = "neo4j"
	}
	if cfg.Neo4j.PasswordEnv == "" {
		cfg.Neo4j.PasswordEnv = "NEO4J_PASSWORD"
	}
	if cfg.Neo4j.BoltURL == "" {
		cfg.Neo4j.BoltURL = "bolt://localhost:7687"
	}
	if cfg.MinIO.Alias == "" {
		cfg.MinIO.Alias = "local"
	}
	if cfg.MinIO.Bucket == "" {
		cfg.MinIO.Bucket = "vedo"
	}
	if cfg.ScheduleCron == "" {
		cfg.ScheduleCron = defaultScheduleCron
	}
	if cfg.IncrementalCron == "" {
		cfg.IncrementalCron = defaultIncremental
	}
	if cfg.RetentionDays <= 0 {
		cfg.RetentionDays = defaultRetentionDays
	}
	return cfg
}

func envOr(key, fallback string) string {
	value := strings.TrimSpace(os.Getenv(key))
	if value == "" {
		return fallback
	}
	return value
}

func (s *Service) now() time.Time {
	return s.cfg.Now().UTC()
}

func (s *Service) pgPasswordEnv() []string {
	password := os.Getenv(s.cfg.PG.PasswordEnv)
	if password == "" {
		return nil
	}
	return []string{"PGPASSWORD=" + password}
}

func (s *Service) neo4jEnv() []string {
	env := []string{"NEO4J_USERNAME=" + s.cfg.Neo4j.User}
	if password := os.Getenv(s.cfg.Neo4j.PasswordEnv); password != "" {
		env = append(env, "NEO4J_PASSWORD="+password)
	}
	return env
}
