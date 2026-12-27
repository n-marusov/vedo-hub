package main

import (
	"strings"
	"testing"
)

// TestWhenSQLContainsCommentsAndTrailingSemicolon_Split_SkipsEmptyStatements
// verifies migration scripts are split into executable statements without
// blank fragments or comment text.
func TestWhenSQLContainsCommentsAndTrailingSemicolon_Split_SkipsEmptyStatements(t *testing.T) {
	// given: a script with line comments, multiple statements, and a trailing semicolon
	script := "-- migration header\nCREATE TABLE a (id TEXT);\n-- inline note\nCREATE INDEX idx ON a(id);\n"

	// when: the script is split
	statements := splitSQLStatements(script)

	// then: only the two executable statements remain
	if len(statements) != 2 {
		t.Fatalf("statement count = %d, want 2: %v", len(statements), statements)
	}
	for i, statement := range statements {
		if strings.Contains(statement, "--") || strings.TrimSpace(statement) == "" || strings.HasSuffix(statement, ";") {
			t.Errorf("statement %d = %q", i, statement)
		}
	}
}

// TestWhenDSNContainsPassword_DatabaseTarget_OmitsSecrets verifies startup logs
// receive host/port/database without credentials.
func TestWhenDSNContainsPassword_DatabaseTarget_OmitsSecrets(t *testing.T) {
	// given: a PostgreSQL URL containing a password
	dsn := "postgres://vedo:super-secret@postgres:5432/vedo_social?sslmode=disable"

	// when: the log target is derived
	host, port, database := databaseTarget(dsn)

	// then: host, port, and database are returned without the password
	if host != "postgres" || port != "5432" || database != "vedo_social" {
		t.Fatalf("target = %s/%s/%s", host, port, database)
	}
	if strings.Contains(host+port+database, "super-secret") {
		t.Errorf("target leaked credentials: %s %s %s", host, port, database)
	}
}
