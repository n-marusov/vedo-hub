#!/usr/bin/env node
/**
 * Validates design/gui-tree.yaml against canonical contract artifacts.
 * Dependency-free: checks .pen legacy references and component names against
 * design/manifest.json (graph mentions are documented as components).
 */
import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const repoRoot = resolve(__dirname, '../../../..')
const guiTreePath = resolve(repoRoot, 'design/gui-tree.yaml')
const manifestPath = resolve(repoRoot, 'design/manifest.json')
const tokensPath = resolve(repoRoot, 'design/tokens.json')

function fail(msg, extra = {}) {
  console.error(JSON.stringify({ level: 'error', msg, ...extra }))
  process.exit(1)
}

for (const path of [guiTreePath, manifestPath, tokensPath]) {
  if (!existsSync(path)) fail('gui_tree.validate.missing_artifact', { path })
}

let manifest
let tokens
try {
  manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
  tokens = JSON.parse(readFileSync(tokensPath, 'utf8'))
} catch (error) {
  fail('gui_tree.validate.invalid_json', { error: String(error) })
}

const text = readFileSync(guiTreePath, 'utf8')
if (/\.pen\b/i.test(text)) {
  fail('gui_tree.validate.pen_reference', { detail: 'remove .pen references from gui-tree.yaml' })
}
if (!/^# source:.*design\/tokens\.json/m.test(text)) {
  fail('gui_tree.validate.missing_source', {
    expected: 'design/tokens.json + design/manifest.json'
  })
}
if (!tokens.semantic?.dark || !tokens.semantic?.light) {
  fail('gui_tree.validate.tokens_modes')
}

const manifestNames = new Set((manifest.components ?? []).map((c) => c.name))
const sections = new Map()
let current = null
for (const line of text.split(/\r?\n/)) {
  const section = line.match(/^\s{2}([a-zA-Z_][\w]*):\s*$/)
  if (section) {
    current = section[1]
    sections.set(current, [])
    continue
  }
  if (current && /^\S/.test(line) && !line.startsWith('#')) {
    current = null
  }
  const item = current ? line.match(/^\s{4}- ([A-Za-z][\w]*)\b/) : null
  if (item) sections.get(current).push(item[1])
}

const requiredSections = ['organisms', 'ui_kit']
for (const section of requiredSections) {
  const names = sections.get(section) ?? []
  if (names.length === 0) {
    fail('gui_tree.validate.empty_section', { section })
  }
  for (const name of names) {
    if (!manifestNames.has(name)) {
      fail('gui_tree.validate.unknown_component', { section, name })
    }
  }
}

const pageCount = [...text.matchAll(/^\s{6}- page: /gm)].length
if (pageCount === 0) {
  fail('gui_tree.validate.no_pages')
}

console.info(
  JSON.stringify({
    level: 'info',
    msg: 'gui_tree.validate.ok',
    pages: pageCount,
    organisms: sections.get('organisms')?.length ?? 0,
    uiKit: sections.get('ui_kit')?.length ?? 0,
    manifestComponents: manifestNames.size
  })
)
