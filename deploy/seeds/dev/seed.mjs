#!/usr/bin/env node
// Dev-environment seed for VEDO Core.
//
// Seeds through the public API surface (API Gateway + internal ontology
// materialization endpoint) so the data follows the same write path as real
// clients:
//   - groups + projects + memberships (auth-service via gateway)
//   - branches + commits (versioning-service)
//   - materialized TBox/ABox in Neo4j (checkout -> ontology-service)
//   - comments (commenting-service)
//   - releases (publisher-service)
//
// The script is idempotent: existing groups/projects/branches/commits/comments/
// releases are detected by natural keys and skipped.

import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  AGENT_PROPOSALS,
  COMMENTS,
  DEFAULT_PROJECT,
  DEMO_PROJECTS,
  DEV_PROJECT,
  FEATURE_BRANCHES,
  GROUPS,
  ISSUES,
  MEMBERS,
  MERGE_REQUESTS,
  SAVED_QUERIES,
  STARS
} from './seed-data.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

const SEED_ENV = process.env.SEED_ENV || 'dev'
const DEFAULT_BASE_URL = SEED_ENV === 'test' ? 'http://localhost:18080' : 'http://localhost:8080'
const BASE_URL = (process.env.API_GATEWAY_URL || process.env.VEDO_BASE_URL || DEFAULT_BASE_URL).replace(/\/+$/, '')
const ONTOLOGY_URL = (process.env.ONTOLOGY_SERVICE_URL || '').replace(/\/+$/, '')
const MCP_URL = (process.env.MCP_SERVER_URL || '').replace(/\/+$/, '')
const KEY_PATH = process.env.JWT_PRIVATE_KEY_PATH || path.resolve(__dirname, '../../../tests/e2e/scripts/test-jwt-key.pem')
const WAIT_TIMEOUT_SECONDS = Number(process.env.SEED_WAIT_TIMEOUT_SECONDS || 120)

const privateKey = fs.readFileSync(KEY_PATH, 'utf8')

const AUTHORS = {
  owner: { id: 'user-123', name: 'VEDO Owner' },
  alice: { id: 'alice', name: 'Alice Researcher' },
  bob: { id: 'bob', name: 'Bob Analyst' }
}

function b64url(value) {
  return Buffer.from(value).toString('base64url')
}

function mintToken(authorKey, roles) {
  const author = AUTHORS[authorKey]
  const now = Math.floor(Date.now() / 1000)
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))
  const payload = b64url(
    JSON.stringify({
      sub: author.id,
      user_id: author.id,
      name: author.name,
      preferred_username: author.id,
      tenant_id: '',
      organization_id: 'org-001',
      roles,
      iat: now,
      exp: now + 24 * 60 * 60
    })
  )
  const data = `${header}.${payload}`
  const signature = crypto.sign('RSA-SHA256', Buffer.from(data), privateKey).toString('base64url')
  return `${data}.${signature}`
}

const TOKENS = {
  owner: mintToken('owner', ['Owner']),
  alice: mintToken('alice', ['Maintainer']),
  bob: mintToken('bob', ['Editor'])
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function logStep(fields) {
  console.log(JSON.stringify({ level: 'info', component: 'seed', env: SEED_ENV, ...fields }))
}

function isTransient(err) {
  const text = String(err?.cause ?? err?.message ?? err)
  return (
    err instanceof TypeError ||
    /fetch failed|ECONNREFUSED|ECONNRESET|socket hang up|ETIMEDOUT|EAI_AGAIN/i.test(text)
  )
}

async function rawRequest(method, url, options = {}) {
  const {
    token,
    body,
    headers = {},
    allow = [],
    retry = true,
    attempts = 30
  } = options
  const maxAttempts = retry ? attempts : 1
  let lastError

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const requestHeaders = { ...headers }
      if (token) requestHeaders.Authorization = `Bearer ${token}`
      if (body !== undefined) requestHeaders['Content-Type'] = 'application/json'
      if (method !== 'GET' && method !== 'HEAD' && url.startsWith(BASE_URL)) {
        requestHeaders['Idempotency-Key'] = crypto.randomUUID()
      }

      const response = await fetch(url, {
        method,
        headers: requestHeaders,
        body: body === undefined ? undefined : JSON.stringify(body)
      })
      const text = await response.text()
      let payload = null
      if (text) {
        try {
          payload = JSON.parse(text)
        } catch {
          payload = text
        }
      }

      if (response.ok || allow.includes(response.status)) {
        return { status: response.status, data: payload }
      }

      if (retry && [502, 503, 504].includes(response.status) && attempt < maxAttempts) {
        await sleep(1000)
        continue
      }

      const detail = typeof payload === 'string' ? payload : JSON.stringify(payload)
      throw new Error(`${method} ${url} -> HTTP ${response.status}: ${detail}`)
    } catch (error) {
      lastError = error
      if (!retry || attempt === maxAttempts || !isTransient(error)) throw error
      await sleep(1000)
    }
  }
  throw lastError
}

function api(pathname, options = {}) {
  return rawRequest(options.method || 'GET', `${BASE_URL}${pathname}`, options)
}

async function waitForGateway() {
  const deadline = Date.now() + WAIT_TIMEOUT_SECONDS * 1000
  let lastError = 'not ready'

  while (Date.now() < deadline) {
    try {
      const health = await fetch(`${BASE_URL}/health`)
      if (health.ok) {
        const groups = await api('/api/v1/groups', { token: TOKENS.owner, retry: false })
        if (groups.status === 200) return
      }
      lastError = `health=${health.status}`
    } catch (error) {
      lastError = String(error)
    }
    await sleep(1000)
  }

  throw new Error(`API Gateway is not ready at ${BASE_URL} after ${WAIT_TIMEOUT_SECONDS}s (${lastError})`)
}

// ── Triple builders (mirror ontology-service/mutations.rs) ───────────────

function classTriples(cls) {
  const out = [
    { s: cls.id, p: 'rdf:type', o: 'owl:Class' },
    { s: cls.id, p: 'rdfs:label', o: cls.label }
  ]
  if (cls.comment) out.push({ s: cls.id, p: 'rdfs:comment', o: cls.comment })
  for (const parent of cls.parents ?? []) {
    out.push({ s: cls.id, p: 'rdfs:subClassOf', o: parent })
  }
  for (const annotation of cls.annotations ?? []) {
    out.push({
      s: cls.id,
      p: `vedo:annotation:${annotation.propertyIri}`,
      o: String(annotation.value)
    })
  }
  return out
}

function propertyTriples(prop) {
  const type =
    prop.type === 'datatype'
      ? 'owl:DatatypeProperty'
      : prop.type === 'annotation'
        ? 'owl:AnnotationProperty'
        : 'owl:ObjectProperty'
  const out = [
    { s: prop.id, p: 'rdf:type', o: type },
    { s: prop.id, p: 'rdfs:label', o: prop.label }
  ]
  if (prop.comment) out.push({ s: prop.id, p: 'rdfs:comment', o: prop.comment })
  for (const domain of prop.domains ?? []) {
    out.push({ s: prop.id, p: 'rdfs:domain', o: domain })
  }
  if (prop.type === 'datatype') {
    if (prop.xsdType) out.push({ s: prop.id, p: 'vedo:xsdType', o: prop.xsdType })
  } else {
    for (const range of prop.ranges ?? []) {
      out.push({ s: prop.id, p: 'rdfs:range', o: range })
    }
  }
  if (prop.characteristics) {
    out.push({
      s: prop.id,
      p: 'vedo:characteristics',
      o: JSON.stringify(prop.characteristics)
    })
  }
  for (const annotation of prop.annotations ?? []) {
    out.push({
      s: prop.id,
      p: `vedo:annotation:${annotation.propertyIri}`,
      o: String(annotation.value)
    })
  }
  return out
}

