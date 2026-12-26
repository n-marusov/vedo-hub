#!/usr/bin/env bash
# Shell contract tests for vedo-cli diagnostics, backup, verify, schedule, restore.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

FAKE_BIN="$TMP_DIR/bin"
BACKUP_DIR="$TMP_DIR/backups"
mkdir -p "$FAKE_BIN" "$BACKUP_DIR"

# Build a small native fake-tool binary so the test runs on both Unix and Windows.
cat > "$TMP_DIR/fake_tool.go" <<'EOF'
package main

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"
)

func argAfter(args []string, flag string) string {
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

func main() {
	base := strings.TrimSuffix(filepath.Base(os.Args[0]), ".exe")
	args := os.Args[1:]
	switch base {
	case "pg_dump":
		output := argAfter(args, "-f")
		if output == "" {
			fmt.Fprintln(os.Stderr, "pg_dump: missing -f")
			os.Exit(1)
		}
		_ = os.MkdirAll(filepath.Dir(output), 0o755)
		if err := os.WriteFile(output, []byte("PG-DUMP"), 0o644); err != nil {
			os.Exit(1)
		}
	case "pg_restore":
		// no-op success
	case "neo4j-admin":
		if len(args) >= 2 && args[0] == "database" && args[1] == "dump" {
			toPath := prefixValue(args, "--to-path=")
			if toPath == "" {
				fmt.Fprintln(os.Stderr, "neo4j-admin: missing --to-path")
				os.Exit(1)
			}
			_ = os.MkdirAll(toPath, 0o755)
			if err := os.WriteFile(filepath.Join(toPath, "neo4j.dump"), []byte("NEO4J-DUMP"), 0o644); err != nil {
				os.Exit(1)
			}
		}
	case "mc":
		if len(args) > 0 && args[0] == "mirror" {
			destination := args[len(args)-1]
			if !strings.HasPrefix(destination, "local/") {
				_ = os.MkdirAll(destination, 0o755)
				_ = os.WriteFile(filepath.Join(destination, "object.txt"), []byte("MINIO-OBJECT"), 0o644)
			}
		} else if len(args) > 0 && args[0] == "ls" {
			fmt.Println("object.txt")
		}
	case "psql", "cypher-shell":
		fmt.Println("1")
	default:
		fmt.Fprintln(os.Stderr, "unsupported fake tool:", base)
		os.Exit(1)
	}
}
EOF

EXT=""
case "$(uname -s)" in
  MINGW*|MSYS*|CYGWIN*|Windows_NT*) EXT=".exe" ;;
esac
(cd "$TMP_DIR" && go build -o "$TMP_DIR/fake-tool$EXT" fake_tool.go)
for tool in pg_dump pg_restore neo4j-admin mc psql cypher-shell; do
  cp "$TMP_DIR/fake-tool$EXT" "$FAKE_BIN/$tool$EXT"
done

if command -v cygpath >/dev/null 2>&1; then
  FAKE_PREFIX="$(cygpath -w "$FAKE_BIN")"
  SEP='\'
else
  FAKE_PREFIX="$FAKE_BIN"
  SEP='/'
fi

CLI_BIN="$TMP_DIR/vedo-cli$EXT"
(cd "$ROOT_DIR/apps/vedo-cli" && go build -o "$CLI_BIN" ./cmd/vedo-cli)

export PATH="$FAKE_BIN:$PATH"
export VEDO_BACKUP_DIR="$BACKUP_DIR"
export VEDO_HEALTH_URL="off"
export POSTGRES_PASSWORD="shell-secret-value"
export VEDO_PG_DUMP_BIN="$FAKE_PREFIX${SEP}pg_dump$EXT"
export VEDO_PG_RESTORE_BIN="$FAKE_PREFIX${SEP}pg_restore$EXT"
export VEDO_PSQL_BIN="$FAKE_PREFIX${SEP}psql$EXT"
export VEDO_NEO4J_ADMIN_BIN="$FAKE_PREFIX${SEP}neo4j-admin$EXT"
export VEDO_CYPHER_SHELL_BIN="$FAKE_PREFIX${SEP}cypher-shell$EXT"
export VEDO_MC_BIN="$FAKE_PREFIX${SEP}mc$EXT"

fail() {
  echo "FAIL: $1" >&2
  exit 1
}

# 1. diagnose trace without --id exits non-zero with structured error
if "$CLI_BIN" diagnose trace --format json > "$TMP_DIR/trace.out" 2>&1; then
  fail "diagnose trace without --id should exit non-zero"
