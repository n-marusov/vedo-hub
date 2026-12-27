#!/usr/bin/env node
/**
 * Generates design/manifest.json from Vue SFCs.
 * Dependency-free parser: extracts props, emits, slots, static testids and
 * classifies components into ui-kit / organism / feature / page / app.
 *
 * Usage:
 *   node scripts/component-manifest.mjs
 *   node scripts/component-manifest.mjs --check
 */
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { basename, dirname, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const repoRoot = resolve(__dirname, '../../../..')
const srcDir = resolve(repoRoot, 'apps/services/frontend/src')
const outputPath = resolve(repoRoot, 'design/manifest.json')
const checkOnly = process.argv.includes('--check')

const CORE_COMPONENTS = [
  'PrimaryButton',
  'GhostButton',
  'Badge',
  'Dialog',
  'Avatar',
  'Select',
  'DropdownMenu',
  'Tab',
  'InputGroup',
  'SearchInput',
  'TextInput',
  'ExpandableSection',
  'Toast',
  'GraphVisualization',
  'ClassTree',
  'PropertyPanel',
  'AiSuggestionPanel',
  'BatchUploader',
  'ApplyProgressModal',
  'ConflictResolver',
  'SequencePreviewRow',
  'RevisionContextSwitcher',
  'CommitChangesDialog',
  'SemanticDiffView',
  'ChecksList',
  'ReviewActions',
  'InboxList',
  'CommandPalette',
  'EntityHistoryPanel',
  'OnboardingChecklist',
  'ReleaseList'
]

const CORE_STATES = {
  PrimaryButton: ['default', 'hover', 'focus-visible', 'disabled', 'loading'],
  GhostButton: ['default', 'hover', 'focus-visible', 'disabled'],
  Badge: ['default', 'info', 'success', 'warning', 'error'],
  Dialog: ['closed', 'open', 'modal', 'focus-trapped'],
  Avatar: ['image', 'initials', 'fallback', 'sm', 'md', 'lg'],
  Select: ['closed', 'open', 'disabled', 'error'],
  DropdownMenu: ['closed', 'open', 'hover', 'focus-visible', 'disabled', 'selected', 'danger'],
  Tab: ['default', 'active', 'disabled'],
  InputGroup: ['default', 'focus', 'error', 'disabled'],
  SearchInput: ['default', 'focus', 'loading', 'disabled'],
  TextInput: ['default', 'focus', 'error', 'disabled', 'readonly'],
  ExpandableSection: ['collapsed', 'expanded', 'disabled'],
  Toast: ['info', 'success', 'warning', 'error', 'dismissed'],
  GraphVisualization: [
    'loading',
    'empty',
    'graph',
    'table',
    'error',
    '2d',
    '3d',
    'tbox',
    'abox',
    'neighborhood',
    'legend',
    'expanded',
    'webgl-unavailable'
  ],
  ClassTree: [
    'loading',
    'empty',
    'tree',
    'filtered',
    'selected',
    'favorites',
    'list',
    'expanded',
    'collapsed',
    'error'
  ],
  PropertyPanel: [
    'loading',
    'empty',
    'general',
    'properties',
    'relations',
    'history',
    'blame',
    'error',
    'viewing',
    'editing',
    'saving',
    'deleting',
    'annotation-open'
  ],
  AboxBulkToolbar: ['hidden-at-zero', 'visible', 'edit', 'export', 'delete', 'clear', 'disabled'],
  AboxObjectsToolbar: [
    'default',
    'columns-open',
    'sort-open',
    'filter-open',
    'filter-active',
    'paginated',
    'empty',
    'disabled'
  ],
  Graph3DCanvas: ['loading', 'ready', 'webgl-unavailable', 'context-lost', 'error'],
  WorkspaceResizeHandle: ['default', 'dragging', 'keyboard', 'disabled'],
  AiSuggestionPanel: ['idle', 'loading', 'suggestions', 'empty', 'error'],
  BatchUploader: ['idle', 'dragging', 'uploading', 'partial', 'error'],
  ApplyProgressModal: ['idle', 'applying', 'success', 'partial', 'error'],
  ConflictResolver: ['idle', 'conflict', 'resolved', 'error'],
  SequencePreviewRow: ['default', 'editing', 'selected', 'disabled'],
  RevisionContextSwitcher: [
    'loading',
    'closed',
    'open',
    'searchable',
    'dirty-confirm',
    'read-only',
    'error'
  ],
  CommitChangesDialog: ['closed', 'open', 'validating', 'submitting', 'unavailable', 'error'],
  SemanticDiffView: ['loading', 'empty', 'error', 'filtered', 'swapped', 'semantic', 'raw'],
  ChecksList: ['loading', 'empty', 'passed', 'failed', 'warning', 'rerun', 'error'],
  ReviewActions: [
    'maintainer',
    'editor-disabled',
    'viewer-disabled',
    'submitting',
    'approved',
    'changes-requested'
  ],
  InboxList: ['loading', 'empty', 'error', 'filtered', 'unread', 'done'],
  CommandPalette: ['closed', 'open', 'loading', 'results', 'empty', 'error'],
  EntityHistoryPanel: ['loading', 'empty', 'commits', 'blame', 'diff', 'error'],
  OnboardingChecklist: ['incomplete', 'complete', 'dismissed', 'unavailable'],
  ReleaseList: ['loading', 'empty', 'published', 'publishing', 'error', 'unavailable']
}

function walk(dir) {
  const out = []
  for (const entry of readdirSync(dir)) {
    const full = resolve(dir, entry)
    const stat = statSync(full)
    if (stat.isDirectory()) out.push(...walk(full))
    else if (entry.endsWith('.vue')) out.push(full)
  }
  return out
}

function extractBalanced(text, start, open = '{', close = '}') {
  let depth = 0
  for (let i = start; i < text.length; i += 1) {
    if (text[i] === open) depth += 1
    else if (text[i] === close) {
      depth -= 1
      if (depth === 0) return text.slice(start + 1, i)
    }
  }
  return ''
}

function extractTypeObject(text, marker) {
  const index = text.indexOf(marker)
  if (index === -1) return null
  const brace = text.indexOf('{', index)
  if (brace === -1) return null
  // Ensure the object belongs to the generic/runtime declaration, not later code.
  const between = text.slice(index + marker.length, brace)
  if (/[;)]/.test(between)) return null
  return extractBalanced(text, brace)
}