function individualTriples(ind) {
  const out = [
    { s: ind.id, p: 'rdf:type', o: ind.classId },
    { s: ind.id, p: 'rdfs:label', o: ind.label ?? ind.id }
  ]
  if (ind.comment) out.push({ s: ind.id, p: 'rdfs:comment', o: ind.comment })
  for (const literal of ind.literals ?? []) {
    out.push({ s: ind.id, p: `vedo:literal:${literal.propertyId}`, o: String(literal.value) })
    if (literal.xsdType) {
      out.push({ s: ind.id, p: `vedo:literalType:${literal.propertyId}`, o: literal.xsdType })
    }
  }
  for (const ref of ind.refs ?? []) {
    out.push({ s: ind.id, p: `vedo:ref:${ref.propertyId}`, o: ref.targetId })
  }
  return out
}

export function ontologyMaterializedTriples(ontology) {
  return [
    ...ontology.classes.flatMap(classTriples),
    ...ontology.properties.flatMap(propertyTriples),
    ...ontology.individuals.flatMap(individualTriples)
  ]
}

// ── Demo ontology loaders (deploy/seeds/vedo-demos) ─────────────────────

const DEMO_DIR = path.resolve(__dirname, '..', 'vedo-demos')
const OBO_SOURCES = {
  envo: {
    file: 'envo.obo',
    name: 'ENVO',
    revision: 'envo-obo-2026-10-23-full'
  },
  uo: {
    file: 'uo.obo',
    name: 'UO',
    revision: 'uo-obo-2026-10-12'
  },
  po: {
    file: 'po.obo',
    name: 'PO',
    revision: 'po-obo-2026-01-09'
  }
}

function loadOntologyJson(projectKey) {
  const file = path.resolve(DEMO_DIR, `${projectKey}.json`)
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'))
  return {
    name: raw.name ?? projectKey,
    revision: raw.revision,
    classes: raw.classes ?? [],
    properties: raw.properties ?? [],
    individuals: raw.individuals ?? []
  }
}

export function loadDemoOntology(demo) {
  const source = OBO_SOURCES[demo.key]
  if (demo.loader === 'obo' && source) return loadOboOntology(source)
  return loadOntologyJson(demo.key)
}

// ── OBO ontology loader (envo, uo, po, ...) ─────────────────────────────

const OBO_SYNONYM_IRIS = {
  EXACT: 'oboInOwl:hasExactSynonym',
  RELATED: 'oboInOwl:hasRelatedSynonym',
  BROAD: 'oboInOwl:hasBroadSynonym',
  NARROW: 'oboInOwl:hasNarrowSynonym'
}

// Relation-like OBO tags are preserved as annotations where the VEDO class
// model has no dedicated edge field. They do not need synthetic property
// nodes: the real relation/OBO property is defined elsewhere or is built in.
const OBO_STRUCTURAL_ANNOTATION_IRIS = new Set([
  'owl:disjointWith',
  'rdfs:subPropertyOf',
  'owl:inverseOf',
  'owl:propertyChainAxiom',
  'oboInOwl:intersection_of',
  'oboInOwl:union_of',
  'oboInOwl:transitive_over',
  'oboInOwl:expandExpressionTo',
  'oboInOwl:expandAssertionTo'
])

const OBO_ANNOTATION_LABELS = {
  'rdfs:comment': 'comment',
  'oboInOwl:hasExactSynonym': 'exact synonym',
  'oboInOwl:hasRelatedSynonym': 'related synonym',
  'oboInOwl:hasBroadSynonym': 'broad synonym',
  'oboInOwl:hasNarrowSynonym': 'narrow synonym',
  'oboInOwl:hasDbXref': 'database cross-reference',
  'oboInOwl:hasAlternativeId': 'alternative ID',
  'oboInOwl:inSubset': 'in subset',
  'oboInOwl:hasOBONamespace': 'has OBO namespace',
  'oboInOwl:consider': 'consider',
  'oboInOwl:created_by': 'created by',
  'oboInOwl:creation_date': 'creation date',
  'IAO:0100001': 'term replaced by'
}

function cleanOboTarget(value) {
  return value
    .split('!')[0]
    .replace(/\{[^}]*\}/g, '')
    .trim()
}

function cleanOboClause(value) {
  return value.split('!')[0].trim()
}

function cleanOboDefinition(value) {
  const match = /^"(.*)"(?:\s*\[.*\])?\s*$/.exec(value.trim())
  return match ? match[1] : value.trim()
}

function unescapeOboString(value) {
  return value.replace(/\\n/g, '\n').replace(/\\"/g, '"')
}

function parseOboSynonym(value) {
  const match = /^"((?:[^"\\]|\\.)*)"\s+(\w+)/.exec(value.trim())
  if (!match) return null
  return { text: unescapeOboString(match[1]), scope: match[2] }
}

function parseOboPropertyValue(value) {
  const match = /^(\S+)\s+([\s\S]+)$/.exec(value.trim())
  if (!match) return null
  const [, predicate, rawValue] = match
  let parsed = rawValue.trim()
  if (parsed.startsWith('"')) {
    let end = -1
    for (let index = 1; index < parsed.length; index += 1) {
      if (parsed[index] === '\\') {
        index += 1
      } else if (parsed[index] === '"') {
        end = index
        break
      }
    }
    if (end > 0) parsed = parsed.slice(1, end)
  } else {
    parsed = parsed.split(/\s+/)[0]
  }
  return { predicate, value: unescapeOboString(parsed) }
}

function createOboEntity() {
  return {
    id: '',
    name: '',
    def: '',
    comment: '',
    isA: [],
    relationships: [],
    synonyms: [],
    xrefs: [],
    altIds: [],
    subsets: [],
    propertyValues: [],
    replacedBy: [],
    consider: [],
    createdBy: [],
    creationDate: [],
    intersectionOf: [],
    unionOf: [],
    disjointFrom: [],
    namespaces: [],
    domain: [],
    range: [],
    inverseOf: [],
    holdsOverChain: [],
    transitiveOver: [],
    expandExpressionTo: [],
    expandAssertionTo: [],
    obsolete: false,
    metadataTag: false,
    classLevel: false,
    transitive: false,
    symmetric: false,
    functional: false,
    inverseFunctional: false
  }
}

