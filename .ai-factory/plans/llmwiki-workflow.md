# llmwiki Workflow: Event Bindings, Deterministic Capture, and Portable Publish Gate

**Branch:** `feature/sdd-spec-migration` (no branch switch — concurrent work in the working tree)
**Created:** 2026-12-13
**Plan file:** `.ai-factory/plans/llmwiki-workflow.md`

## Settings

- **Testing:** yes — `node --test` for hook/store/triage/sanitize logic
- **Logging:** verbose — every hook and script step emits a structured line (no secrets)
- **Docs:** yes — mandatory documentation checkpoint at completion (Antora page)
- **Traceability:** internal AI Factory artifacts are excluded by `.ai-factory/RULES.md` §4; the exclusion is recorded in Task 10, not by adding product entries

## Roadmap Linkage

- **Milestone:** "none"
- **Rationale:** Skipped by user — this is harness tooling, not a product milestone.

## Research Context

The active summary in `.ai-factory/RESEARCH.md` covers publishing model, write-path invariant, and GitLab-aligned REST API. It has no constraints for this plan; no decisions are carried over. Event-binding rationale comes from the 2026-12-13 exploration session (capture vs. publish separation, alienability gate, `shared` as the portable pool).

## Problem Statement

`llmwiki-s3` guidance lives in model prose (`injections/full.md`, `llmwiki-experience`): recall "before an unfamiliar subsystem" and publish "after a confirmed fix". Both are self-assessed, so recall is skipped under load and publish either never fires or degenerates into task summaries. The project also publishes lessons into `topics/vedo-core`, so nothing is shareable with pet projects by construction.

This plan binds llmwiki to *observable* agent events: a deterministic capture layer records evidence, a bounded triage step decides publication against an alienability gate, and lessons go to the portable `shared` pool.

## Non-Goals

- No changes to the `llmwiki-s3` checkout (`D:/Работа/АТОЛ/.../llmwiki-s3`): injections and skill protocol stay upstream-owned. If event bindings prove useful, a follow-up plan can upstream them.
- No recall implementation for non-omp harnesses (Codex/ai-factory): `.omp/hooks` is omp-only; other harnesses keep the prose injections.
- No automatic publication. Hooks never write lessons, only candidates.
- No project requirements or ADRs in the wiki.

## Tasks

### Phase 1 — Topic policy and hub link

#### Task 1: Publish lessons to the portable `shared` pool

**Files:** `.ai-factory/llmwiki.json`; `D:/Projects/llm-wiki/README.md` (outside the repo)

- Set `topic` and `topics` to `shared`; keep `mount`/`source` as `../llm-wiki`, `remote: null`, `agentId: "omp-vedo"`.
- Update the hub README: lessons pool is `topics/shared`; `vedo-core` is not a lesson target; project knowledge stays in SDD.
- Operational step (not committed): `node "$LLMWIKI_PKG/bin/cli.mjs" status` and relink `.wiki` via Task 2.

**Logging:** CLI emits its own `INFO`/`WARN`; verbose reason for the topic change in the plan and hub README.

**Acceptance:** `llmwiki status` reports `mounted: true`, `compare.mode: source`, `inSync: true`; `llm-wiki lint` on the relinked `.wiki` passes with 0 issues.

#### Task 2: Add `tools/scripts/llmwiki-link.sh` junction helper

**Files:** `tools/scripts/llmwiki-link.sh`

- Read `mount` and `topic` from `.ai-factory/llmwiki.json` (resolve with `node -e`, not `jq` — Windows Git Bash).
- Validate `"$MOUNT/topics/$TOPIC/_index.md"` exists; verify `.gitignore` contains `.wiki/`; print resolved paths.
- Safety precondition: replace `.wiki` only when it is absent or a reparse point (junction). If `.wiki` is a real directory, exit `3` and print the resolved path — `Remove-Item -Recurse` on a real directory would delete stored wiki content.
- Create the junction via PowerShell, then verify `Get-Item .wiki | Select-Object LinkType,Target` reports `Junction` and the expected target.
- Idempotent: rerunning with the same topic is a no-op; a different topic replaces the junction.

**Logging:** verbose step lines (`resolve`, `validate`, `link`, `verify`) to stdout; non-zero exit with the failing step.

**Acceptance:** `bash -n tools/scripts/llmwiki-link.sh`; run with `shared` — `.wiki/_index.md` readable, `git check-ignore .wiki` prints `.gitignore:<line>:.wiki/`, second run reports no change.

