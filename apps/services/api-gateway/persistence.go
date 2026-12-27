package main

import (
	"context"
	"database/sql"
	"embed"
	"fmt"
	"log/slog"
	"net/url"
	"os"
	"strings"
	"time"

	_ "github.com/lib/pq"
)

//go:embed migrations/*.sql
var gatewayMigrations embed.FS

const (
	envGatewayDatabaseURL = "GATEWAY_DATABASE_URL"
	envQueryDatabaseURL   = "QUERY_DATABASE_URL"
)

// databaseMigrations lists the idempotent SQL files applied to each database
// owned by api-gateway. Query library state lives in vedo_queries; all other
// gateway-owned dev stores live in vedo_gateway (KI-044).
var (
	gatewayDatabaseMigrations = []string{"003_gateway_stores.sql", "004_ontology_drafts.sql"}
	queryDatabaseMigrations   = []string{"001_query_library.sql", "002_query_export_archive.sql"}
)

// maskedDSNTarget returns the host and database from a PostgreSQL DSN without
// credentials so startup logs never leak passwords.
func maskedDSNTarget(dsn string) string {
	parsed, err := url.Parse(dsn)
	if err != nil || parsed.Host == "" {
		return "postgres"
	}
	dbName := strings.TrimPrefix(parsed.Path, "/")
	if dbName == "" {
		dbName = "<default>"
	}
	return parsed.Host + "/" + dbName
}

// deriveQueryDatabaseURL derives the vedo_queries DSN from the gateway DSN so
// a single GATEWAY_DATABASE_URL can enable both persistent stores in dev.
func deriveQueryDatabaseURL(gatewayDSN string) string {
	parsed, err := url.Parse(gatewayDSN)
	if err != nil || parsed.Host == "" {
		return ""
	}
	parsed.Path = "/vedo_queries"
	return parsed.String()
}

// resolveDatabaseURLs resolves the DSNs for the gateway-owned database and the
// query library database. Empty values keep the in-memory fallback active.
func resolveDatabaseURLs() (gatewayDSN, queryDSN string) {
	gatewayDSN = strings.TrimSpace(os.Getenv(envGatewayDatabaseURL))
	queryDSN = strings.TrimSpace(os.Getenv(envQueryDatabaseURL))
	if queryDSN == "" && gatewayDSN != "" {
		queryDSN = deriveQueryDatabaseURL(gatewayDSN)
	}
	return gatewayDSN, queryDSN
}

// openServiceDatabase connects to a PostgreSQL database, verifies the
// connection, and applies the idempotent migrations owned by api-gateway.
// Connection or migration failures are logged at ERROR and return nil so the
// handler wiring falls back to the in-memory stores instead of crashing boot.
func openServiceDatabase(envName, dsn string, migrationFiles []string) *sql.DB {
	dsn = strings.TrimSpace(dsn)
	target := maskedDSNTarget(dsn)
	if dsn == "" {
		slog.Info("gateway.db.disabled",
			"env", envName,
			"reason", "database url not set; using in-memory fallback",
		)
		return nil
	}

	slog.Info("gateway.db.connecting", "env", envName, "target", target)
	db, err := sql.Open("postgres", dsn)
	if err != nil {
		slog.Error("gateway.db.connect_failed", "env", envName, "target", target, "error", err)
		return nil
	}
	db.SetMaxOpenConns(10)
	db.SetMaxIdleConns(5)
	db.SetConnMaxLifetime(5 * time.Minute)

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	if err := db.PingContext(ctx); err != nil {
		slog.Error("gateway.db.connect_failed", "env", envName, "target", target, "error", err)
		_ = db.Close()
		return nil
	}
	slog.Info("gateway.db.connected", "env", envName, "target", target)

	if err := applyDatabaseMigrations(ctx, db, envName, migrationFiles); err != nil {
		slog.Error("gateway.db.migrate_failed", "env", envName, "target", target, "error", err)
		_ = db.Close()
		return nil
	}
	slog.Info("gateway.db.ready", "env", envName, "target", target, "migrations", len(migrationFiles))
	return db
}

// applyDatabaseMigrations executes the embedded, idempotent SQL migrations.
func applyDatabaseMigrations(ctx context.Context, db *sql.DB, envName string, files []string) error {
	for _, file := range files {
		statement, err := gatewayMigrations.ReadFile("migrations/" + file)
		if err != nil {
			return fmt.Errorf("read migration %s: %w", file, err)
		}
		if _, err := db.ExecContext(ctx, string(statement)); err != nil {
			return fmt.Errorf("apply migration %s: %w", file, err)
		}
		slog.Info("gateway.db.migration_applied", "env", envName, "migration", file)
	}
	return nil
}