function parseOboFile(filePath) {
  const terms = new Map()
  const typedefs = new Map()
  let section = null
  let current = null

  const flush = () => {
    if (!current?.id) return
    if (section === 'Term') terms.set(current.id, current)
    else if (section === 'Typedef') typedefs.set(current.id, current)
  }

  for (const rawLine of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim()
    if (line.startsWith('[') && line.endsWith(']')) {
      flush()
      section = line.slice(1, -1)
      current =
        section === 'Term' || section === 'Typedef' ? createOboEntity() : null
      continue
    }
    if (!current) continue
    if (line.startsWith('id: ')) current.id = line.slice(4).trim()
    else if (line.startsWith('name: ')) current.name = line.slice(6).trim()
    else if (line.startsWith('def: ')) current.def = cleanOboDefinition(line.slice(5))
    else if (line.startsWith('comment: ')) current.comment = line.slice(9).trim()
    else if (line.startsWith('namespace: ')) current.namespaces.push(line.slice(11).trim())
    else if (line.startsWith('is_a: ')) current.isA.push(cleanOboTarget(line.slice(6)))
    else if (line.startsWith('relationship: ')) {
      const [predicate, ...rest] = line.slice(14).split('!')[0].trim().split(/\s+/)
      const target = rest.length > 0 ? cleanOboTarget(rest.join(' ')) : ''
      if (predicate && target) current.relationships.push({ predicate, target })
    } else if (line.startsWith('synonym: ')) {
      const synonym = parseOboSynonym(line.slice(9))
      if (synonym) current.synonyms.push(synonym)
    } else if (line.startsWith('xref: ')) current.xrefs.push(line.slice(6).trim())
    else if (line.startsWith('alt_id: ')) current.altIds.push(line.slice(8).trim())
    else if (line.startsWith('subset: ')) current.subsets.push(line.slice(8).trim())
    else if (line.startsWith('property_value: ')) {
      const propertyValue = parseOboPropertyValue(line.slice(16))
      if (propertyValue) current.propertyValues.push(propertyValue)
    } else if (line.startsWith('replaced_by: ')) current.replacedBy.push(cleanOboTarget(line.slice(13)))
    else if (line.startsWith('consider: ')) current.consider.push(cleanOboTarget(line.slice(10)))
    else if (line.startsWith('created_by: ')) current.createdBy.push(line.slice(12).trim())
    else if (line.startsWith('creation_date: ')) current.creationDate.push(line.slice(15).trim())
    else if (line.startsWith('intersection_of: ')) {
      current.intersectionOf.push(cleanOboClause(line.slice('intersection_of: '.length)))
    } else if (line.startsWith('union_of: ')) current.unionOf.push(cleanOboTarget(line.slice(10)))
    else if (line.startsWith('disjoint_from: ')) current.disjointFrom.push(cleanOboTarget(line.slice(15)))
    else if (line.startsWith('domain: ')) current.domain.push(cleanOboTarget(line.slice(8)))
    else if (line.startsWith('range: ')) current.range.push(cleanOboTarget(line.slice(7)))
    else if (line.startsWith('inverse_of: ')) current.inverseOf.push(cleanOboTarget(line.slice(12)))
    else if (line.startsWith('holds_over_chain: ')) {
      current.holdsOverChain.push(cleanOboClause(line.slice('holds_over_chain: '.length)))
    } else if (line.startsWith('transitive_over: ')) {
      current.transitiveOver.push(cleanOboTarget(line.slice(16)))
    } else if (line.startsWith('expand_expression_to: ')) {
      current.expandExpressionTo.push(cleanOboClause(line.slice('expand_expression_to: '.length)))
    } else if (line.startsWith('expand_assertion_to: ')) {
      current.expandAssertionTo.push(cleanOboClause(line.slice('expand_assertion_to: '.length)))
    } else if (line === 'is_obsolete: true') current.obsolete = true
    else if (line === 'is_metadata_tag: true') current.metadataTag = true
    else if (line === 'is_class_level: true') current.classLevel = true
    else if (line === 'is_transitive: true') current.transitive = true
    else if (line === 'is_symmetric: true') current.symmetric = true
    else if (line === 'is_functional: true') current.functional = true
    else if (line === 'is_inverse_functional: true') current.inverseFunctional = true
  }
  flush()
  return { terms, typedefs }
}

function pushOboAnnotation(annotations, propertyIri, value) {
  if (!propertyIri || value === undefined || value === null || value === '') return
  annotations.push({ propertyIri, value: String(value) })
}

