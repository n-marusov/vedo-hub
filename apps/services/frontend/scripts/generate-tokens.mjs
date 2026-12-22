#!/usr/bin/env node
/**
 * Generates apps/services/frontend/src/styles/tokens.css from design/tokens.json.
 *
 * Usage:
 *   node scripts/generate-tokens.mjs
 *   node scripts/generate-tokens.mjs --check
 */
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const repoRoot = resolve(__dirname, '../../../..')
const sourcePath = resolve(repoRoot, 'design/tokens.json')
const outputPath = resolve(repoRoot, 'apps/services/frontend/src/styles/tokens.css')
const checkOnly = process.argv.includes('--check')

function fail(message, extra = {}) {
  console.error(JSON.stringify({ level: 'error', msg: message, ...extra }))
  process.exit(1)
}

if (!existsSync(sourcePath)) {
  fail('tokens.source.missing', { sourcePath })
}

let source
try {
  source = JSON.parse(readFileSync(sourcePath, 'utf8'))
} catch (error) {
  fail('tokens.source.invalid_json', { sourcePath, error: String(error) })
}

const dark = source.semantic?.dark
const light = source.semantic?.light
if (!dark || !light) {
  fail('tokens.source.missing_modes', { sourcePath })
}

function renderMode(modeName, tokens) {
  const lines = []
  for (const [name, token] of Object.entries(tokens)) {
    if (!token || typeof token !== 'object' || !('$value' in token)) {
      fail('tokens.token.invalid', { mode: modeName, name })
    }
    const value = String(token.$value)
    lines.push(`\t--${name}: ${value};`)
  }
  return lines.join('\n')
}

function renderOverrides(values) {
  return Object.entries(values)
    .map(([name, value]) => `\t--${name}: ${value};`)
    .join('\n')
}

const generated = `/* @hlv:artifact code-frontend implements spec-ux-theme-001 */
/* @ctx: canonical CSS custom properties generated from design/tokens.json */
/* @generated-by: apps/services/frontend/scripts/generate-tokens.mjs */
/* @design-source: design/tokens.json */
/* DO NOT EDIT MANUALLY — run \`pnpm tokens:generate\` after changing design/tokens.json */

:root {
${renderMode('dark', dark)}
}

[data-theme="light"] {
${renderMode('light', light)}
}

@media (prefers-reduced-motion: reduce) {
	:root,
	[data-theme="light"] {
		--motion-fast: 0ms;
		--motion-normal: 0ms;
		--motion-slow: 0ms;
		--transition-fast: 0ms;
		--transition-normal: 0ms;
		--transition-slow: 0ms;
	}
}

@media (prefers-contrast: high) {
	:root {
${renderOverrides(source.highContrast?.dark ?? {})}
	}

	[data-theme="light"] {
${renderOverrides(source.highContrast?.light ?? {})}
	}
}
`

const actual = existsSync(outputPath) ? readFileSync(outputPath, 'utf8') : ''
const expectedHash = createHash('sha256').update(generated).digest('hex')
const actualHash = createHash('sha256').update(actual).digest('hex')

if (checkOnly) {
  if (actual !== generated) {
    console.error(
      JSON.stringify({
        level: 'error',
        msg: 'tokens.check.drift',
        source: sourcePath,
        output: outputPath,
        expectedHash,
        actualHash
      })
    )
    process.exit(1)
  }
  console.info(
    JSON.stringify({
      level: 'info',
      msg: 'tokens.check.ok',
      source: sourcePath,
      output: outputPath,
      variables: Object.keys(dark).length + Object.keys(light).length,
      hash: expectedHash
    })
  )
  process.exit(0)
}

writeFileSync(outputPath, generated, 'utf8')
console.info(
  JSON.stringify({
    level: 'info',
    msg: 'tokens.generate.ok',
    source: sourcePath,
    output: outputPath,
    variables: Object.keys(dark).length + Object.keys(light).length,
    hash: expectedHash
  })
)
