// Validates: specs/known-issues.md KI-069, KI-072, KI-073, KI-098
// Validates: US-editor.classes.edit, US-editor.classes.delete,
//            US-editor.properties.edit-delete, US-abox.individuals.edit-property-values
import type { Page } from '@playwright/test'
import { expect, test } from '../../fixtures'
import { OntologyWorkspacePage } from '../../../pages/ontology-workspace.page'

interface RecordedRequest {
  method: string
  pathname: string
  body: Record<string, unknown>
}

async function mockWorkspace(page: Page, options: { failAnnotation?: boolean } = {}) {
  const requests: RecordedRequest[] = []
  let annotationFailure = options.failAnnotation === true

  await page.route('**/api/v1/**', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const path = url.pathname
    const method = request.method()
    const body = request.postData() ? JSON.parse(request.postData() as string) : {}
    if (method !== 'GET') {
      requests.push({ method, pathname: path, body: body as Record<string, unknown> })
    }

    if (path.endsWith('/graphql')) {
      const operationName = (body as Record<string, unknown>).operationName
      if (operationName === 'ClassTree') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            data: {
              classTree: [
                { id: 'Person', label: 'Person', children: [] },
                { id: 'Organization', label: 'Organization', children: [] }
              ]
            }
          })
        })
        return
      }
      if (operationName === 'Ontology' || operationName === 'VersionContext') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            data: {
              ontology: {
                id: 'University',
                name: 'University',
                branch: 'main',
                commit: 'abc123',
                dirty: false
              }
            }
          })
        })
        return
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ data: {} })
      })
      return
    }

    if (path === '/api/v1/projects/University') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          id: 'University',
          name: 'University',
          default_branch: 'main',
          head_commit: 'abc123'
        })
      })
      return
    }

    if (path === '/api/v1/ontologies/University/properties' && method === 'GET') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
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
      })
      return
    }

    if (path === '/api/v1/ontologies/University/properties/hasName') {
      if (method === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            id: 'hasName',
            label: 'has name',
            comment: null,
            property_type: 'datatype',
            domains: ['Person'],
            ranges: [],
            xsd_type: 'string',
            characteristics: { functional: false },
            annotations: []
          })
        })
        return
      }
      if (method === 'PUT') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            id: 'hasName',
            label: (body as Record<string, unknown>).label,
            comment: (body as Record<string, unknown>).comment,
            property_type: 'datatype',
            domains: ['Person'],
            ranges: [],
            xsd_type: 'string',
            characteristics: { functional: false },
            annotations: []
          })
        })
        return
      }
      if (method === 'DELETE') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ deleted: true, property_id: 'hasName' })
        })
        return
      }
    }

    if (path === '/api/v1/ontologies/University/classes/Person') {
      if (method === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            id: 'Person',
            label: 'Person',
            comment: null,
            parents: [],
            children: []
          })
        })
        return
      }
      if (method === 'PUT') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            id: 'Person',
            label: (body as Record<string, unknown>).label,
            comment: (body as Record<string, unknown>).comment,
            parents: [],
            children: []
          })
        })
        return
      }
      if (method === 'DELETE') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ deleted: true, class_id: 'Person' })
        })
        return
      }
    }

    if (path === '/api/v1/ontologies/University/annotations' && method === 'POST') {
      if (annotationFailure) {
        await route.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({ error: { code: 'INTERNAL', message: 'raw annotation failure' } })
        })
        return
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ target_id: 'Person', property_iri: 'rdfs:label', value: 'Person label' })
      })
      return
    }

    if (path.includes('/repository/branches')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ items: [], total: 0 })
      })
      return
    }
    if (path.includes('/versioning/tags')) {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([]) })
      return
    }
    if (path.includes('/repository/commits')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ items: [], total: 0, page: 0, perPage: 20 })
      })
      return
    }

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ data: {} })
    })
  })

  return {
    requests,
    setAnnotationFailure(value: boolean) {
      annotationFailure = value
    }
  }
}

test.use({ viewport: { width: 1440, height: 900 } })

