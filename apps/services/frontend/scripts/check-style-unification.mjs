#!/usr/bin/env node
/**
 * Deterministic style-unification gate for every Vue component, page and form.
 *
 * Rules:
 * 1. Shared control classes are defined only in the canonical shared layer
 *    (ui-kit primitives, layout/SegmentedControl, styles/unification.css).
 * 2. Every shell page renders PageShell or ProjectPage (standalone pages are
 *    explicitly allowlisted) and contains no raw <button>.
 * 3. Page form controls use shared ui-* / form-* classes or native choice inputs.
 * 4. Every <form> uses ui-form/ui-form-inline, contains no raw <button>, and its
 *    form controls use shared classes.
 * 5. The design manifest includes the shared primitives used by the contract.
 *
 * The output is sorted and stable; exit code 1 on any violation.
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { basename, dirname, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const repoRoot = resolve(__dirname, '../../../..')
const srcDir = resolve(repoRoot, 'apps/services/frontend/src')
const manifestPath = resolve(repoRoot, 'design/manifest.json')

const SHARED_COMPONENT_PATHS = new Set([
  'apps/services/frontend/src/components/layout/SegmentedControl.vue'
])

const STANDALONE_PAGES = new Map([
  ['AuthCallbackPage.vue', 'auth callback screen'],
  ['LoginPage.vue', 'standalone authentication screen'],
  ['NotFoundPage.vue', 'standalone 404 screen'],
  ['OntologyWorkspace.vue', 'workspace editor shell'],
  ['PublicOntologyPage.vue', 'standalone public read-only viewer']
])

const STANDALONE_FORMS = new Map([['LoginPage.vue', 'OAuth-only authentication form']])

const REQUIRED_PRIMITIVES = [
  'PrimaryButton',
  'GhostButton',
  'LinkButton',
  'IconButton',
  'Panel',
  'StatCard',
  'Tab',
  'Checkbox',
  'TextInput',
  'Select',
  'InputGroup',
  'SearchInput',
  'PageShell',
  'PageHeader',
  'ProjectPage',
  'ProjectContextBar',
  'ListPagePanel'
]

const SHARED_STYLE_PREFIXES = [
  'ui-',
  'card',
  'btn',
  'tab',
  'badge',
  'icon-btn',
  'toolbar-btn',
  'segmented',
  'form-input',
  'form-select',
  'form-textarea',
  'form-label',
  'form-group',
  'form-field',
  'ff-'
]

const SHARED_FORM_CLASSES = new Set([
  'ui-input',
  'ui-select',
  'ui-textarea',
  'ui-choice-radio',
  'form-input',
  'form-select',
  'form-textarea'
])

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

function toPosix(path) {
  return path.split(sep).join('/')
}

function lineOf(text, index) {
  return text.slice(0, index).split('\n').length
}

function extractTemplate(text) {
  const start = text.indexOf('<template>')
  if (start === -1) return ''
  const end = text.lastIndexOf('</template>')
  return end > start ? text.slice(start, end) : ''
}

function extractStyleBlocks(text) {
  const blocks = []
  const regex = /<style\b[^>]*>([\s\S]*?)<\/style>/g
  for (const match of text.matchAll(regex)) {
    const content = match[1].replace(/\/\*[\s\S]*?\*\//g, '')
    blocks.push({ content, offset: match.index ?? 0 })
  }
  return blocks
}

function classNamesFromTag(tag) {
  const match = tag.match(/\bclass\s*=\s*"([^"]*)"|\bclass\s*=\s*'([^']*)'/)
  const raw = match ? (match[1] ?? match[2] ?? '') : ''
  return raw.split(/\s+/).filter(Boolean)
}

function hasSharedFormClass(classes) {
  return classes.some((name) => SHARED_FORM_CLASSES.has(name) || name.startsWith('ui-'))
}

function isNativeChoice(tag) {
  return /\btype\s*=\s*["'](?:checkbox|radio)["']/.test(tag)
}

function scanControlTags(template, tagName) {
  const regex = new RegExp(`<${tagName}\\b[^>]*>`, 'g')
  return [...template.matchAll(regex)].map((match) => ({
    tag: match[0],
    index: match.index ?? 0
  }))
}

function isForbiddenSharedToken(token) {
  return SHARED_STYLE_PREFIXES.some((prefix) => {
    if (prefix.endsWith('-')) return token.startsWith(prefix)
    if (prefix === 'btn')
      return token === 'btn' || token.startsWith('btn--') || token === 'btn-spinner'
    if (prefix === 'tab')
      return token === 'tab' || token.startsWith('tab--') || token.startsWith('tab__')
    if (prefix === 'badge')
      return token === 'badge' || token.startsWith('badge--') || token.startsWith('badge__')
    if (prefix === 'segmented')
      return (
        token === 'segmented' || token.startsWith('segmented__') || token.startsWith('segmented--')
      )
    if (prefix === 'icon-btn') return token === 'icon-btn' || token.startsWith('icon-btn--')
    if (prefix === 'toolbar-btn')
      return token === 'toolbar-btn' || token.startsWith('toolbar-btn--')
    return token === prefix || token.startsWith(`${prefix}--`) || token.startsWith(`${prefix}__`)
  })
}

const violations = []
const files = walk(srcDir).sort()

for (const file of files) {
  const rel = toPosix(relative(repoRoot, file))
  const name = basename(file)
  const text = readFileSync(file, 'utf8')
  const template = extractTemplate(text)
  const isUiKit = rel.includes('/components/ui-kit/')
  const isCanonicalShared = isUiKit || SHARED_COMPONENT_PATHS.has(rel)
  const isPage = rel.includes('/pages/')

  // Rule 1 — no local base definitions of canonical shared control classes.
  // Contextual overrides (ancestor/compound selectors such as `.row .form-input`
  // or `.tree-row.btn`) are allowed; standalone `.btn` / `.form-input` base
  // declarations belong to the shared layer.
  if (!isCanonicalShared) {
    for (const block of extractStyleBlocks(text)) {
      const selectorRegex = /([^{}]+)\{/g
      for (const match of block.content.matchAll(selectorRegex)) {
        const selector = match[1].trim()
        if (!selector || selector.startsWith('@') || selector.includes(':deep(')) continue
        for (const selectorPart of selector.split(',')) {
          const trimmedPart = selectorPart.trim()
          if (!trimmedPart) continue
          const compounds = trimmedPart
            .replace(/\([^)]*\)/g, '')
            .split(/\s*[>+~]\s*|\s+/)
            .filter(Boolean)
          if (compounds.length !== 1) continue
          const classTokens = [...compounds[0].matchAll(/\.([a-zA-Z][\w-]*)/g)].map((m) => m[1])
          if (classTokens.length !== 1) continue
          const token = classTokens[0]
          if (!isForbiddenSharedToken(token)) continue
          const classIndex = selectorPart.indexOf(`.${token}`)
          const line = lineOf(
            text,
            block.offset +
              match.index +
              Math.max(0, selector.indexOf(selectorPart)) +
              Math.max(0, classIndex)
          )
          violations.push({
            rule: 'local-shared-control-style',
            file: rel,
            line,
            detail: `.${token} must live in ui-kit or styles/unification.css`
          })
        }
      }
    }
  }

  // Rule 2 — shell pages use the shared page frame and contain no raw buttons.
  if (isPage) {
    if (!STANDALONE_PAGES.has(name) && !/<(?:PageShell|ProjectPage)\b/.test(template)) {
      violations.push({
        rule: 'page-frame',
        file: rel,
        line: 1,
        detail: 'page must render PageShell or ProjectPage'
      })
    }
    for (const button of scanControlTags(template, 'button')) {
      violations.push({
        rule: 'page-raw-button',
        file: rel,
        line: lineOf(text, template.indexOf('<template>') + button.index),
        detail: 'page must use PrimaryButton/GhostButton/IconButton/LinkButton'
      })
    }

    // Rule 3 — page form controls use shared classes or native choice inputs.
    for (const tagName of ['input', 'select', 'textarea']) {
      for (const control of scanControlTags(template, tagName)) {
        if (isNativeChoice(control.tag)) continue
        if (hasSharedFormClass(classNamesFromTag(control.tag))) continue
        violations.push({
          rule: 'page-form-control',
          file: rel,
          line: lineOf(text, template.indexOf('<template>') + control.index),
          detail: `<${tagName}> must use ui-*/form-* class or a ui-kit control`
        })
      }
    }
  }

  // Rule 4 — forms use the shared form contract.
  const templateOffset = template ? text.indexOf('<template>') : 0
  const formRegex = /<form\b[^>]*>[\s\S]*?<\/form>/gi
  for (const formMatch of template.matchAll(formRegex)) {
    const formBlock = formMatch[0]
    const openTag = formBlock.match(/^<form\b[^>]*>/i)?.[0] ?? ''
    const formClasses = classNamesFromTag(openTag)
    const formLine = lineOf(text, templateOffset + (formMatch.index ?? 0))

    if (
      !STANDALONE_FORMS.has(name) &&
      !formClasses.some((c) => c === 'ui-form' || c === 'ui-form-inline')
    ) {
      violations.push({
        rule: 'form-wrapper',
        file: rel,
        line: formLine,
        detail: '<form> must use ui-form or ui-form-inline'
      })
    }

    for (const button of scanControlTags(formBlock, 'button')) {
      violations.push({
        rule: 'form-raw-button',
        file: rel,
        line: formLine + lineOf(formBlock, button.index) - 1,
        detail: 'form actions must use PrimaryButton/GhostButton/LinkButton'
      })
    }

    for (const tagName of ['input', 'select', 'textarea']) {
      for (const control of scanControlTags(formBlock, tagName)) {
        if (isNativeChoice(control.tag)) continue
        if (hasSharedFormClass(classNamesFromTag(control.tag))) continue
        violations.push({
          rule: 'form-control',
          file: rel,
          line: formLine + lineOf(formBlock, control.index) - 1,
          detail: `<${tagName}> in form must use ui-*/form-* class or a ui-kit control`
        })
      }
    }
  }
}

// Rule 5 — shared primitive inventory is present in the generated manifest.
if (!existsSync(manifestPath)) {
  violations.push({
    rule: 'manifest-missing',
    file: 'design/manifest.json',
    line: 1,
    detail: 'manifest must exist and be generated'
  })
} else {
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
  const names = new Set((manifest.components ?? []).map((component) => component.name))
  for (const primitive of REQUIRED_PRIMITIVES) {
    if (!names.has(primitive)) {
      violations.push({
        rule: 'shared-primitive-missing',
        file: 'design/manifest.json',
        line: 1,
        detail: `${primitive} is required in the design manifest`
      })
    }
  }
}

violations.sort(
  (a, b) =>
    a.file.localeCompare(b.file) ||
    a.line - b.line ||
    a.rule.localeCompare(b.rule) ||
    a.detail.localeCompare(b.detail)
)

if (violations.length > 0) {
  console.error(
    JSON.stringify({
      level: 'error',
      msg: 'style.unification.failed',
      violations: violations.length,
      details: violations
    })
  )
  process.exit(1)
}

console.info(
  JSON.stringify({
    level: 'info',
    msg: 'style.unification.ok',
    files: files.length,
    sharedPrimitives: REQUIRED_PRIMITIVES.length
  })
)
