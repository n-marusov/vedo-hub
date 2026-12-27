package main

import (
	"context"
	"database/sql"
	"embed"
	"fmt"
	"io/fs"
	"log/slog"
	"path"
	"sort"
	"strings"
)

//go:embed migrations/*.sql
var migrationFiles embed.FS

const migrationsDir = "migrations"

const createSchemaMigrationsSQL = `
CREATE TABLE IF NOT EXISTS schema_migrations (
    version    TEXT PRIMARY KEY,
    applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
)`

// runMigrations applies embedded SQL migrations in lexical order and records
// each applied version in schema_migrations. Migrations are idempotent, so a
// restart never duplicates schema objects or seed rows.
func runMigrations(ctx context.Context, db *sql.DB) ([]string, error) {
	if _, err := db.ExecContext(ctx, createSchemaMigrationsSQL); err != nil {
		slog.Error("social.store.migration_error",
			"operation", "create_schema_migrations",
			"entity_id", "schema_migrations",
			"error", err,
		)
		return nil, fmt.Errorf("create schema_migrations: %w", err)
	}

	entries, err := fs.ReadDir(migrationFiles, migrationsDir)
	if err != nil {
		slog.Error("social.store.migration_error", "operation", "list_migrations", "entity_id", migrationsDir, "error", err)
		return nil, fmt.Errorf("list migrations: %w", err)
	}

	names := make([]string, 0, len(entries))
	for _, entry := range entries {
		if !entry.IsDir() && strings.HasSuffix(entry.Name(), ".sql") {
			names = append(names, entry.Name())
		}
	}
	sort.Strings(names)

	applied := make([]string, 0, len(names))
	for _, name := range names {
		done, err := migrationApplied(ctx, db, name)
		if err != nil {
			slog.Error("social.store.migration_error", "operation", "check_migration", "entity_id", name, "error", err)
			return applied, err
		}
		if done {
			slog.Debug("social.store.migration_skipped", "version", name)
			continue
		}
		if err := applyMigration(ctx, db, name); err != nil {
			return applied, err
		}
		applied = append(applied, name)
		slog.Info("social.store.migration_applied", "version", name)
	}

	slog.Info("social.store.migrations",
		"applied_count", len(applied),
		"applied_versions", applied,
		"total_versions", len(names),
	)
	return applied, nil
}

func migrationApplied(ctx context.Context, db *sql.DB, name string) (bool, error) {
	var done bool
	if err := db.QueryRowContext(ctx,
		`SELECT EXISTS(SELECT 1 FROM schema_migrations WHERE version = $1)`, name,
	).Scan(&done); err != nil {
		return false, fmt.Errorf("check migration %s: %w", name, err)
	}
	return done, nil
}

func applyMigration(ctx context.Context, db *sql.DB, name string) error {
	script, err := fs.ReadFile(migrationFiles, path.Join(migrationsDir, name))
	if err != nil {
		slog.Error("social.store.migration_error", "operation", "read_migration", "entity_id", name, "error", err)
		return fmt.Errorf("read migration %s: %w", name, err)
	}

	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		slog.Error("social.store.migration_error", "operation", "begin_migration", "entity_id", name, "error", err)
		return fmt.Errorf("begin migration %s: %w", name, err)
	}
	defer func() { _ = tx.Rollback() }()

	for i, statement := range splitSQLStatements(string(script)) {
		if _, err := tx.ExecContext(ctx, statement); err != nil {
			slog.Error("social.store.migration_error",
				"operation", "migrate",
				"entity_id", name,
				"statement", i+1,
				"error", err,
			)
			return fmt.Errorf("migration %s statement %d: %w", name, i+1, err)
		}
	}
	if _, err := tx.ExecContext(ctx, `INSERT INTO schema_migrations (version) VALUES ($1)`, name); err != nil {
		slog.Error("social.store.migration_error", "operation", "record_migration", "entity_id", name, "error", err)
		return fmt.Errorf("record migration %s: %w", name, err)
	}
	if err := tx.Commit(); err != nil {
		slog.Error("social.store.migration_error", "operation", "commit_migration", "entity_id", name, "error", err)
		return fmt.Errorf("commit migration %s: %w", name, err)
	}
	return nil
}

// splitSQLStatements strips -- line comments and returns non-empty statements.
func splitSQLStatements(script string) []string {
	var cleaned strings.Builder
	for _, line := range strings.Split(script, "\n") {
		if idx := strings.Index(line, "--"); idx >= 0 {
			line = line[:idx]
		}
		cleaned.WriteString(line)
		cleaned.WriteByte('\n')
	}

	parts := strings.Split(cleaned.String(), ";")
	statements := make([]string, 0, len(parts))
	for _, part := range parts {
		statement := strings.TrimSpace(part)
		if statement != "" {
			statements = append(statements, statement)
		}
	}
	return statements
}