test.describe('Workspace entity editing E2E', () => {
  test('should list class properties, edit with preserved metadata, and delete the property', async ({
    page
  }) => {
    const { requests } = await mockWorkspace(page)
    const workspace = new OntologyWorkspacePage(page)
    await workspace.openOntology('University')
    await workspace.ensureClassTreeVisible()
    await expect(page.locator('.class-tree__label', { hasText: 'Person' })).toBeVisible()

    await page.locator('.class-tree__label').filter({ hasText: /^Person$/ }).first().click()
    await page.getByTestId('property-panel-tab-properties').click()
    await page.getByTestId('organism-property-panel-property-link').click()
    await expect(page.locator('.property-panel__title')).toHaveText('has name')

    await page.getByTestId('organism-property-panel-edit').click()
    await page.getByTestId('organism-property-panel-label-input').fill('full name')
    await page.getByTestId('organism-property-panel-save').click()

    await expect
      .poll(() => requests.find((r) => r.method === 'PUT' && r.pathname.endsWith('/properties/hasName')))
      .toBeTruthy()
    const update = requests.find((r) => r.method === 'PUT' && r.pathname.endsWith('/properties/hasName'))
    expect(update?.body).toMatchObject({
      label: 'full name',
      domains: ['Person'],
      xsd_type: 'string'
    })

    await page.getByTestId('organism-property-panel-delete').click()
    await page.getByTestId('property-panel-delete-confirm-confirm').click()
    await expect
      .poll(() => requests.some((r) => r.method === 'DELETE' && r.pathname.endsWith('/properties/hasName')))
      .toBe(true)
  })

  test('should edit and delete a class and create an annotation through real API calls', async ({ page }) => {
    const { requests } = await mockWorkspace(page)
    const workspace = new OntologyWorkspacePage(page)
    await workspace.openOntology('University')
    await workspace.ensureClassTreeVisible()
    await page.locator('.class-tree__label').filter({ hasText: /^Person$/ }).first().click()

    await page.getByTestId('organism-property-panel-edit').click()
    await page.getByTestId('organism-property-panel-label-input').fill('Human')
    await page.getByTestId('organism-property-panel-save').click()
    await expect
      .poll(() => requests.find((r) => r.method === 'PUT' && r.pathname.endsWith('/classes/Person')))
      .toBeTruthy()
    expect(
      requests.find((r) => r.method === 'PUT' && r.pathname.endsWith('/classes/Person'))?.body
    ).toMatchObject({ label: 'Human', parents: [] })

    await page.getByTestId('organism-property-panel-add-annotation').click()
    await expect(page.getByTestId('dialog-annotation-target')).toContainText('Person')
    await page.locator('.form-select').selectOption('rdfs:label')
    await page.locator('#annotation-value').fill('Person label')
    await page.getByTestId('dialog-annotation-submit').click()
    await expect
      .poll(() => requests.find((r) => r.method === 'POST' && r.pathname.endsWith('/annotations')))
      .toBeTruthy()
    expect(
      requests.find((r) => r.method === 'POST' && r.pathname.endsWith('/annotations'))?.body
    ).toMatchObject({ target_id: 'Person', property_iri: 'rdfs:label', value: 'Person label' })

    await page.getByTestId('organism-property-panel-delete').click()
    await page.getByTestId('property-panel-delete-confirm-confirm').click()
    await expect
      .poll(() => requests.some((r) => r.method === 'DELETE' && r.pathname.endsWith('/classes/Person')))
      .toBe(true)
  })

  test('should surface failed annotation saves in the global ErrorCenter', async ({ page }) => {
    const { setAnnotationFailure } = await mockWorkspace(page, { failAnnotation: true })
    const workspace = new OntologyWorkspacePage(page)
    await workspace.openOntology('University')
    await workspace.ensureClassTreeVisible()
    await page.locator('.class-tree__label').filter({ hasText: /^Person$/ }).first().click()

    await page.getByTestId('organism-property-panel-add-annotation').click()
    await page.locator('.form-select').selectOption('rdfs:label')
    await page.locator('#annotation-value').fill('Person label')
    await page.getByTestId('dialog-annotation-submit').click()

    const errorCenter = page.getByTestId('ui-kit-error-center')
    await expect(errorCenter).toBeVisible()
    await expect(errorCenter.getByTestId('ui-kit-error-center-item')).toContainText('SERVER')
    await expect(errorCenter.getByTestId('ui-kit-error-center-item')).toContainText(
      'server is temporarily unavailable'
    )
    await errorCenter.getByTestId('ui-kit-error-center-dismiss').click()
    await expect(errorCenter).toHaveCount(0)
    setAnnotationFailure(false)
  })
})
