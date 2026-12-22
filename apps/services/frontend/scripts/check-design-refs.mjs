#!/usr/bin/env node
/**
 * Fails on live legacy design references in frontend source and SDD specs.
 * Historical archive, plans, superseded ADRs and migration records are excluded.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const repoRoot = resolve(__dirname, '../../../..')

const roots = [resolve(repoRoot, 'apps/services/frontend/src'), resolve(repoRoot, 'specs')]

const allowedPrefixes = [
  'specs/archive/',
  'specs/index/',
  'specs/manifest.json',
  'specs/adr/ADR-DES.UI.design-system-contract.md',
  'specs/adr/ADR-IMPL.PROCESS.ui-design-pencil-adoption.md',
  'apps/services/frontend/src/styles/tokens.css'
]

const textExtensions = /\.(vue|ts|js|mjs|css|yaml|yml|json|md|adoc)$/
const pattern = /design\/frontend\.pen|ui-kit\.lib\.pen|\.pen\b/i

function walk(dir) {
  const out = []
  for (const entry of readdirSync(dir)) {
    const full = resolve(dir, entry)
    const stat = statSync(full)
    if (stat.isDirectory()) out.push(...walk(full))
    else if (textExtensions.test(entry)) out.push(full)
  }
  return out
}

const violations = []
for (const root of roots) {
  for (const file of walk(root)) {
    const rel = relative(repoRoot, file).split(sep).join('/')
    if (allowedPrefixes.some((prefix) => rel === prefix || rel.startsWith(prefix))) continue
    const text = readFileSync(file, 'utf8')
    const match = text.match(pattern)
    if (match) violations.push({ file: rel, match: match[0] })
  }
}

if (violations.length > 0) {
  console.error(JSON.stringify({ level: 'error', msg: 'design.refs.failed', violations }))
  process.exit(1)
}
console.info(JSON.stringify({ level: 'info', msg: 'design.refs.ok' }))
