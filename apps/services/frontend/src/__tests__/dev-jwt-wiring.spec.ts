// Regression tests for KI-015: the test stack must wire a dev JWT from
// `make docker-up ENV=test` through docker-compose into the frontend runtime
// config, otherwise SKIP_AUTH mode falls back to the mock token and real API
// calls fail with 401.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

// Vitest runs with the frontend package as cwd (pnpm test in apps/services/frontend).
const repoRoot = resolve(process.cwd(), '../../..')
const readRepoFile = (path: string): string => readFileSync(resolve(repoRoot, path), 'utf8')

describe('test stack dev JWT wiring (KI-015)', () => {
  it('should pass VEDO_DEV_JWT_TOKEN into the test frontend with SKIP_AUTH enabled', () => {
    // given: the isolated test compose file
    const compose = readRepoFile('deploy/docker-compose.test.yml')
    const frontendStart = compose.indexOf('  frontend:')
    const frontendEnd = compose.indexOf('  social-service:', frontendStart)
    expect(frontendStart).toBeGreaterThanOrEqual(0)
    expect(frontendEnd).toBeGreaterThan(frontendStart)

    // when: the frontend service environment block is inspected
    const frontendBlock = compose.slice(frontendStart, frontendEnd)

    // then: SKIP_AUTH and the dev JWT passthrough are both present
    expect(frontendBlock).toMatch(/VEDO_SKIP_AUTH:\s*"true"/)
    expect(frontendBlock).toMatch(/VEDO_DEV_JWT_TOKEN:\s*\$\{VEDO_DEV_JWT_TOKEN:-\}/)
  })

  it('should mint and forward the dev JWT in make docker-up for ENV=test', () => {
    // given: the Makefile docker-up target
    const makefile = readRepoFile('Makefile')
    const start = makefile.indexOf('docker-up: ##')
    const end = makefile.indexOf('.PHONY: seed-dev', start)
    expect(start).toBeGreaterThanOrEqual(0)
    expect(end).toBeGreaterThan(start)
    const target = makefile.slice(start, end)

    // then: ENV=test mints the token and passes it to docker compose
    expect(target).toMatch(/if \[ "\$\(ENV\)" = "dev" \] \|\| \[ "\$\(ENV\)" = "test" \]/)
    expect(target).toContain('deploy/dev-jwt/gen-dev-jwt.js')
    expect(target).toMatch(/VEDO_DEV_JWT_TOKEN="\$\$DEV_JWT_TOKEN"/)
  })

  it('should map VEDO_DEV_JWT_TOKEN into config.js only when SKIP_AUTH is enabled', () => {
    // given: the frontend container entrypoint
    const entrypoint = readRepoFile('apps/services/frontend/docker-entrypoint.sh')

    // then: the token is copied only behind the SKIP_AUTH guard and exposed as DEV_JWT_TOKEN
    expect(entrypoint).toMatch(
      /if \[ "\$\{VEDO_SKIP_AUTH:-false\}" = "true" \] && \[ -n "\$\{VEDO_DEV_JWT_TOKEN:-\}" \]/
    )
    expect(entrypoint).toMatch(/DEV_JWT_TOKEN="\$\{VEDO_DEV_JWT_TOKEN\}"/)
    expect(entrypoint).toContain('DEV_JWT_TOKEN: "${DEV_JWT_TOKEN}"')
  })
})
