#!/usr/bin/env node
/**
 * WCAG contrast gate for canonical design tokens.
 * Text pairs require >= 4.5:1; UI boundary/focus pairs require >= 3.0:1.
 */
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const repoRoot = resolve(__dirname, '../../../..')
const tokens = JSON.parse(readFileSync(resolve(repoRoot, 'design/tokens.json'), 'utf8'))

const TEXT_PAIRS = [
  ['foreground', 'background'],
  ['card-foreground', 'card'],
  ['popover-foreground', 'popover'],
  ['muted-foreground', 'background'],
  ['muted-foreground', 'card'],
  ['secondary-foreground', 'secondary'],
  ['accent-foreground', 'accent'],
  ['primary-foreground', 'primary'],
  ['destructive-foreground', 'destructive'],
  ['primary-text', 'background'],
  ['primary-text', 'card'],
  ['primary-text', 'primary-muted'],
  ['destructive-text', 'background'],
  ['destructive-text', 'card'],
  ['text-muted', 'background'],
  ['text-secondary', 'background'],
  ['text-link', 'background'],
  ['info', 'background'],
  ['success', 'background'],
  ['warning', 'background'],
  ['foreground', 'diff-added-bg'],
  ['foreground', 'diff-removed-bg'],
  ['foreground', 'diff-modified-bg'],
  ['foreground', 'inbox-unread-bg']
]

const BOUNDARY_PAIRS = [
  ['border', 'background'],
  ['border', 'card'],
  ['input', 'background'],
  ['ring', 'background'],
  ['primary-border', 'background']
]

function hexToRgb(hex) {
  const value = hex.replace('#', '')
  const normalized =
    value.length === 3
      ? value
          .split('')
          .map((c) => c + c)
          .join('')
      : value
  if (!/^[0-9a-fA-F]{6}$/.test(normalized)) {
    return null
  }
  return [0, 2, 4].map((i) => Number.parseInt(normalized.slice(i, i + 2), 16) / 255)
}

function luminance(hex) {
  const rgb = hexToRgb(hex)
  if (!rgb) return null
  const linear = rgb.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2]
}

function ratio(a, b) {
  const la = luminance(a)
  const lb = luminance(b)
  if (la === null || lb === null) return null
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)
}

function resolveTokenValue(mode, name, seen = new Set()) {
  if (seen.has(name)) return undefined
  seen.add(name)
  const token = tokens.semantic?.[mode]?.[name]
  const value = token?.$value
  if (typeof value !== 'string') return value
  const alias = value.match(/^var\(--([a-zA-Z0-9_-]+)\)$/)
  if (alias) return resolveTokenValue(mode, alias[1], seen)
  return value
}

let failures = 0
for (const mode of ['dark', 'light']) {
  const checks = [
    ...TEXT_PAIRS.map(([fg, bg]) => ({ fg, bg, min: 4.5 })),
    ...BOUNDARY_PAIRS.map(([fg, bg]) => ({ fg, bg, min: 3.0 }))
  ]
  for (const { fg, bg, min } of checks) {
    const fgValue = resolveTokenValue(mode, fg)
    const bgValue = resolveTokenValue(mode, bg)
    const r = ratio(fgValue, bgValue)
    const pass = r !== null && r >= min
    console.info(
      JSON.stringify({
        level: pass ? 'info' : 'error',
        msg: 'token.contrast',
        mode,
        pair: `${fg}/${bg}`,
        ratio: r === null ? null : Number(r.toFixed(2)),
        min,
        pass
      })
    )
    if (!pass) failures += 1
  }
}

if (failures > 0) {
  console.error(JSON.stringify({ level: 'error', msg: 'token.contrast.failed', failures }))
  process.exit(1)
}
console.info(
  JSON.stringify({
    level: 'info',
    msg: 'token.contrast.ok',
    pairs: (TEXT_PAIRS.length + BOUNDARY_PAIRS.length) * 2
  })
)