function parseKeys(block) {
  if (!block) return []
  const keys = []
  let depth = 0
  let segmentStart = 0
  const pushSegment = (segment) => {
    const cleaned = segment.replace(/\/\/.*$/gm, '').trim()
    const match = cleaned.match(/^([A-Za-z_$][\w$]*)\??\s*:/)
    if (match && !keys.includes(match[1])) keys.push(match[1])
  }
  for (let i = 0; i < block.length; i += 1) {
    const ch = block[i]
    if (ch === '{' || ch === '(' || ch === '[' || ch === '<') depth += 1
    else if (ch === '}' || ch === ')' || ch === ']' || ch === '>') depth -= 1
    if (depth === 0 && (ch === ',' || ch === ';' || ch === '\n')) {
      pushSegment(block.slice(segmentStart, i))
      segmentStart = i + 1
    }
  }
  pushSegment(block.slice(segmentStart))
  return keys
}

function parseProps(text) {
  const blocks = []
  for (const marker of ['defineProps<', 'defineProps(']) {
    let cursor = 0
    while (true) {
      const index = text.indexOf(marker, cursor)
      if (index === -1) break
      const block = marker.endsWith('<')
        ? extractTypeObject(text.slice(index), marker)
        : extractTypeObject(text.slice(index), marker)
      if (block) blocks.push(block)
      cursor = index + marker.length
    }
  }
  return [...new Set(blocks.flatMap(parseKeys))]
}

function parseEmits(text) {
  const blocks = []
  let cursor = 0
  while (true) {
    const index = text.indexOf('defineEmits<', cursor)
    if (index === -1) break
    const block = extractTypeObject(text.slice(index), 'defineEmits<')
    if (block) blocks.push(block)
    cursor = index + 12
  }
  const fromType = blocks.flatMap(parseKeys)
  const fromArray = [...text.matchAll(/defineEmits\(\s*\[([^\]]*)\]/g)].flatMap((m) =>
    [...m[1].matchAll(/['"]([^'"]+)['"]/g)].map((x) => x[1])
  )
  return [...new Set([...fromType, ...fromArray])]
}

function parseSlots(text) {
  const slots = []
  for (const match of text.matchAll(/<slot(?:\s+name=["']([^"']+)["'])?/g)) {
    slots.push(match[1] || 'default')
  }
  return [...new Set(slots)]
}

function parseTestids(text) {
  return [...new Set([...text.matchAll(/\bdata-testid=["']([^"']+)["']/g)].map((m) => m[1]))].sort()
}

function classify(rel) {
  if (rel === 'App.vue') return 'app'
  if (rel.startsWith('pages/')) return 'page'
  if (rel.startsWith('components/ui-kit/')) return 'ui-kit'
  if (
    rel.startsWith('components/organisms/') ||
    rel === 'components/Header.vue' ||
    rel === 'components/Sidebar.vue'
  ) {
    return 'organism'
  }
  return 'feature'
}

const components = walk(srcDir)
  .map((file) => {
    const rel = relative(srcDir, file).split(sep).join('/')
    const name = basename(file, '.vue')
    const text = readFileSync(file, 'utf8')
    const props = parseProps(text)
    const events = parseEmits(text)
    const slots = parseSlots(text)
    const testids = parseTestids(text)
    const inferredStates = [
      ...new Set(
        props
          .filter((p) =>
            [
              'disabled',
              'loading',
              'error',
              'open',
              'selected',
              'active',
              'variant',
              'size'
            ].includes(p)
          )
          .map((p) => p)
      )
    ]
    return {
      name,
      layer: classify(rel),
      source: `apps/services/frontend/src/${rel}`,
      core: CORE_COMPONENTS.includes(name),
      props,
      slots,
      events,
      states: CORE_STATES[name] ?? inferredStates,
      testids
    }
  })
  .sort((a, b) => `${a.layer}:${a.name}`.localeCompare(`${b.layer}:${b.name}`))

const manifest = {
  schemaVersion: '1.0.0',
  $description: 'Canonical UI component manifest generated from Vue SFCs.',
  adr: 'ADR-DES.UI.design-system-contract',
  coreComponents: CORE_COMPONENTS,
  componentCount: components.length,
  components
}

const generated = `${JSON.stringify(manifest, null, 2)}\n`
const expectedHash = createHash('sha256').update(generated).digest('hex')
const actual = existsSync(outputPath) ? readFileSync(outputPath, 'utf8') : ''
const actualHash = createHash('sha256').update(actual).digest('hex')

if (checkOnly) {
  if (actual !== generated) {
    console.error(
      JSON.stringify({
        level: 'error',
        msg: 'manifest.check.drift',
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
      msg: 'manifest.check.ok',
      components: components.length,
      core: components.filter((c) => c.core).length,
      hash: expectedHash
    })
  )
  process.exit(0)
}

writeFileSync(outputPath, generated, 'utf8')
console.info(
  JSON.stringify({
    level: 'info',
    msg: 'manifest.generate.ok',
    output: outputPath,
    components: components.length,
    core: components.filter((c) => c.core).length,
    hash: expectedHash
  })
)
