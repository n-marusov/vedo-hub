#!/usr/bin/env node
/**
 * Generates apps/services/publish-browse-ui/src/styles/tokens.css from design/tokens.json.
 * Usage: node scripts/generate-tokens.mjs [--check]
 */
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const repoRoot = resolve(__dirname, '../../../..')
const sourcePath = resolve(repoRoot, 'design/tokens.json')
const outputPath = resolve(repoRoot, 'apps/services/publish-browse-ui/src/styles/tokens.css')
const checkOnly = process.argv.includes('--check')

function fail(message, extra = {}) {
  console.error(JSON.stringify({ level: 'error', msg: message, ...extra }))
  process.exit(1)
}

if (!existsSync(sourcePath)) fail('tokens.source.missing', { sourcePath })

let source
try {
  source = JSON.parse(readFileSync(sourcePath, 'utf8'))
} catch (error) {
  fail('tokens.source.invalid_json', { sourcePath, error: String(error) })
}

const dark = source.semantic?.dark
const light = source.semantic?.light
if (!dark || !light) fail('tokens.source.missing_modes', { sourcePath })

function renderMode(modeName, tokens) {
  const lines = []
  for (const [name, token] of Object.entries(tokens)) {
    if (!token || typeof token !== 'object' || !('$value' in token)) {
      fail('tokens.token.invalid', { mode: modeName, name })
    }
    lines.push(`\t--${name}: ${token.$value};`)
  }
  return lines.join('\n')
}

function renderOverrides(values) {
  return Object.entries(values)
    .map(([name, value]) => `\t--${name}: ${value};`)
    .join('\n')
}

const generated = `/* @hlv:artifact code-publish-browse-ui implements spec-landing-f11 */
/* @ctx: canonical CSS custom properties generated from design/tokens.json */
/* @generated-by: apps/services/publish-browse-ui/scripts/generate-tokens.mjs */
/* @design-source: design/tokens.json */
/* DO NOT EDIT MANUALLY — run \`pnpm tokens:generate\` after changing design/tokens.json */

:root {
${renderMode('dark', dark)}
}

[data-theme="light"] {
${renderMode('light', light)}
}

@media (prefers-reduced-motion: reduce) {
\t:root,
\t[data-theme="light"] {
\t\t--motion-fast: 0ms;
\t\t--motion-normal: 0ms;
\t\t--motion-slow: 0ms;
\t\t--transition-fast: 0ms;
\t\t--transition-normal: 0ms;
\t\t--transition-slow: 0ms;
\t}
}

@media (prefers-contrast: high) {
\t:root {
${renderOverrides(source.highContrast?.dark ?? {})}
\t}

\t[data-theme="light"] {
${renderOverrides(source.highContrast?.light ?? {})}
\t}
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
      hash: expectedHash
    })
  )
  process.exit(0)
}

mkdirSync(dirname(outputPath), { recursive: true })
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