fi
grep -q 'CLI_TRACE_ID_REQUIRED' "$TMP_DIR/trace.out" || fail "diagnose trace error code missing"
echo "PASS: diagnose trace missing id returns non-zero"

# 2. backup create --full --name returns a backup id and hides secrets
if ! "$CLI_BIN" backup create --full --name shell-test --format json > "$TMP_DIR/create.out" 2>&1; then
  cat "$TMP_DIR/create.out" >&2
  fail "backup create exited non-zero"
fi
grep -q '"status": "ok"' "$TMP_DIR/create.out" || fail "backup create did not return ok"
grep -q '"verification"' "$TMP_DIR/create.out" || fail "backup create missing verification"
if grep -q 'shell-secret-value' "$TMP_DIR/create.out"; then
  fail "backup create output leaked password"
fi
BACKUP_ID="$(grep -o '"id": "[^"]*"' "$TMP_DIR/create.out" | head -n 1 | cut -d'"' -f4)"
[ -n "$BACKUP_ID" ] || fail "backup id not found in output"
echo "PASS: backup create produced $BACKUP_ID"

# 3. backup verify returns valid for the fresh backup
"$CLI_BIN" backup verify --id "$BACKUP_ID" --format json > "$TMP_DIR/verify.out"
grep -q '"status": "valid"' "$TMP_DIR/verify.out" || fail "backup verify did not return valid"
echo "PASS: backup verify returned valid"

# 4. backup verify returns non-zero for an unknown id
if "$CLI_BIN" backup verify --id backup-missing --format json > "$TMP_DIR/verify-missing.out" 2>&1; then
  fail "backup verify of unknown id should exit non-zero"
fi
grep -q 'CLI_BACKUP_NOT_FOUND' "$TMP_DIR/verify-missing.out" || fail "backup verify missing error code"
echo "PASS: backup verify unknown id returns non-zero"

# 5. restore requires MFA and completes with a fresh challenge
if "$CLI_BIN" restore --id "$BACKUP_ID" --format json > "$TMP_DIR/restore-nomfa.out" 2>&1; then
  fail "restore without MFA should exit non-zero"
fi
grep -q 'CLI_MFA_REQUIRED' "$TMP_DIR/restore-nomfa.out" || fail "restore missing MFA error code"
"$CLI_BIN" restore --id "$BACKUP_ID" --mfa-challenge shell-mfa-1 --format json > "$TMP_DIR/restore.out"
grep -q '"status": "ok"' "$TMP_DIR/restore.out" || fail "restore did not complete"
grep -q '"name": "postgresql"' "$TMP_DIR/restore.out" || fail "restore missing postgresql check"
grep -q '"name": "neo4j"' "$TMP_DIR/restore.out" || fail "restore missing neo4j check"
grep -q '"name": "minio"' "$TMP_DIR/restore.out" || fail "restore missing minio check"
echo "PASS: restore completed ordered steps and post-checks"

# 6. backup schedule writes schedule.json
"$CLI_BIN" backup schedule --format json > "$TMP_DIR/schedule.out"
grep -q '"full_cron": "0 2 \* \* \*"' "$TMP_DIR/schedule.out" || fail "schedule cron missing"
[ -f "$BACKUP_DIR/schedule.json" ] || fail "schedule.json was not written"
echo "PASS: backup schedule wrote schedule.json"

# 7. wrapper scripts delegate to vedo-cli and preserve exit codes
export VEDO_CLI_BIN="$CLI_BIN"
bash "$ROOT_DIR/tools/scripts/backup.sh" wrapper-test --format json > "$TMP_DIR/wrapper-create.out"
grep -q '"status": "ok"' "$TMP_DIR/wrapper-create.out" || fail "backup.sh did not create a backup"
WRAPPER_ID="$(grep -o '"id": "[^"]*"' "$TMP_DIR/wrapper-create.out" | head -n 1 | cut -d'"' -f4)"
VEDO_MFA_CHALLENGE="wrapper-mfa" bash "$ROOT_DIR/tools/scripts/restore.sh" "$WRAPPER_ID" --format json > "$TMP_DIR/wrapper-restore.out"
grep -q '"status": "ok"' "$TMP_DIR/wrapper-restore.out" || fail "restore.sh did not restore"
if bash "$ROOT_DIR/tools/scripts/restore.sh" --format json > "$TMP_DIR/wrapper-noargs.out" 2>&1; then
  fail "restore.sh without backup id should exit non-zero"
fi
echo "PASS: backup.sh and restore.sh wrappers work"
