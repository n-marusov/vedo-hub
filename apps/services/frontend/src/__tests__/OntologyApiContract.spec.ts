// Validates: specs/known-issues.md KI-069
// Validates: specs/known-issues.md KI-072
// Validates: specs/known-issues.md KI-098
import type * as HttpModule from '@/api/http'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { apiRequestMock, apiPutMock, apiRequestRawMock } = vi.hoisted(() => ({
  apiRequestMock: vi.fn(),
  apiPutMock: vi.fn(),
  apiRequestRawMock: vi.fn()
}))

vi.mock('@/api/http', async (importOriginal) => {
  const actual = await importOriginal<typeof HttpModule>()
  return {
    ...actual,
    apiRequest: apiRequestMock,
    api: {
      put: apiPutMock,
      request: apiRequestRawMock
    }
  }
})

import { deleteIndividual, updateIndividual } from '@/api/abox'
import { createAnnotation } from '@/api/annotations'
import { mapApiError } from '@/api/errors'
import {
  createClass,
  createIndividual,
  createProperty,
  deleteClass,
  deleteProperty,
  getProperty,
  listProperties,
  precheckClassMove,
  updateClass,
  updateProperty
} from '@/api/ontology'

describe('ontology API contract', () => {
  beforeEach(() => {
    apiRequestMock.mockReset()
    apiPutMock.mockReset()
    apiRequestRawMock.mockReset()
    apiRequestMock.mockResolvedValue({})
    apiPutMock.mockResolvedValue({ data: { id: 'ind-1' } })
    apiRequestRawMock.mockResolvedValue({ data: { deleted: true } })
  })

  it('should send the exact CreateClassRequest schema when creating a class', async () => {
    await createClass({
      ontologyId: 'ont-1',
      id: 'Person',
      label: 'Person',
      comment: 'A person',
      parents: ['Agent']
    })

    const [module, op, config] = apiRequestMock.mock.calls[0]
    expect(module).toBe('ontology')
    expect(op).toBe('createClass')
    expect(config.url).toBe('/ontologies/ont-1/classes')
    expect(config.data).toEqual({
      id: 'Person',
      label: 'Person',
      comment: 'A person',
      parents: ['Agent']
    })
    expect(config.data).not.toHaveProperty('annotations')
    expect(config.headers['Idempotency-Key']).toBeTruthy()
  })

  it('should send snake_case property fields when creating a property', async () => {
    await createProperty({
      ontologyId: 'ont-1',
      id: 'hasName',
      label: 'has name',
      propertyType: 'datatype',
      domains: ['Person'],
      ranges: ['string'],
      xsdType: 'string'
    })

    const [, , config] = apiRequestMock.mock.calls[0]
    expect(config.url).toBe('/ontologies/ont-1/properties')
    expect(config.data).toEqual({
      id: 'hasName',
      label: 'has name',
      comment: undefined,
      property_type: 'datatype',
      domains: ['Person'],
      ranges: ['string'],
      xsd_type: 'string'
    })
  })

  it('should send literal/reference value arrays when creating an individual', async () => {
    await createIndividual({
      ontologyId: 'ont-1',
      label: 'John Doe',
      classId: 'Person',
      literalValues: [{ propertyId: 'name', value: 'John Doe', xsdType: 'string' }],
      referenceValues: [{ propertyId: 'worksAt', targetId: 'Acme' }]
    })

    const [, , config] = apiRequestMock.mock.calls[0]
    expect(config.url).toBe('/ontologies/ont-1/individuals')
    expect(config.data).toEqual({
      id: undefined,
      label: 'John Doe',
      comment: undefined,
      class_id: 'Person',
      literal_values: [{ property_id: 'name', value: 'John Doe', xsd_type: 'string' }],
      reference_values: [{ property_id: 'worksAt', target_id: 'Acme' }]
    })
  })

  it('should update and delete classes with ref/idempotency contract', async () => {
    await updateClass({
      ontologyId: 'ont-1',
      classId: 'Person',
      label: 'Human',
      comment: 'Updated',
      parents: ['Agent'],
      ref: 'main',
      precheck: true
    })
    const [module, op, config] = apiRequestMock.mock.calls[0]
    expect(module).toBe('ontology')
    expect(op).toBe('updateClass')
    expect(config.method).toBe('PUT')
    expect(config.url).toBe('/ontologies/ont-1/classes/Person?ref=main&precheck=true')
    expect(config.data).toEqual({ label: 'Human', comment: 'Updated', parents: ['Agent'] })

    await deleteClass({ ontologyId: 'ont-1', classId: 'Person', ref: 'main' })
    const [, , deleteConfig] = apiRequestMock.mock.calls[1]
    expect(deleteConfig.method).toBe('DELETE')
    expect(deleteConfig.url).toBe('/ontologies/ont-1/classes/Person?ref=main')
    expect(deleteConfig.headers['Idempotency-Key']).toBeTruthy()
  })

  it('should precheck class moves and map conflict details', async () => {
    apiRequestMock.mockResolvedValueOnce({
      class_id: 'Dog',
      new_parents: ['Animal'],
      lost_properties: ['hasFur']
    })
    const result = await precheckClassMove({
      ontologyId: 'ont-1',
      classId: 'Dog',
      label: 'Dog',
      parents: ['Animal'],
      ref: 'main'
    })
    const [module, op, config] = apiRequestMock.mock.calls[0]
    expect(module).toBe('ontology')
    expect(op).toBe('precheckClassMove')
    expect(config.method).toBe('PUT')
    expect(config.url).toBe('/ontologies/ont-1/classes/Dog?ref=main&precheck=true')
    expect(config.data).toEqual({ label: 'Dog', comment: undefined, parents: ['Animal'] })
    expect(result).toEqual({
      classId: 'Dog',
      newParents: ['Animal'],
      lostProperties: ['hasFur']
    })

    const cycleError = mapApiError({
      isAxiosError: true,
      response: {
        status: 409,
        data: {
          error: 'ONT-CLASS-CYCLE',
          detail: 'cycle',
          details: { cycle_path: ['A', 'B', 'A'] }
        }
      }
    })
    expect(cycleError.domainCode).toBe('ONT-CLASS-CYCLE')
    expect(cycleError.details).toEqual({ cycle_path: ['A', 'B', 'A'] })
  })

  it('should update and delete properties with snake_case payloads', async () => {
    await updateProperty({
      ontologyId: 'ont-1',
      propertyId: 'hasName',
      label: 'name',
      domains: ['Person'],
      ranges: ['string'],
      xsdType: 'string',
      characteristics: { functional: true, inverse_functional: false },
      annotations: [{ property_iri: 'skos:note', value: 'kept' }]
    })
    const [, , config] = apiRequestMock.mock.calls[0]
    expect(config.method).toBe('PUT')
    expect(config.url).toBe('/ontologies/ont-1/properties/hasName')
    expect(config.data).toEqual({
      label: 'name',
      comment: undefined,
      domains: ['Person'],
      ranges: ['string'],
      xsd_type: 'string',
      characteristics: { functional: true, inverse_functional: false },
      annotations: [{ property_iri: 'skos:note', value: 'kept' }]
    })

    await deleteProperty({ ontologyId: 'ont-1', propertyId: 'hasName' })
    const [, , deleteConfig] = apiRequestMock.mock.calls[1]
    expect(deleteConfig.method).toBe('DELETE')
    expect(deleteConfig.url).toBe('/ontologies/ont-1/properties/hasName')
    expect(deleteConfig.headers['Idempotency-Key']).toBeTruthy()
  })

  it('should list and get properties with domain metadata for the inspector', async () => {
    apiRequestMock.mockResolvedValueOnce({
      items: [
        {
          id: 'hasName',
          label: 'has name',
          property_type: 'datatype',
          xsd_type: 'string',
          domains: ['Person']
        }
      ],
      total: 1
    })
    const list = await listProperties('ont-1')
    const [module, op, config] = apiRequestMock.mock.calls[0]
    expect(module).toBe('ontology')
    expect(op).toBe('listProperties')
    expect(config.method).toBe('GET')
    expect(config.url).toBe('/ontologies/ont-1/properties?page=0&per_page=100')
    expect(list.items).toEqual([
      {
        id: 'hasName',
        label: 'has name',
        propertyType: 'datatype',
        xsdType: 'string',
        domains: ['Person'],
        ranges: []
      }
    ])

    apiRequestMock.mockResolvedValueOnce({
      id: 'hasName',
      label: 'has name',
      comment: 'kept comment',
      property_type: 'datatype',
      domains: ['Person'],
      ranges: [],
      xsd_type: 'string',
      characteristics: { functional: true },
      annotations: [{ property_iri: 'skos:note', value: 'kept' }]
    })
    const detail = await getProperty('ont-1', 'hasName', 'main')
    const [, detailOp, detailConfig] = apiRequestMock.mock.calls[1]
    expect(detailOp).toBe('getProperty')
    expect(detailConfig.method).toBe('GET')
    expect(detailConfig.url).toBe('/ontologies/ont-1/properties/hasName?ref=main')
    expect(detail.characteristics.functional).toBe(true)
    expect(detail.annotations).toEqual([{ property_iri: 'skos:note', value: 'kept' }])
  })

  it('should create annotations with target_id/property_iri/value', async () => {
    await createAnnotation({
      ontologyId: 'ont-1',
      targetId: 'Person',
      propertyIri: 'rdfs:label',
      value: 'Person label'
    })

    const [module, op, config] = apiRequestMock.mock.calls[0]
    expect(module).toBe('annotations')
    expect(op).toBe('create')
    expect(config.url).toBe('/ontologies/ont-1/annotations')
    expect(config.data).toEqual({
      target_id: 'Person',
      property_iri: 'rdfs:label',
      value: 'Person label'
    })
    expect(config.headers['Idempotency-Key']).toBeTruthy()
  })

  it('should update and delete individuals through the single abox client', async () => {
    await updateIndividual(
      'proj-1',
      'ind-1',
      {
        label: 'John',
        addLiterals: [{ propertyId: 'name', value: 'John', xsdType: 'string' }],
        addReferences: [{ propertyId: 'worksAt', targetId: 'Acme' }],
        removeLiteralIds: ['lit-1'],
        removeReferenceIds: ['ref-1']
      },
      'main'
    )
    const [url, body, config] = apiPutMock.mock.calls[0]
    expect(url).toBe('/projects/proj-1/abox/individuals/ind-1')
    expect(body).toEqual({
      label: 'John',
      comment: undefined,
      add_literals: [{ property_id: 'name', value: 'John', xsd_type: 'string' }],
      add_references: [{ property_id: 'worksAt', target_id: 'Acme' }],
      remove_literal_ids: ['lit-1'],
      remove_reference_ids: ['ref-1']
    })
    expect(config.params).toEqual({ ref: 'main' })
    expect(config.headers['Idempotency-Key']).toBeTruthy()

    await deleteIndividual('proj-1', 'ind-1', 'main')
    const [deleteConfig] = apiRequestRawMock.mock.calls[0]
    expect(deleteConfig.method).toBe('DELETE')
    expect(deleteConfig.url).toBe('/projects/proj-1/abox/individuals/ind-1')
    expect(deleteConfig.headers['Idempotency-Key']).toBeTruthy()
  })
})