function dedupeAnnotations(annotations) {
  const seen = new Set()
  return annotations.filter((annotation) => {
    const key = `${annotation.propertyIri}\u0000${annotation.value}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

function buildOboAnnotations(entity) {
  const annotations = []
  for (const synonym of entity.synonyms) {
    pushOboAnnotation(
      annotations,
      OBO_SYNONYM_IRIS[synonym.scope] ?? 'oboInOwl:hasRelatedSynonym',
      synonym.text
    )
  }
  for (const xref of entity.xrefs) pushOboAnnotation(annotations, 'oboInOwl:hasDbXref', xref)
  for (const altId of entity.altIds) {
    pushOboAnnotation(annotations, 'oboInOwl:hasAlternativeId', altId)
  }
  for (const subset of entity.subsets) pushOboAnnotation(annotations, 'oboInOwl:inSubset', subset)
  if (entity.comment) pushOboAnnotation(annotations, 'rdfs:comment', entity.comment)
  for (const replacedBy of entity.replacedBy) {
    pushOboAnnotation(annotations, 'IAO:0100001', replacedBy)
  }
  for (const consider of entity.consider) {
    pushOboAnnotation(annotations, 'oboInOwl:consider', consider)
  }
  for (const createdBy of entity.createdBy) {
    pushOboAnnotation(annotations, 'oboInOwl:created_by', createdBy)
  }
  for (const creationDate of entity.creationDate) {
    pushOboAnnotation(annotations, 'oboInOwl:creation_date', creationDate)
  }
  for (const propertyValue of entity.propertyValues) {
    pushOboAnnotation(annotations, propertyValue.predicate, propertyValue.value)
  }
  for (const relationship of entity.relationships) {
    pushOboAnnotation(annotations, relationship.predicate, relationship.target)
  }
  for (const intersection of entity.intersectionOf) {
    pushOboAnnotation(annotations, 'oboInOwl:intersection_of', intersection)
  }
  for (const union of entity.unionOf) pushOboAnnotation(annotations, 'oboInOwl:union_of', union)
  for (const disjoint of entity.disjointFrom) {
    pushOboAnnotation(annotations, 'owl:disjointWith', disjoint)
  }
  for (const namespace of entity.namespaces) {
    pushOboAnnotation(annotations, 'oboInOwl:hasOBONamespace', namespace)
  }
  return dedupeAnnotations(annotations)
}

function buildOboPropertyAnnotations(typedef) {
  const annotations = buildOboAnnotations(typedef)
  for (const parent of typedef.isA) {
    pushOboAnnotation(annotations, 'rdfs:subPropertyOf', parent)
  }
  for (const inverse of typedef.inverseOf) {
    pushOboAnnotation(annotations, 'owl:inverseOf', inverse)
  }
  for (const chain of typedef.holdsOverChain) {
    pushOboAnnotation(annotations, 'owl:propertyChainAxiom', chain)
  }
  for (const over of typedef.transitiveOver) {
    pushOboAnnotation(annotations, 'oboInOwl:transitive_over', over)
  }
  for (const expression of typedef.expandExpressionTo) {
    pushOboAnnotation(annotations, 'oboInOwl:expandExpressionTo', expression)
  }
  for (const assertion of typedef.expandAssertionTo) {
    pushOboAnnotation(annotations, 'oboInOwl:expandAssertionTo', assertion)
  }
  return dedupeAnnotations(annotations)
}

function loadOboOntology(source) {
  const { terms, typedefs } = parseOboFile(path.resolve(DEMO_DIR, source.file))
  const liveTerms = [...terms.values()]
    .filter((term) => !term.obsolete && term.name)
    .sort((a, b) => a.id.localeCompare(b.id))
  const classIds = new Set(liveTerms.map((term) => term.id))

  const classes = liveTerms.map((term) => {
    const parents = [...new Set(term.isA.filter((parentId) => classIds.has(parentId)))]
    const cls = { id: term.id, label: term.name }
    if (term.def) cls.comment = term.def
    if (parents.length > 0) cls.parents = parents
    const annotations = buildOboAnnotations(term)
    if (annotations.length > 0) cls.annotations = annotations
    return cls
  })

  const properties = []
  const propertyIds = new Set()
  const liveTypedefs = [...typedefs.values()]
    .filter((typedef) => !typedef.obsolete && typedef.id)
    .sort((a, b) => a.id.localeCompare(b.id))

  for (const typedef of liveTypedefs) {
    if (propertyIds.has(typedef.id)) continue
    const prop = {
      id: typedef.id,
      label: typedef.name || typedef.id,
      type: typedef.metadataTag ? 'annotation' : 'object',
      domains: [...new Set(typedef.domain.filter((domain) => classIds.has(domain)))],
      ranges: [...new Set(typedef.range.filter((range) => classIds.has(range)))]
    }
    if (typedef.def) prop.comment = typedef.def
    if (
      typedef.transitive ||
      typedef.symmetric ||
      typedef.functional ||
      typedef.inverseFunctional
    ) {
      prop.characteristics = {
        functional: typedef.functional,
        inverse_functional: typedef.inverseFunctional,
        transitive: typedef.transitive,
        symmetric: typedef.symmetric
      }
    }
    const annotations = buildOboPropertyAnnotations(typedef)
    if (annotations.length > 0) prop.annotations = annotations
    properties.push(prop)
    propertyIds.add(prop.id)
  }

  // Define annotation properties that carry OBO literals (synonyms, xrefs,
  // definitions, editor notes, ...) so the property list is self-describing.
  const annotationPropertyIris = new Set()
  for (const entity of [...classes, ...properties]) {
    for (const annotation of entity.annotations ?? []) {
      if (
        !propertyIds.has(annotation.propertyIri) &&
        !OBO_STRUCTURAL_ANNOTATION_IRIS.has(annotation.propertyIri)
      ) {
        annotationPropertyIris.add(annotation.propertyIri)
      }
    }
  }
  for (const iri of [...annotationPropertyIris].sort()) {
    properties.push({
      id: iri,
      label: OBO_ANNOTATION_LABELS[iri] ?? iri.split(/[:#/]/).filter(Boolean).pop() ?? iri,
      type: 'annotation',
      domains: [],
      ranges: []
    })
    propertyIds.add(iri)
  }

  return {
    name: source.name,
    revision: source.revision,
    classes,
    properties,
    individuals: []
  }
}

// ── Org seeding ──────────────────────────────────────────────────────────

async function listGroups() {
  const response = await api('/api/v1/groups', { token: TOKENS.owner })
  return response.data?.data ?? []
}

async function ensureGroup(def, parentId) {
  const existing = (await listGroups()).find(
    (group) => group.name === def.name && (!parentId || group.parent_id === parentId)
  )
  if (existing) return existing

  const body = {
    name: def.name,
    description: def.description,
    visibility: def.visibility,
    slug: def.slug
  }
  if (parentId) body.parent_id = parentId

  const response = await api('/api/v1/groups', {
    method: 'POST',
    token: TOKENS.owner,
    body,
    allow: [409]
  })
  if (response.status === 409) {
    const raced = (await listGroups()).find((group) => group.name === def.name)
    if (raced) return raced
  }
  return response.data?.data ?? response.data
}

async function listProjects() {
  const response = await api('/api/v1/projects?perPage=100', { token: TOKENS.owner })
  return response.data?.data ?? []
}

// Demo projects replaced by ENVO/UO/PO/QUDT/Brick. Remove them from already
// seeded dev/test environments so the public VEDO Demos group converges.
const LEGACY_DEMO_PROJECT_NAMES = new Set([
  'Organization',
  'Product',
  'Process',
  'Glossary',
  'Event'
])

async function removeLegacyDemoProjects(demosGroupId) {
  const projects = await listProjects()
  const legacy = projects.filter(
    (project) =>
      project.parent_id === demosGroupId && LEGACY_DEMO_PROJECT_NAMES.has(project.name)
  )
  for (const project of legacy) {
    await api(`/api/v1/projects/${encodeURIComponent(project.id)}`, {
      method: 'DELETE',
      token: TOKENS.owner,
      allow: [404]
    })
    logStep({
      step: 'project.cleanup',
      projectKey: project.name.toLowerCase(),
      projectId: project.id,
      ontologyId: project.ontology_id ?? '',
      outcome: 'removed_legacy_demo'
    })
  }
  return legacy.length
}

async function ensureProject(def, groupId) {
  const projects = await listProjects()
  const existing =
    projects.find((project) => project.name === def.name && project.parent_id === groupId) ||
    projects.find((project) => project.name === def.name)
  if (existing) return existing

  const response = await api('/api/v1/projects', {
    method: 'POST',
    token: TOKENS.owner,
    body: {
      name: def.name,
      description: def.description,
      visibility: def.visibility,
      slug: def.slug,
      group_id: groupId
    },
    allow: [409]
  })
  if (response.status === 409) {
    const raced = (await listProjects()).find((project) => project.name === def.name)
    if (raced) return raced
  }
  return response.data?.data ?? response.data
}

async function ensureMember(projectId, userId, role) {
  const response = await api(`/api/v1/projects/${encodeURIComponent(projectId)}/members`, {
    token: TOKENS.owner
  })
  const members = response.data?.data ?? []
  const existing = members.find((member) => (member.user_id ?? member.userId) === userId)
  if (existing?.role === role) return

  if (existing) {
    await api(
      `/api/v1/projects/${encodeURIComponent(projectId)}/members/${encodeURIComponent(userId)}`,
      { method: 'PUT', token: TOKENS.owner, body: { role } }
    )
  } else {
    await api(`/api/v1/projects/${encodeURIComponent(projectId)}/members`, {
      method: 'POST',
      token: TOKENS.owner,
      body: { user_id: userId, role }
    })
  }
}

// ── Versioning seeding ───────────────────────────────────────────────────

async function getBranch(projectId, name) {
  // List + match by name instead of GET /branches/:name: branch names such as
  // feature/review-notes contain a slash, which path-encoded routing resolves
  // inconsistently through the gateway/versioning stack.
  const response = await api(
    `/api/v1/projects/${encodeURIComponent(projectId)}/repository/branches`,
    { token: TOKENS.owner }
  )
  const items = response.data?.items ?? []
  return items.find((branch) => branch.name === name) ?? null
}

async function createBranch(projectKey, name, sourceBranchId) {
  const body = { name, ontology_id: projectKey }
  if (sourceBranchId) body.source_branch_id = sourceBranchId
  const response = await api('/api/v1/versioning/branches', {
    method: 'POST',
    token: TOKENS.owner,
    body
  })
  return response.data
}

async function listBranchCommits(branchId) {
  const response = await api(
    `/api/v1/versioning/commits?branch_id=${encodeURIComponent(branchId)}&per_page=100`,
    { token: TOKENS.owner }
  )
  return response.data?.items ?? []
}

async function createCommit(branchId, message, triples, authorKey = 'owner') {
  const author = AUTHORS[authorKey]
  const response = await api('/api/v1/versioning/commits', {
    method: 'POST',
    token: TOKENS[authorKey],
    body: {
      branch_id: branchId,
      message,
      author_id: author.id,
      author_name: author.name,
      delta: { added_triples: triples }
    }
  })
  return response.data
}

async function checkoutCommit(branchId, commitId) {
  return api(`/api/v1/versioning/commits/${encodeURIComponent(commitId)}/checkout`, {
    method: 'POST',
    token: TOKENS.owner,
    body: { branch_id: branchId }
  })
}

const MAX_SEED_COMMIT_BYTES = 900_000

function chunkTripleUnits(units, maxBytes) {
  const chunks = []
  let current = []
  let currentBytes = 0
  for (const unit of units) {
    const unitBytes = Buffer.byteLength(JSON.stringify(unit))
    if (current.length > 0 && currentBytes + unitBytes > maxBytes) {
      chunks.push(current.flat())
      current = []
      currentBytes = 0
    }
    current.push(unit)
    currentBytes += unitBytes
  }
  if (current.length > 0) chunks.push(current.flat())
  return chunks
}

async function ensureMainHistory(project, ontology) {
  let main = await getBranch(project.id, 'main')
  if (!main) {
    main = await createBranch(project.id, 'main')
  }

  const existing = await listBranchCommits(main.id)
  const existingMessages = new Set(existing.map((commit) => commit.message))

  const plan = [
    {
      message: `Add classes: ${ontology.name}`,
      units: ontology.classes.map(classTriples),
      author: 'alice'
    },
    {
      message: `Add properties: ${ontology.name}`,
      units: ontology.properties.map(propertyTriples),
      author: 'alice'
    }
  ]
  if (ontology.individuals.length > 0) {
    plan.push({
      message: `Add sample individuals: ${ontology.name}`,
      units: ontology.individuals.map(individualTriples),
      author: 'bob'
    })
  }

  for (const step of plan) {
    const triples = step.units.flat()
    if (triples.length === 0) continue
    if (ontology.revision) {
      const digest = crypto
        .createHash('sha256')
        .update(JSON.stringify(triples))
        .digest('hex')
        .slice(0, 10)
      const chunks = chunkTripleUnits(step.units, MAX_SEED_COMMIT_BYTES)
      for (const [index, chunk] of chunks.entries()) {
        const part = chunks.length > 1 ? ` (${index + 1}/${chunks.length})` : ''
        const message = `${step.message} [${ontology.revision}:${digest}]${part}`
        if (existingMessages.has(message)) continue
        await createCommit(main.id, message, chunk, step.author)
        existingMessages.add(message)
      }
    } else {
      if (existingMessages.has(step.message)) continue
      await createCommit(main.id, step.message, triples, step.author)
      existingMessages.add(step.message)
    }
  }

  main = await getBranch(project.id, 'main')
  if (!main?.head_commit_id) {
    throw new Error(`main branch for project ${project.name} has no head commit`)
  }

  // Materialize the project-scoped graph through the real checkout path.
  const checkout = await checkoutCommit(main.id, main.head_commit_id)
  if (checkout.data?.synced !== true) {
    console.warn(
      `WARN: checkout for ${project.name} did not report synced=true; ` +
        'versioning-service may lack ONTOLOGY_SERVICE_URL'
    )
    await materializeOntology(project.id, ontology)
  }

  return main
}

async function ensureFeatureBranch(projectId, mainBranch, spec) {
  if (!spec) return
  let branch = await getBranch(projectId, spec.name)
  if (!branch) {
    branch = await createBranch(projectId, spec.name, mainBranch.id)
  }
  const commits = await listBranchCommits(branch.id)
  if (commits.some((commit) => commit.message === spec.message)) return
  const triples = spec.classes.flatMap(classTriples)
  await createCommit(branch.id, spec.message, triples, 'alice')
}

async function ensureBranchWithCommits(projectId, mainBranch, spec) {
  let branch = await getBranch(projectId, spec.sourceBranch)
  if (!branch) {
    branch = await createBranch(projectId, spec.sourceBranch, mainBranch.id)
  }
  const existing = await listBranchCommits(branch.id)
  const existingMessages = new Set(existing.map((commit) => commit.message))
  for (const step of spec.commits ?? []) {
    if (!step.triples?.length || existingMessages.has(step.message)) continue
    await createCommit(branch.id, step.message, step.triples, step.author ?? spec.author ?? 'alice')
    existingMessages.add(step.message)
  }
  return branch
}

async function listProjectMergeRequests(projectId) {
  const response = await api(
    `/api/v1/projects/${encodeURIComponent(projectId)}/merge_requests?per_page=100`,
    { token: TOKENS.owner }
  )
  return response.data?.items ?? []
}

async function ensureMergeRequestNote(projectId, mr, note) {
  const list = await api(
    `/api/v1/projects/${encodeURIComponent(projectId)}/merge_requests/${mr.iid}/notes`,
    { token: TOKENS.owner }
  )
  const existing = list.data?.comments ?? []
  if (existing.some((item) => item.body === note.body)) return
  const author = AUTHORS[note.author] ?? AUTHORS.owner
  await api(
    `/api/v1/projects/${encodeURIComponent(projectId)}/merge_requests/${mr.iid}/notes`,
    {
      method: 'POST',
      token: TOKENS.owner,
      body: {
        body: note.body,
        author_id: author.id,
        author_name: author.name
      }
    }
  )
}

async function ensureMergeRequest(project, mainBranch, spec) {
  await ensureBranchWithCommits(project.id, mainBranch, spec)
  let mr = (await listProjectMergeRequests(project.id)).find(
    (item) =>
      item.source_branch === spec.sourceBranch &&
      item.target_branch === spec.targetBranch
  )
  if (!mr) {
    const author = AUTHORS[spec.author] ?? AUTHORS.owner
    const response = await api(
      `/api/v1/projects/${encodeURIComponent(project.id)}/merge_requests`,
      {
        method: 'POST',
        token: TOKENS.owner,
        body: {
          source_branch: spec.sourceBranch,
          target_branch: spec.targetBranch,
          title: spec.title,
          description: spec.description ?? '',
          author_id: author.id,
          author_name: author.name
        }
      }
    )
    mr = response.data
    console.log(`[seed] MR !${mr.iid} ${project.name}: ${spec.title}`)
  }

  for (const note of spec.notes ?? []) {
    await ensureMergeRequestNote(project.id, mr, note)
  }

  if (spec.approval) {
    const approvals = await api(
      `/api/v1/projects/${encodeURIComponent(project.id)}/merge_requests/${mr.iid}/approvals`,
      { token: TOKENS.owner }
    )
    const list = approvals.data?.items ?? approvals.data ?? []
    if (!Array.isArray(list) || list.length === 0) {
      await api(
        `/api/v1/projects/${encodeURIComponent(project.id)}/merge_requests/${mr.iid}/approve`,
        { method: 'POST', token: TOKENS[spec.approval] ?? TOKENS.owner }
      )
    }
  }

  if (spec.state === 'merged' && mr.state !== 'merged') {
    const author = AUTHORS[spec.author] ?? AUTHORS.owner
    const merged = await api(
      `/api/v1/projects/${encodeURIComponent(project.id)}/merge_requests/${mr.iid}/merge`,
      {
        method: 'PUT',
        token: TOKENS.owner,
        body: { author_id: author.id, author_name: author.name }
      }
    )
    mr = merged.data
  } else if (spec.state === 'closed' && mr.state !== 'closed') {
    const closed = await api(
      `/api/v1/projects/${encodeURIComponent(project.id)}/merge_requests/${mr.iid}`,
      {
        method: 'PUT',
        token: TOKENS.owner,
        body: { state_event: 'close' }
      }
    )
    mr = closed.data
  }

  return mr
}

async function seedMergeRequests(project, mainBranch, definitions) {
  const result = []
  for (const spec of definitions ?? []) {
    result.push(await ensureMergeRequest(project, mainBranch, spec))
  }
  return result
}

// ── Social / query / validation / agent / MCP seeding ───────────────────

// Author profile -> VEDO Demos project keys (KI-049). Links are registered
// with the real project/ontology UUIDs resolved at seed time, never demo-* IDs.
const AUTHOR_ONTOLOGY_LINKS = {
  alice: ['uo', 'qudt'],
  bob: ['po', 'brick'],
  'user-123': ['envo', 'uo', 'po', 'qudt', 'brick']
}

async function seedAuthorOntologies(projectByKey) {
  let registered = 0
  for (const [handle, projectKeys] of Object.entries(AUTHOR_ONTOLOGY_LINKS)) {
    for (const projectKey of projectKeys) {
      const project = projectByKey.get(projectKey)
      if (!project) {
        logStep({
          step: 'author_ontology',
          handle,
          projectKey,
          projectId: '',
          ontologyId: '',
          outcome: 'skipped_missing_project'
        })
        continue
      }
      try {
        const response = await api(`/api/v1/authors/${encodeURIComponent(handle)}/ontologies`, {
          method: 'PUT',
          token: TOKENS.owner,
          body: {
            project_id: project.projectId,
            ontology_id: project.ontologyId,
            name: project.name,
            description: project.description,
            visibility: 'public',
            release_count: 1
          }
        })
        registered += 1
        logStep({
          step: 'author_ontology',
          handle,
          projectKey,
          projectId: project.projectId,
          ontologyId: project.ontologyId,
          outcome: `linked_${response.status}`
        })
      } catch (error) {
        logStep({
          step: 'author_ontology',
          handle,
          projectKey,
          projectId: project.projectId,
          ontologyId: project.ontologyId,
          outcome: 'error',
          error: String(error?.message ?? error)
        })
        throw new Error(
          `failed to link author ${handle} to project ${project.projectId} / ontology ${project.ontologyId}: ${error?.message ?? error}`
        )
      }
    }
  }
  return registered
}

async function seedStars(project, authorKeys) {
  for (const authorKey of authorKeys ?? []) {
    await api(`/api/v1/projects/${encodeURIComponent(project.id)}/star`, {
      method: 'POST',
      token: TOKENS[authorKey] ?? TOKENS.owner
    })
  }
  const state = await api(`/api/v1/projects/${encodeURIComponent(project.id)}/star`, {
    token: TOKENS.owner
  })
  return Number(state.data?.count ?? 0)
}

async function seedIssues(project, definitions) {
  if (!definitions?.length) return 0
  const endpoint = `/api/v1/projects/${encodeURIComponent(project.id)}/issues`
  const list = await api(endpoint, { token: TOKENS.owner })
  const existing = list.data?.issues ?? []
  for (const def of definitions) {
    if (existing.some((issue) => issue.title === def.title)) continue
    await api(endpoint, {
      method: 'POST',
      token: TOKENS[def.author] ?? TOKENS.owner,
      body: {
        title: def.title,
        body: def.body,
        template_id: def.templateId ?? 'question'
      }
    })
  }
  const final = await api(endpoint, { token: TOKENS.owner })
  return (final.data?.issues ?? []).length
}

async function seedSavedQueries(project, definitions) {
  if (!definitions?.length) return 0
  const endpoint = `/api/v1/projects/${encodeURIComponent(project.id)}/saved_queries`
  const list = await api(endpoint, { token: TOKENS.owner })
  const existing = list.data?.queries ?? []
  for (const def of definitions) {
    if (existing.some((query) => query.name === def.name)) continue
    await api(endpoint, {
      method: 'POST',
      token: TOKENS.owner,
      body: {
        name: def.name,
        dialect: def.dialect ?? 'sparql',
        query_text: def.queryText,
        visibility: def.visibility ?? 'project',
        tags: def.tags ?? []
      }
    })
  }
  const final = await api(endpoint, { token: TOKENS.owner })
  return (final.data?.queries ?? []).length
}

async function seedPolicy(project) {
  const endpoint = `/api/v1/projects/${encodeURIComponent(project.id)}/policies`
  const current = await api(endpoint, { token: TOKENS.owner })
  const existing = current.data?.data ?? []
  if (existing.length > 0) return existing.length

  await api(endpoint, {
    method: 'POST',
    token: TOKENS.owner,
    body: {
      pattern: { type: 'uri_prefix', value: 'ex:confidential/' },
      right: 'read'
    },
    allow: [409]
  })
  const after = await api(endpoint, { token: TOKENS.owner })
  return (after.data?.data ?? []).length
}

async function seedValidationHistory(project, main) {
  const historyPath = `/api/v1/projects/${encodeURIComponent(project.id)}/repository/validation/history`
  const current = await api(historyPath, { token: TOKENS.owner })
  const existing = current.data?.data?.items ?? []
  if (existing.length > 0) return existing.length

  const headers = {}
  if (main?.head_commit_id) headers['X-Commit-Id'] = main.head_commit_id
  const run = await api(
    `/api/v1/projects/${encodeURIComponent(project.id)}/repository/validate`,
    {
      method: 'POST',
      token: TOKENS.owner,
      headers,
      body: {},
      allow: [404, 503]
    }
  )
  if (run.status !== 200) {
    console.warn(`WARN: validation for ${project.name} skipped (HTTP ${run.status})`)
    return 0
  }
  const after = await api(historyPath, { token: TOKENS.owner })
  return (after.data?.data?.items ?? []).length
}

async function seedAgentSandbox(project, main, proposals, ontology) {
  const base = `/api/v1/projects/${encodeURIComponent(project.id)}/agent`
  const list = await api(`${base}/sandboxes`, { token: TOKENS.owner })
  let sandbox = (list.data?.sandboxes ?? []).find((item) => item.name === 'review-assistant')
  if (!sandbox) {
    const created = await api(`${base}/sandboxes`, {
      method: 'POST',
      token: TOKENS.owner,
      body: {
        name: 'review-assistant',
        client_id: 'ontology-bot',
        base_commit_id: main?.head_commit_id ?? ''
      }
    })
    sandbox = created.data
  }

  let detail = (
    await api(`${base}/sandboxes/${encodeURIComponent(sandbox.id)}`, {
      token: TOKENS.owner
    })
  ).data
  let existing = detail?.proposals ?? []
  const classIds = new Set((ontology?.classes ?? []).map((cls) => cls.id))
  const fallbackClassId = ontology?.classes?.[0]?.id ?? ''
  for (const def of proposals ?? []) {
    const payload = { ...def.payload }
    if (def.entityType === 'individual' && !classIds.has(payload.class_id)) {
      if (!fallbackClassId) continue
      payload.class_id = fallbackClassId
    }
    const marker = payload.id ?? payload.label
    const present = existing.some((proposal) => {
      const proposalMarker = proposal.payload?.id ?? proposal.payload?.label
      return proposal.entity_type === def.entityType && proposalMarker === marker
    })
    if (present) continue
    await api(`${base}/sandboxes/${encodeURIComponent(sandbox.id)}/proposals`, {
      method: 'POST',
      token: TOKENS.owner,
      body: { entity_type: def.entityType, payload },
      // Re-runs: the entity may already exist from a persisted, accepted
      // proposal — treat 409 already-exists as idempotent success.
      allow: [409]
    })
  }

  detail = (
    await api(`${base}/sandboxes/${encodeURIComponent(sandbox.id)}`, {
      token: TOKENS.owner
    })
  ).data
  const drafts = (detail?.proposals ?? []).filter((proposal) => proposal.status === 'draft')
  if (drafts.length > 0) {
    await api(`${base}/sandboxes/${encodeURIComponent(sandbox.id)}/gate`, {
      method: 'POST',
      token: TOKENS.owner,
      allow: [422]
    })
    detail = (
      await api(`${base}/sandboxes/${encodeURIComponent(sandbox.id)}`, {
        token: TOKENS.owner
      })
    ).data
  }

  const allProposals = detail?.proposals ?? []
  if (!allProposals.some((proposal) => proposal.status === 'accepted')) {
    const ready = allProposals.find(
      (proposal) => proposal.status === 'merged' || proposal.status === 'gate_passed'
    )
    if (ready) {
      await api(
        `${base}/sandboxes/${encodeURIComponent(sandbox.id)}/proposals/${encodeURIComponent(ready.id)}/accept`,
        { method: 'POST', token: TOKENS.owner, allow: [409] }
      )
      detail = (
        await api(`${base}/sandboxes/${encodeURIComponent(sandbox.id)}`, {
          token: TOKENS.owner
        })
      ).data
    }
  }

  const audit = await api(`${base}/audit`, { token: TOKENS.owner })
  return {
    sandboxId: sandbox.id,
    proposals: (detail?.proposals ?? []).length,
    auditEntries: (audit.data?.entries ?? []).length
  }
}

async function seedMcpAudit(project) {
  if (!MCP_URL) {
    console.warn('WARN: MCP_SERVER_URL is not set; skipped MCP audit seed')
    return 0
  }
  const current = await rawRequest('GET', `${MCP_URL}/audit/logs?limit=1`, { retry: false })
  if (Number(current.data?.total ?? 0) > 0) return Number(current.data.total)

  const calls = [
    { name: 'list_groups', arguments: {} },
    { name: 'list_projects', arguments: {} },
    {
      name: 'list_classes',
      arguments: { project_id: project.id, branch: 'main' }
    },
    {
      name: 'check_proposal',
      arguments: {
        project_id: project.id,
        entity_type: 'class',
        payload: { id: 'AgentDraft', label: 'Agent draft' }
      }
    },
    {
      name: 'run_sparql_readonly',
      arguments: {
        project_id: project.id,
        query: 'DELETE WHERE { ?s ?p ?o }'
      }
    }
  ]
  for (const [index, call] of calls.entries()) {
    await rawRequest('POST', `${MCP_URL}/mcp`, {
      token: TOKENS.owner,
      headers: { 'X-Trace-Id': `seed-mcp-${index}` },
      body: {
        jsonrpc: '2.0',
        id: `seed-${index}`,
        method: 'tools/call',
        params: call
      },
      retry: false,
      allow: [200]
    })
  }
  const final = await rawRequest('GET', `${MCP_URL}/audit/logs`, { retry: false })
  return Number(final.data?.total ?? 0)
}

async function materializeOntology(ontologyId, ontology) {
  if (!ONTOLOGY_URL) {
    console.warn(
      `WARN: ONTOLOGY_SERVICE_URL is not set; skipped direct materialization for ${ontologyId}`
    )
    return
  }
  const triples = ontologyMaterializedTriples(ontology)
  await rawRequest(
    'POST',
    `${ONTOLOGY_URL}/api/v1/internal/ontologies/${encodeURIComponent(ontologyId)}/state`,
    { body: { ontology_id: ontologyId, triples } }
  )
}

// ── Comments ─────────────────────────────────────────────────────────────

function flattenComments(list, out = []) {
  for (const comment of list ?? []) {
    out.push(comment)
    if (Array.isArray(comment.replies)) flattenComments(comment.replies, out)
  }
  return out
}

async function fetchEntityComments(ontologyKey, entityId) {
  const response = await api(
    `/api/v1/ontologies/${encodeURIComponent(ontologyKey)}/comments?entity_id=${encodeURIComponent(entityId)}&page_size=100`,
    { token: TOKENS.owner }
  )
  return flattenComments(response.data?.comments ?? [])
}

async function ensureThread(ontologyKey, entityId, entityType, thread, cache) {
  const cacheKey = `${ontologyKey}|${entityId}`
  if (!cache.has(cacheKey)) {
    cache.set(cacheKey, await fetchEntityComments(ontologyKey, entityId))
  }
  let known = cache.get(cacheKey)
  const findComment = (body, parentId = null) =>
    known.find((comment) => {
      const commentParent = comment.parent_comment_id ?? comment.parentCommentId ?? null
      return comment.body === body && (parentId ? commentParent === parentId : true)
    })

  let root = known.find(
    (comment) =>
      comment.body === thread.body &&
      !(comment.parent_comment_id ?? comment.parentCommentId)
  )
  if (!root) {
    const response = await api(
      `/api/v1/ontologies/${encodeURIComponent(ontologyKey)}/comments`,
      {
        method: 'POST',
        token: TOKENS[thread.author],
        body: { entity_id: entityId, entity_type: entityType, body: thread.body }
      }
    )
    root = response.data
    known.push(root)
    cache.set(cacheKey, known)
  }

  for (const reply of thread.replies ?? []) {
    if (findComment(reply.body, root.id)) continue
    const response = await api(
      `/api/v1/ontologies/${encodeURIComponent(ontologyKey)}/comments`,
      {
        method: 'POST',
        token: TOKENS[reply.author],
        body: {
          entity_id: entityId,
          entity_type: entityType,
          body: reply.body,
          parent_id: root.id
        }
      }
    )
    known.push(response.data)
    cache.set(cacheKey, known)
  }
}

async function seedComments(project, commentDefinitions) {
  if (!commentDefinitions?.length) return

  // Comments are stored once under the canonical ontology id. The gateway
  // resolves project.id queries to the same canonical scope (KI-048).
  const canonicalId = project.ontology_id || project.id
  const cache = new Map()
  for (const definition of commentDefinitions) {
    for (const thread of definition.threads ?? []) {
      await ensureThread(
        canonicalId,
        definition.entityId,
        definition.entityType,
        thread,
        cache
      )
    }
  }
}

function countDefinitionComments(definitions) {
  let total = 0
  for (const definition of definitions ?? []) {
    for (const thread of definition.threads ?? []) {
      total += 1 + (thread.replies?.length ?? 0)
    }
  }
  return total
}

function commentParentId(comment) {
  return comment.parent_comment_id ?? comment.parentCommentId ?? null
}

function assertUniqueThreads(project, definition, comments, sourceLabel) {
  for (const thread of definition.threads ?? []) {
    const roots = comments.filter(
      (comment) => comment.body === thread.body && !commentParentId(comment)
    )
    if (roots.length !== 1) {
      throw new Error(
        `verification failed for ${project.name} (${sourceLabel}): expected 1 root comment for "${thread.body.slice(0, 40)}", got ${roots.length}`
      )
    }
    const root = roots[0]
    for (const reply of thread.replies ?? []) {
      const matches = comments.filter(
        (comment) => comment.body === reply.body && commentParentId(comment) === root.id
      )
      if (matches.length !== 1) {
        throw new Error(
          `verification failed for ${project.name} (${sourceLabel}): expected 1 reply for "${reply.body.slice(0, 40)}", got ${matches.length}`
        )
      }
    }
  }
}

// ── Releases ─────────────────────────────────────────────────────────────

async function ensureRelease(project, headCommitId) {
  if (!headCommitId) return
  const tag = 'v1.0.0'
  const list = await api(`/api/v1/projects/${encodeURIComponent(project.id)}/releases`, {
    token: TOKENS.owner,
    allow: [404]
  })
  const releases = list.data?.releases ?? []
  if (releases.some((release) => (release.tag_name ?? release.tagName) === tag)) return

  await api(`/api/v1/projects/${encodeURIComponent(project.id)}/releases`, {
    method: 'POST',
    token: TOKENS.owner,
    body: {
      tag_name: tag,
      name: 'Initial release',
      description: 'Seeded development release',
      commit_id: headCommitId,
      visibility: String(project.visibility ?? 'Private').toLowerCase() === 'public' ? 'public' : 'private',
      changelog: ['Initial seeded ontology']
    }
  })
}

// ── Verification ─────────────────────────────────────────────────────────

async function verifyProject(project, ontology) {
  const classesResponse = await api(
    `/api/v1/ontologies/${encodeURIComponent(project.id)}/classes?per_page=100`,
    { token: TOKENS.owner }
  )
  const classCount = Number(classesResponse.data?.total ?? classesResponse.data?.items?.length ?? 0)
  if (classCount < ontology.classes.length) {
    throw new Error(
      `verification failed for ${project.name}: expected >= ${ontology.classes.length} classes for project id, got ${classCount}`
    )
  }

  if (project.ontology_id && project.ontology_id !== project.id) {
    const aliasResponse = await api(
      `/api/v1/ontologies/${encodeURIComponent(project.ontology_id)}/classes?per_page=100`,
      { token: TOKENS.owner }
    )
    const aliasCount = Number(aliasResponse.data?.total ?? aliasResponse.data?.items?.length ?? 0)
    if (aliasCount < ontology.classes.length) {
      throw new Error(
        `verification failed for ${project.name}: expected >= ${ontology.classes.length} classes for ontology id, got ${aliasCount}`
      )
    }
  }

  const branches = await api(
    `/api/v1/projects/${encodeURIComponent(project.id)}/repository/branches`,
    { token: TOKENS.owner }
  )
  const branchItems = branches.data?.items ?? []
  if (!branchItems.some((branch) => branch.name === 'main')) {
    throw new Error(`verification failed for ${project.name}: main branch missing`)
  }

  const commits = await api(
    `/api/v1/projects/${encodeURIComponent(project.id)}/repository/commits?per_page=100`,
    { token: TOKENS.owner }
  )
  if ((commits.data?.items ?? []).length === 0) {
    throw new Error(`verification failed for ${project.name}: commits missing`)
  }

  const graphql = await api('/api/v1/graphql', {
    method: 'POST',
    token: TOKENS.owner,
    body: {
      query:
        'query ClassTree($ontologyId: String!) { classTree(ontologyId: $ontologyId) { id label } }',
      variables: { ontologyId: project.id }
    }
  })
  const roots = graphql.data?.data?.classTree ?? []
  if (roots.length === 0) {
    throw new Error(`verification failed for ${project.name}: GraphQL classTree is empty`)
  }

  return { classCount, rootCount: roots.length }
}

async function verifyComments(project, definitions) {
  if (!definitions?.length) return 0

  const canonicalId = project.ontology_id || project.id
  const scopeKeys = [...new Set([canonicalId, project.id].filter(Boolean))]
  let verifiedCount = 0

  for (const definition of definitions) {
    const fetched = []
    for (const key of scopeKeys) {
      const comments = await fetchEntityComments(key, definition.entityId)
      if (comments.length === 0) {
        throw new Error(
          `verification failed for ${project.name}: comments for ${definition.entityId} are empty via ${key}`
        )
      }
      assertUniqueThreads(project, definition, comments, key)
      fetched.push({ key, comments })
    }

    // Project id and ontology id must resolve to the exact same logical set.
    const baseline = fetched[0]
    const baselineIds = baseline.comments.map((comment) => comment.id).sort()
    for (const other of fetched.slice(1)) {
      const otherIds = other.comments.map((comment) => comment.id).sort()
      const same =
        baselineIds.length === otherIds.length &&
        baselineIds.every((id, index) => id === otherIds[index])
      if (!same) {
        throw new Error(
          `verification failed for ${project.name}: comments for ${definition.entityId} differ between ${baseline.key} and ${other.key}`
        )
      }
    }
    verifiedCount += countDefinitionComments([definition])
  }

  return verifiedCount
}

// ── Main ─────────────────────────────────────────────────────────────────

async function main() {
  logStep({ step: 'start', projectKey: 'all', projectId: '', ontologyId: '', outcome: 'starting', baseUrl: BASE_URL })
  console.log(`[seed] API Gateway: ${BASE_URL}`)
  await waitForGateway()

  const groupIds = {}
  for (const group of GROUPS) {
    const parentId = group.parent ? groupIds[group.parent] : null
    const created = await ensureGroup(group, parentId)
    groupIds[group.key] = created.id
    console.log(`[seed] group ${group.name}: ${created.id}`)
  }

  const removedLegacyDemos = await removeLegacyDemoProjects(groupIds.demos)
  logStep({
    step: 'project.cleanup',
    projectKey: 'all',
    projectId: '',
    ontologyId: '',
    outcome: 'done',
    removed: removedLegacyDemos
  })

  const summary = []
  const projectByKey = new Map()

  async function seedProject(def, ontology, members) {
    const groupId = groupIds[def.group]
    if (!groupId) throw new Error(`group "${def.group}" was not seeded`)
    const project = await ensureProject(def, groupId)
    if (!project?.id || !project?.ontology_id) {
      throw new Error(`project ${def.name} is missing id/ontology_id in response`)
    }
    logStep({
      step: 'project',
      projectKey: def.key,
      projectId: project.id,
      ontologyId: project.ontology_id,
      outcome: 'ensured'
    })

    for (const member of members ?? []) {
      await ensureMember(project.id, member.userId, member.role)
    }

    const main = await ensureMainHistory(project, ontology)
    if (def.key === 'default') {
      await ensureFeatureBranch(project.id, main, FEATURE_BRANCHES.default)
    }

    await materializeOntology(project.id, ontology)
    if (project.ontology_id && project.ontology_id !== project.id) {
      await materializeOntology(project.ontology_id, ontology)
    }

    await seedComments(project, COMMENTS[def.key] ?? [])
    await ensureRelease(project, main.head_commit_id)
    const mergeRequests = await seedMergeRequests(
      project,
      main,
      MERGE_REQUESTS[def.key] ?? []
    )

    const stars = await seedStars(project, STARS[def.key] ?? STARS.demos)
    const issues = await seedIssues(project, ISSUES[def.key] ?? [])
    const savedQueries = await seedSavedQueries(project, SAVED_QUERIES[def.key] ?? [])
    const policies = await seedPolicy(project)
    const validationRuns = await seedValidationHistory(project, main)
    const agent = await seedAgentSandbox(project, main, AGENT_PROPOSALS, ontology)

    const verified = await verifyProject(project, ontology)
    const commentDefinitions = COMMENTS[def.key] ?? []
    const commentCount = commentDefinitions.length > 0
      ? await verifyComments(project, commentDefinitions)
      : 0
    logStep({
      step: 'project.verify',
      projectKey: def.key,
      projectId: project.id,
      ontologyId: project.ontology_id,
      outcome: 'verified',
      classes: verified.classCount,
      roots: verified.rootCount
    })
    projectByKey.set(def.key, {
      projectId: project.id,
      ontologyId: project.ontology_id,
      name: def.name,
      description: def.description ?? ''
    })
    summary.push({
      name: def.name,
      projectId: project.id,
      ontologyId: project.ontology_id,
      classes: verified.classCount,
      roots: verified.rootCount,
      comments: commentCount,
      mergeRequests: mergeRequests.length,
      stars,
      issues,
      savedQueries,
      policies,
      validationRuns,
      agentProposals: agent.proposals,
      agentAudit: agent.auditEntries
    })
  }

  await seedProject(DEFAULT_PROJECT, DEFAULT_PROJECT.ontology, MEMBERS.default)
  await seedProject(DEV_PROJECT, DEV_PROJECT.ontology, MEMBERS.default)

  for (const demo of DEMO_PROJECTS) {
    const ontology = loadDemoOntology(demo)
    console.log(
      `[seed] ${demo.name} ontology: ${ontology.classes.length} classes, ` +
        `${ontology.properties.length} properties, ${ontology.individuals.length} individuals`
    )
    await seedProject(demo, ontology, MEMBERS.demo ?? MEMBERS.demos)
  }

  const authorOntologyLinks = await seedAuthorOntologies(projectByKey)
  logStep({
    step: 'author_ontologies',
    projectKey: 'all',
    projectId: '',
    ontologyId: '',
    outcome: 'seeded',
    links: authorOntologyLinks
  })

  const expectedCommentTotal = summary.reduce((sum, item) => sum + item.comments, 0)
  let totalComments = null
  try {
    const countResponse = await api('/api/v1/comments/count', { token: TOKENS.owner })
    totalComments = Number(countResponse.data?.total ?? countResponse.data?.count ?? 0)
    logStep({
      step: 'comments.count',
      projectKey: 'all',
      projectId: '',
      ontologyId: '',
      outcome: totalComments === expectedCommentTotal ? 'ok' : 'mismatch',
      total: totalComments,
      expected: expectedCommentTotal
    })
    if (totalComments !== expectedCommentTotal) {
      console.warn(
        `WARN: GET /api/v1/comments/count returned ${totalComments}, expected ${expectedCommentTotal} seeded comments; ` +
          'run ensure-dbs.sh cleanup or remove comments outside the seed data.'
      )
    }
  } catch (error) {
    console.warn(`WARN: comment count verification skipped (${error?.message ?? error})`)
  }

  let mcpAudit = 0
  if (summary.length > 0) {
    try {
      mcpAudit = await seedMcpAudit({ id: summary[0].projectId })
    } catch (error) {
      console.warn(`WARN: MCP audit seed skipped (${error?.message ?? error})`)
    }
  }

  console.log('\n[seed] done:')
  for (const item of summary) {
    console.log(
      `  - ${item.name}: project=${item.projectId} ontology=${item.ontologyId} ` +
        `classes=${item.classes} roots=${item.roots} comments=${item.comments} ` +
        `merge_requests=${item.mergeRequests} stars=${item.stars} issues=${item.issues} ` +
        `saved_queries=${item.savedQueries} policies=${item.policies} validation=${item.validationRuns} ` +
        `agent_proposals=${item.agentProposals} agent_audit=${item.agentAudit}`
    )
  }
  logStep({ step: 'mcp_audit', projectKey: 'all', projectId: '', ontologyId: '', outcome: 'seeded', records: mcpAudit })
  logStep({
    step: 'complete',
    projectKey: 'all',
    projectId: '',
    ontologyId: '',
    outcome: 'ok',
    projects: summary.length,
    author_ontology_links: authorOntologyLinks,
    comments: totalComments ?? expectedCommentTotal
  })
  console.log(`[seed] MCP audit records: ${mcpAudit}`)
  console.log(
    '\n[seed] seeded default ontology, demo projects, commits, comments, releases, merge requests, ' +
      'stars, issues, saved queries, policies, validation history, agent sandboxes, MCP audit ' +
      `and ${authorOntologyLinks} author ontology links.`
  )
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    logStep({ step: 'failed', projectKey: '', projectId: '', ontologyId: '', outcome: 'error', error: String(error?.message ?? error) })
    console.error(`[seed] FAILED: ${error?.stack ?? error}`)
    process.exitCode = 1
  })
}