### Phase 2 — Deterministic capture (omp hooks)

#### Task 3: Candidate store library `.omp/hooks/lib/llmwiki-store.mjs`

**Files:** `.omp/hooks/lib/llmwiki-store.mjs`

- `resolveProjectConfig(cwd)` → `{ mount, topic, agentId, projectSlug }` by walking up from `cwd` to the nearest `.ai-factory/llmwiki.json` (hooks may start in a subdirectory); return `null` when missing (hooks degrade with one WARN per session).
- `recordFailure({ cwd, sessionId, command, exitCode, details, output })` → `mkdir -p <mount>/inbox/candidates/<projectSlug>/` and append one JSON line with `v: 1`, `id`, `ts`, `kind: "failure"`, `command`, `exitCode` (nullable), `signature`, `output`, `moduleRoot`.
- `signature` = first error line after stripping ANSI, timestamps, and hex/uuid ids, hashed to 12 hex chars (same failure → same signature across sessions).
- `redact(text)` removes `glpat-*`, `ghp_*`, `AKIA*`, `Bearer *`, `token=*`, private-key blocks; apply it before the 4 KiB truncation so a secret at the cut boundary cannot leak a partial token.
- `listCandidates(mount, { sessionId })`, `markProcessed(mount, ids)`, `pendingCount(mount)`.
- Pure ESM, no omp imports — unit-testable under Node.

**Logging:** verbose `llmwiki-store` lines on write/skip/error; never log raw secrets (redact first).

**Acceptance:** unit tests in Task 9 cover record/list/mark/redact/truncate.

#### Task 4: Failure capture hook `.omp/hooks/post/tool-result.ts`

**Files:** `.omp/hooks/post/tool-result.ts`

- `pi.on("tool_result")`: when `toolName === "bash"` and `event.isError`, call `recordFailure` with `ctx.cwd`, `ctx.sessionManager.getSessionId()`, the command from `event.input.command`, text content from `event.content`, `event.details`, and a best-effort exit code (`details.exitCode` when present, otherwise the `[exit code <n>]` suffix in the content, otherwise `null`).
- Do not filter commands: `--help`, `|| true`, and `-n` substrings also appear in genuine failures (`grep -n`, `sed -n`, `bash -n`), and triage cannot recover evidence that capture discarded.
- Wrap everything in `try/catch`; a hook failure logs WARN and returns undefined (never blocks the tool result).

**Logging:** one verbose line per recorded candidate: `candidate=<id> command="<first 120 chars>" root=<moduleRoot>`.

**Acceptance:** a synthetic `tool_result` event with `isError` writes exactly one JSONL line; re-running the same event appends a second line (dedup happens at triage, not capture).

#### Task 5: First-touch recall nudge `.omp/hooks/pre/tool-call.ts`

**Files:** `.omp/hooks/pre/tool-call.ts`

- On `tool_call` for `edit`/`write`, normalize `ctx.cwd` and `event.input.path` to forward slashes, then compute `moduleRoot`: three segments under `apps/services/<svc>/`, two segments under `apps/<area>/`, otherwise the first segment (`tools`, `docs`, ...). Check `<mount>/inbox/state/<sessionId>.json`.
- On first touch of a root, persist it and return `additionalContext`: recall instruction with the exact `<mount>/topics/<topic>/_index.md` path and the recall budget (≤5 files, index-first).
- Runtime contract caveat: `additionalContext` from `tool_call` is delivered **after** the tool result, so this nudge prevents compounding further edits rather than pre-empting the first one. Document that limitation in Task 10.
- Skip paths under `node_modules`, `.git`, `.wiki`, and outside `ctx.cwd`.

**Logging:** verbose `first-touch root=<root> session=<id>`.

**Acceptance:** two edits in the same root → exactly one nudge; edits in a second root → one more nudge.

#### Task 6: Pending-candidate reminder `.omp/hooks/pre/before-agent-start.ts`

**Files:** `.omp/hooks/pre/before-agent-start.ts`

- `pi.on("before_agent_start")`: if `pendingCount(mount) > 0` and the count differs from the last reminded count stored in the session state, return `{ message: { customType: "llmwiki-candidates", content: <text> } }` naming the triage command and the count. The wrapper is required: the runtime reads `result.message`, so returning the inner object yields no reminder.
- No reminder when zero candidates or when the mount/config is missing.

