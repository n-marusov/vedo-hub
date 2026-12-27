// Validates: US-abox.individuals.export-xlsx
// Validates: US-abox.individuals.navigate-link
import { test, expect } from '../../fixtures';

const json = (body: unknown, status = 200) => ({
  status,
  contentType: 'application/json',
  body: JSON.stringify(body),
});

const INDIVIDUALS = [
  {
    id: 'i1',
    label: 'Alice',
    classId: 'Person',
    classLabel: 'Person',
    literalValues: [{ propertyId: 'hasName', propertyLabel: 'has name', value: 'Alice' }],
    referenceValues: [
      { propertyId: 'knows', propertyLabel: 'knows', targetId: 'i2', targetLabel: 'Bob' },
      { propertyId: 'knows', propertyLabel: 'knows', targetId: 'missing', targetLabel: 'Ghost' },
    ],
  },
  {
    id: 'i2',
    label: 'Bob',
    classId: 'Person',
    classLabel: 'Person',
    literalValues: [],
    referenceValues: [],
  },
];

async function mockWorkspace(page: import('@playwright/test').Page) {
  await page.route('**/api/v1/ontologies/p1', async (route) => {
    await route.fulfill(
      json({
        id: 'p1',
        name: 'Demo',
        label: 'Demo',
        branch: 'main',
        description: 'Demo ontology',
        class_count: 1,
        property_count: 1,
        individual_count: 2,
      })
    );
  });
  await page.route('**/api/v1/graphql', async (route) => {
    const body = JSON.parse(route.request().postData() || '{}');
    const op = body.operationName;
    if (op === 'Ontology') {
      await route.fulfill(json({ data: { ontology: { id: 'p1', name: 'Demo', branch: 'main', commit: 'c1', dirty: false } } }));
      return;
    }
    if (op === 'ClassTree') {
      await route.fulfill(
        json({
          data: {
            classTree: [{ id: 'Person', label: 'Person', comment: null, children: [] }],
          },
        })
      );
      return;
    }
    if (op === 'ListIndividuals') {
      await route.fulfill(
        json({
          data: {
            individuals: {
              __typename: 'IndividualConnection',
              items: INDIVIDUALS.map((item) => ({ __typename: 'Individual', ...item })),
              total: INDIVIDUALS.length,
              page: 0,
              perPage: 50,
            },
          },
        })
      );
      return;
    }
    if (op === 'VersionContext') {
      await route.fulfill(json({ data: { ontology: { branch: 'main', commit: 'c1', dirty: false } } }));
      return;
    }
    await route.fulfill(json({ data: {} }));
  });
  await page.route('**/api/v1/projects/p1/abox/individuals/i1*', async (route) => {
    await route.fulfill(
      json({
        id: 'i1',
        label: 'Alice',
        class_id: 'Person',
        class_label: 'Person',
        literal_values: [{ property_id: 'hasName', property_label: 'has name', value: 'Alice' }],
        reference_values: [
          { property_id: 'knows', property_label: 'knows', target_id: 'i2', target_label: 'Bob' },
          { property_id: 'knows', property_label: 'knows', target_id: 'missing', target_label: 'Ghost' },
        ],
      })
    );
  });
  await page.route('**/api/v1/projects/p1/abox/individuals/i2*', async (route) => {
    await route.fulfill(
      json({
        id: 'i2',
        label: 'Bob',
        class_id: 'Person',
        class_label: 'Person',
        literal_values: [],
        reference_values: [],
      })
    );
  });
  await page.route('**/api/v1/projects/p1/abox/individuals/missing*', async (route) => {
    await route.fulfill(json({ error: 'ONT-INDIVIDUAL-NOT-FOUND', detail: 'Individual not found: missing' }, 404));
  });
}

async function openWorkspace(page: import('@playwright/test').Page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockWorkspace(page);
  await page.goto('/project/p1/workspace');
  await page.locator('.class-panel').getByText('Person', { exact: true }).first().click();
  await expect(page.getByTestId('abox-row-checkbox').first()).toBeVisible();
}

test.describe('ABox export XLSX and linked-individual navigation', () => {
  test('should export selected individuals with selected columns when requested', async ({ page }) => {
    // given: the workspace with two individuals and empty selection
    await openWorkspace(page);
    await expect(page.getByTestId('abox-bulk-toolbar')).toHaveCount(0);

    // when: the first individual is selected and export is requested
    await page.getByTestId('abox-row-checkbox').first().check();
    const exportButton = page.getByTestId('abox-bulk-export');
    await expect(exportButton).toBeVisible();
    await expect(exportButton).toBeEnabled();
    let requestBody: Record<string, unknown> | null = null;
    await page.route('**/api/v1/projects/p1/abox/export_xlsx', async (route) => {
      requestBody = route.request().postDataJSON() as Record<string, unknown>;
      await route.fulfill({
        status: 200,
        contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        body: 'PK-EXCEL-BYTES',
      });
    });
    await exportButton.click();
    await expect(page.getByTestId('individual-export-dialog')).toBeVisible();

    // then: the dialog shows the selected count and submit downloads the workbook
    await expect(page.getByTestId('individual-export-dialog')).toContainText('1');
    const downloadPromise = page.waitForEvent('download');
    await page.getByTestId('individual-export-submit').click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe('individuals.xlsx');
    expect(requestBody).toEqual({
      individual_ids: ['i1'],
      columns: ['label', 'class_id', 'hasName', 'knows'],
    });
  });

  test('should navigate to a linked individual and show an error when the target is missing', async ({ page }) => {
    // given: the workspace with Alice referencing Bob and a missing target
    await openWorkspace(page);

    // when: Alice is opened
    await page.getByTestId('abox-row-open').first().click();
    await expect(page.getByTestId('abox-individual-detail')).toContainText('Alice');

    // then: the reference link for Bob is visible and keyboard accessible
    const bobLink = page.getByTestId('individual-ref-i2');
    await expect(bobLink).toBeVisible();
    await expect(bobLink).toBeEnabled();

    // when: the Bob reference link is activated
    await bobLink.click();

    // then: Bob's detail card is loaded
    await expect(page.getByTestId('abox-individual-detail')).toContainText('Bob');

    // when: Alice is opened again and the missing target link is activated
    await page.getByTestId('abox-row-open').first().click();
    await expect(page.getByTestId('abox-individual-detail')).toContainText('Alice');
    await page.getByTestId('individual-ref-missing').click();

    // then: an explicit error is shown
    await expect(page.getByTestId('abox-linked-error')).toBeVisible();
  });
});
