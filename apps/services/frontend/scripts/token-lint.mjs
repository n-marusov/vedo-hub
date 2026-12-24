#!/usr/bin/env node
/**
 * Token lint: prevents new raw colors / hardcoded font families and fails on
 * undefined CSS custom properties or raw var() fallbacks.
 *
 * Legacy violations are recorded in scripts/token-lint.baseline.json; the
 * baseline may only decrease. Use --write-baseline to refresh it intentionally.
 */
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { dirname, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const repoRoot = resolve(__dirname, '../../../..')
const srcDir = resolve(repoRoot, 'apps/services/frontend/src')
const tokensCssPath = resolve(srcDir, 'styles/tokens.css')
const baselinePath = resolve(__dirname, 'token-lint.baseline.json')
const writeBaseline = process.argv.includes('--write-baseline')

function walk(dir) {
  const out = []
  for (const entry of readdirSync(dir)) {
    const full = resolve(dir, entry)
    const stat = statSync(full)
    if (stat.isDirectory()) {
      out.push(...walk(full))
    } else if (/\.(vue|css)$/.test(entry)) {
      out.push(full)
    }
  }
  return out
}

function countMatches(text, regex) {
  const matches = text.match(regex)
  return matches ? matches.length : 0
}

if (!existsSync(tokensCssPath)) {
  console.error(
    JSON.stringify({ level: 'error', msg: 'token.lint.missing_tokens_css', path: tokensCssPath })
  )
  process.exit(1)
}

const definedVars = new Set(
  [...readFileSync(tokensCssPath, 'utf8').matchAll(/^\s*--([a-zA-Z0-9_-]+)\s*:/gm)].map((m) => m[1])
)

const rawColorRegex = /#[0-9a-fA-F]{3,8}\b|rgba?\(/g
// @font-face declarations must name the self-hosted families; they are the
// bootstrap boundary, not component-level hardcoded font stacks.
const fontFaceBlockRegex = /@font-face\s*\{[^}]*\}/g
const hardcodedFontRegex = /font-family\s*:\s*['"]|['"]IBM Plex Mono['"]|['"]JetBrains Mono['"]/g
const varRegex = /var\(--([a-zA-Z0-9_-]+)([^)]*)\)/g
const fallbackRegex = /var\(--[a-zA-Z0-9_-]+,\s*(#[0-9a-fA-F]{3,8}|rgba?\()/g

const current = {}
const undefinedVars = []
const rawFallbacks = []

for (const file of walk(srcDir).sort()) {
  if (file === tokensCssPath) continue
  const rel = relative(repoRoot, file).split(sep).join('/')
  const text = readFileSync(file, 'utf8')
  const fontScanText = text.replace(fontFaceBlockRegex, '')
  current[rel] = {
    rawColor: countMatches(text, rawColorRegex),
    hardcodedFont: countMatches(fontScanText, hardcodedFontRegex)
  }
  for (const match of text.matchAll(varRegex)) {
    if (!definedVars.has(match[1])) {
      undefinedVars.push({ file: rel, variable: `--${match[1]}` })
    }
  }
  for (const match of text.matchAll(fallbackRegex)) {
    rawFallbacks.push({ file: rel, fallback: match[1] })
  }
}

if (undefinedVars.length > 0 || rawFallbacks.length > 0) {
  console.error(
    JSON.stringify({
      level: 'error',
      msg: 'token.lint.invalid_variables',
      undefinedVars,
      rawFallbacks
    })
  )
  process.exit(1)
}

if (writeBaseline) {
  writeFileSync(
    baselinePath,
    `${JSON.stringify({ version: 1, files: current }, null, 2)}\n`,
    'utf8'
  )
  console.info(
    JSON.stringify({
      level: 'info',
      msg: 'token.lint.baseline_written',
      files: Object.keys(current).length
    })
  )
  process.exit(0)
}

const baseline = existsSync(baselinePath)
  ? JSON.parse(readFileSync(baselinePath, 'utf8'))
  : { files: {} }
const violations = []
for (const [file, counts] of Object.entries(current)) {
  const allowed = baseline.files?.[file] ?? { rawColor: 0, hardcodedFont: 0 }
  if (counts.rawColor > allowed.rawColor) {
    violations.push({ file, kind: 'rawColor', current: counts.rawColor, allowed: allowed.rawColor })
  }
  if (counts.hardcodedFont > allowed.hardcodedFont) {
    violations.push({
      file,
      kind: 'hardcodedFont',
      current: counts.hardcodedFont,
      allowed: allowed.hardcodedFont
    })
  }
}

if (violations.length > 0) {
  console.error(JSON.stringify({ level: 'error', msg: 'token.lint.failed', violations }))
  process.exit(1)
}

console.info(
  JSON.stringify({
    level: 'info',
    msg: 'token.lint.ok',
    files: Object.keys(current).length,
    rawColor: Object.values(current).reduce((sum, c) => sum + c.rawColor, 0),
    hardcodedFont: Object.values(current).reduce((sum, c) => sum + c.hardcodedFont, 0),
    baselineFiles: Object.keys(baseline.files ?? {}).length
  })
)