**Logging:** verbose `reminder pending=<n> session=<id>`; log suppression reasons at DEBUG-equivalent verbose level.

**Acceptance:** pending=2 → one message; next turn with pending=2 → no message; pending=3 → one message.

#### Task 6a: Hook discovery smoke check `tools/scripts/llmwiki-hook-smoke.mjs`

**Files:** `tools/scripts/llmwiki-hook-smoke.mjs`; `package.json`

- Import each `.omp/hooks/pre/*.ts` and `.omp/hooks/post/*.ts` module with a fake `pi` object that records `on(event, handler)` registrations.
- Assert every module default-exports a function and registers the expected event: `tool_result` (post); `tool_call` and `before_agent_start` (pre).
- Fail loudly when the runtime cannot import TypeScript; state the minimum Node version in the module header instead of skipping the check.
- Wire the check into `npm run test:llmwiki` (Task 9 finalizes the script entry).

**Logging:** verbose `hook-smoke file=<path> events=<list>`.

**Acceptance:** moving a hook file to a non-discovered location fails the check; deleting `export default` fails it too.

### Phase 3 — Triage and publish gate

#### Task 7: Triage CLI `tools/scripts/llmwiki-triage.mjs`

**Files:** `tools/scripts/llmwiki-triage.mjs`

- `list [--session <id>] [--json]` — pending candidates grouped by session and module root, each with command, exit code, signature, timestamp.
- `done <id...>` — mark processed in `<mount>/inbox/candidates/.processed.json`, written via temp file + rename so an interrupted write cannot corrupt triage state. Retention/prune is out of scope: the hub is not version-controlled and growth is one line per failure.
- `--mount <path>` override for tests; default resolves from `.ai-factory/llmwiki.json`.
- Exit codes: `0` success, `2` usage/config error.

**Logging:** verbose `triage` lines; `--json` prints only JSON on stdout, logs to stderr.

**Acceptance:** unit tests in Task 9 cover grouping, `done`, and JSON output shape.

#### Task 8: Portability gate `tools/scripts/llmwiki-sanitize.mjs`

**Files:** `tools/scripts/llmwiki-sanitize.mjs`

- `--file <path> [--json]` scans a lesson draft for:
  - credentials: `glpat-`, `ghp_`, `AKIA`, `Bearer `, `-----BEGIN .*PRIVATE KEY`, `token\s*=`;
  - absolute local paths: `[A-Za-z]:\\\\`, `/Users/`, `/home/`;
  - internal hosts: `atol.ru`, `s3.atol`, `gitlab.*atol`;
  - project identifiers that break alienability: `vedo`, `vedo-core`, `platform-wiki`.
- Exit `0` clean, `2` findings; `--json` prints `{ ok, findings: [{ rule, line }] }`.
- This is a deterministic gate only; the alienability judgement (second consumer, heuristic vs requirement) stays with the agent at triage.

**Logging:** verbose `sanitize file=<path> findings=<n>`; matched values are never echoed, only rule + line.

**Acceptance:** unit tests in Task 9 cover each rule and the clean path.

#### Task 9: Tests and test wiring

**Files:** `.omp/hooks/lib/__tests__/llmwiki-store.test.mjs`; `tools/scripts/__tests__/llmwiki-triage.test.mjs`; `tools/scripts/__tests__/llmwiki-sanitize.test.mjs`; `package.json`

- Add `"test:llmwiki": "node --test .omp/hooks/lib/__tests__ tools/scripts/__tests__"`.
- Use `node:test` + `node:assert/strict`; temp dirs under `os.tmpdir()`; no sleeps, no tautologies, at least one assertion per test.
- BDD naming: `should <expected> when <condition>`.
##### Step 9.1: Update traceability.ttl

- Evaluate `.ai-factory/traceability/traceability.ttl`; per RULES §4 these are internal agent-workflow artifacts with no product behavior, so no `vdo:TestSuite` entries are added.
- Record the exclusion decision in the final verification report.

**Logging:** test runner output only; no `console.log` debris in libraries.

**Acceptance:** `npm run test:llmwiki` passes; TQS ≥ bronze (6.0), no B1–B7 patterns; every test asserts observable behavior, not wiring.

### Phase 4 — Documentation

#### Task 10: Antora page for the workflow

**Files:** `docs/antora/developer-guide/modules/ROOT/pages/llmwiki-workflow.adoc`; `docs/antora/developer-guide/modules/ROOT/nav.adoc`

- Define the checkout variable in the intro: `LLMWIKI_PKG=<path to the llmwiki-s3 checkout>`.
- Document: `shared` topic policy; the event table (recall: first touch, manifest change, first failure, planning; publish: red→green toolchain, user correction, verify PASS, archive, regression, dependency upgrade, measured perf/security; references: ingest/compile, human `verified`); capture → triage → publish pipeline; alienability gate; sanitize/triage commands; the `additionalContext` timing limitation; non-omp harness limitation; that `.omp/hooks` also fire for subagent sessions.
- Add the nav entry after `testing.adoc`.

**Logging:** not applicable; docs build check optional (`npx antora` not in CI scope).

**Acceptance:** page renders in the Antora nav; every command in the page is copy-pasteable with `LLMWIKI_PKG` defined.

#### Task 11: Structure map and ownership boundary

**Files:** `AGENTS.md`

- Add `.omp/hooks/` (capture/reminder) and new `tools/scripts/llmwiki-*` entries to the structure and key-entry tables.
- Note that lesson publishing stays human/agent-gated and that the hub lives outside the repository.

**Logging:** not applicable.

**Acceptance:** AGENTS.md reflects the new directories; no other structure claims drift.

## Dependencies

- Task 2 depends on Task 1 (the link helper reads `topic`, which Task 1 changes to `shared`).
- Tasks 4, 5, 6, 6a depend on Task 3 (store library).
- Task 9 depends on Tasks 3, 7, 8 (tests cover store, triage, sanitize).
- Task 10 depends on Tasks 7, 8 (documents their commands).

## Acceptance Criteria

- [ ] All tests pass: `npm run test:llmwiki`
- [ ] Test Quality Score (TQS) ≥ bronze (6.0), no B1–B7 anti-patterns (`.ai-factory/rules/test-quality.md`)
- [ ] Tests use BDD naming: `should <expected> when <condition>`
- [ ] `bash -n tools/scripts/llmwiki-link.sh` passes; the script exits `3` when `.wiki` is a real directory
- [ ] `llm-wiki lint` passes on the relinked `.wiki` (0 critical/warning)
- [ ] `llmwiki status` stays `compare.mode: source`, `inSync: true` (no S3/rclone)
- [ ] A synthetic failing `tool_result` produces exactly one candidate line; triage lists it; `done` removes it from pending
- [ ] `llmwiki-sanitize.mjs` exits `2` on a draft containing a `glpat-` token or an absolute Windows path
- [ ] With `.ai-factory/llmwiki.json` temporarily renamed, a failing `bash` call creates no candidate, logs one WARN, and returns the tool result unchanged
- [ ] Traceability decision recorded: internal artifacts excluded per RULES §4
- [ ] Docs checkpoint: `docs/antora/.../llmwiki-workflow.adoc` added and linked in nav

## Commit Plan

1. **Commit 1 — after Tasks 1–2**
   `chore(llmwiki): publish lessons to the shared pool and add link helper`
   - `.ai-factory/llmwiki.json`, `tools/scripts/llmwiki-link.sh`

2. **Commit 2 — after Tasks 3–6a**
   `feat(llmwiki): capture failure candidates and nudge recall from omp hooks`
   - `.omp/hooks/lib/llmwiki-store.mjs`, `.omp/hooks/post/tool-result.ts`, `.omp/hooks/pre/tool-call.ts`, `.omp/hooks/pre/before-agent-start.ts`, `tools/scripts/llmwiki-hook-smoke.mjs`

3. **Commit 3 — after Tasks 7–9**
   `feat(llmwiki): add triage and portability gates with node tests`
   - `tools/scripts/llmwiki-triage.mjs`, `tools/scripts/llmwiki-sanitize.mjs`, tests, `package.json`

4. **Commit 4 — after Tasks 10–11**
   `docs(llmwiki): document event bindings and update structure map`
   - Antora page, nav, `AGENTS.md`

## Open Decisions (non-blocking)

- Promotion flow from `shared` back to a project topic is not planned; the pool is the only lesson target.
- A machine-readable candidate schema version is deferred until a second consumer (pet project) exists.
- Hook coverage for non-omp harnesses is deferred to an upstream `llmwiki-s3` change.
