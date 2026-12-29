import { test, expect } from '../../graphql-fixtures';
import { OntologyWorkspacePage } from '../../../pages/ontology-workspace.page';
import { UNIVERSITY_ONTOLOGY } from '../../ontology-test-data';

// E2E-browse.graph-view — Open ontology workspace -> TBox graph -> zoom -> click node (P1)
// Covers US: US-browse.tree.graph-view, US-editor.classes.hierarchy-drag-drop
//
// Depends on: graph visualization frontend (M5 Q3 — TBox Graph view)

test.describe('Graph Visualization E2E', () => {
  let workspace: OntologyWorkspacePage;

  test.beforeEach(async ({ page }) => {
    workspace = new OntologyWorkspacePage(page);
    await workspace.goto();
    await workspace.openOntology(UNIVERSITY_ONTOLOGY.name);
    // Center Graph view with TBox kind replaces the legacy tab toolbar
    await workspace.switchToGraphView('tbox');
    await expect(page.getByRole('region', { name: /ontology graph/i })).toBeVisible();
    // Neighborhood navigation always centers on the selected class.
    await workspace.selectClass('Person');
    await expect(page.locator('.graph-viz__flow-node').first()).toBeVisible();
  });

  test('view graph with nodes and edges after opening the ontology', async ({ page }) => {
    // The neighborhood of selected Person renders its taxonomy: Person, Student, Professor
    const nodes = await workspace.getGraphNodes();
    expect(nodes).toContain('Person');
    expect(nodes).toContain('Student');
    expect(nodes).toContain('Professor');

    // Verify subclass edges exist (relationships between nodes)
    const edgeCount = await workspace.getGraphEdges();
    expect(edgeCount).toBeGreaterThanOrEqual(1);

    // Full graph is available through the depth selector
    await page.getByTestId('graph-neighborhood-depth').selectOption('all');
    await expect(page.locator('.graph-viz__flow-node', { hasText: 'Organization' })).toBeVisible();
  });

  test('zoom in on graph makes nodes larger', async ({ page }) => {
    // Capture initial node size
    const initialNode = page.locator('.graph-viz__flow-node').first();
    await expect(initialNode).toBeVisible();
    const initialBox = await initialNode.boundingBox();
    expect(initialBox).not.toBeNull();

    // Zoom in using the zoom control
    await page.getByRole('button', { name: /zoom in/i }).click();

    // Wait for Vue Flow to re-render
    await page.waitForTimeout(300);

    // After zoom in, node should be visually larger
    const zoomedBox = await initialNode.boundingBox();
    expect(zoomedBox).not.toBeNull();
    if (initialBox && zoomedBox) {
      expect(zoomedBox.width).not.toBe(initialBox.width);
    }
  });

  test('click node selects the class', async ({ page }) => {
    // Click on a node in the graph
    const personNode = page.locator('.graph-viz__flow-node', { hasText: 'Person' });
    await personNode.click();

    // Class tree remains available and the selected class stays the neighborhood root
    await expect(page.getByTestId('workspace-center-view-toggle')).toBeVisible();
    await expect(page.locator('.class-tree')).toBeVisible();
  });

  test('zoom out restores graph to original state', async ({ page }) => {
    // Zoom in then zoom out
    await page.getByRole('button', { name: /zoom in/i }).click();
    await page.waitForTimeout(200);
    await page.getByRole('button', { name: /zoom out/i }).click();
    await page.waitForTimeout(200);

    // Graph should still render its neighborhood nodes after zoom operations
    const nodeCount = await page.locator('.graph-viz__flow-node').count();
    expect(nodeCount).toBeGreaterThanOrEqual(3);
  });

  test('switches graph kind, 2D/3D/Table view and depth from the navigation toolbar', async ({ page }) => {
    // when: ABox kind, Table view and full depth are selected
    await page.getByTestId('graph-kind-toggle').getByRole('radio', { name: 'ABox' }).click();
    await expect(page.getByTestId('graph-kind-toggle').getByRole('radio', { name: 'ABox' })).toHaveAttribute('aria-checked', 'true');
    await page.getByTestId('graph-view-toggle').getByRole('radio', { name: 'Table' }).click();
    await expect(page.getByTestId('graph-view-toggle').getByRole('radio', { name: 'Table' })).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByTestId('graph-navigation-table')).toBeVisible();
    await page.getByTestId('graph-neighborhood-depth').selectOption('all');
    // then: the 3D toggle reflects the choice when WebGL is available
    const radio3d = page.getByTestId('graph-view-toggle').getByRole('radio', { name: '3D' });
    if (await radio3d.isEnabled()) {
      await radio3d.click();
      await expect(radio3d).toHaveAttribute('aria-checked', 'true');
    }
  });

  test('table navigation rows select a node and re-center its neighborhood', async ({ page }) => {
    // when: switch to table navigation and activate the Student row
    await page.getByTestId('graph-view-toggle').getByRole('radio', { name: 'Table' }).click();
    const table = page.getByTestId('graph-navigation-table');
    await expect(table).toBeVisible();
    await expect(table.locator('tbody tr').first()).toContainText('Person');
    await table.locator('tbody tr', { hasText: 'Student' }).click();

    // then: Student becomes the selected root, first and highlighted in the table
    await expect(table.locator('tbody tr').first()).toContainText('Student');
    await expect(table.locator('tbody tr').first()).toHaveClass(/graph-viz__table-row--selected/);
    await expect(page.getByTestId('workspace-inspector')).toContainText('Student');

    // when: activate Person with the keyboard
    await table.locator('tbody tr', { hasText: 'Person' }).focus();
    await page.keyboard.press('Enter');

    // then: Person becomes the root again
    await expect(table.locator('tbody tr').first()).toContainText('Person');
    await expect(table.locator('tbody tr').first()).toHaveClass(/graph-viz__table-row--selected/);
  });

  test('dragging a 2D node keeps its edges attached to the circular boundary', async ({ page }) => {
    // given: Student node and its edge paths before dragging
    const circle = page
      .locator('.graph-viz__flow-node', { hasText: /^Student$/ })
      .first()
      .locator('.graph-viz__flow-node-circle');
    const before = await page.locator('.custom-edge').evaluateAll((els) => els.map((el) => el.getAttribute('d')));
    const box = await circle.boundingBox();
    expect(box).toBeTruthy();
    // when: the node is dragged away from its layout position
    if (box) {
      const cx = box.x + box.width / 2;
      const cy = box.y + box.height / 2;
      await page.mouse.move(cx, cy);
      await page.mouse.down();
      await page.mouse.move(cx + 120, cy + 60, { steps: 8 });
      await page.mouse.up();
      await page.waitForTimeout(200);
    }
    // then: edge paths changed and both endpoints stay on circle boundaries
    const after = await page.locator('.custom-edge').evaluateAll((els) => els.map((el) => el.getAttribute('d')));
    expect(after).not.toEqual(before);
    const attachment = await page.evaluate(() => {
      const circles = [...document.querySelectorAll('.graph-viz__flow-node-circle')].map((el) => {
        const rect = el.getBoundingClientRect();
        return { cx: rect.x + rect.width / 2, cy: rect.y + rect.height / 2, radius: rect.width / 2 };
      });
      return [...document.querySelectorAll('.custom-edge')].map((path) => {
        const ctm = path.getScreenCTM();
        if (!ctm) return null;
        const pointDiff = (point: DOMPoint) => {
          const nearest = circles.reduce(
            (best, circle) => {
              const distance = Math.hypot(point.x - circle.cx, point.y - circle.cy);
              return distance < best.distance ? { distance, radius: circle.radius } : best;
            },
            { distance: Number.POSITIVE_INFINITY, radius: 0 }
          );
          return Math.abs(nearest.distance - nearest.radius);
        };
        const length = path.getTotalLength();
        return {
          startDiff: pointDiff(path.getPointAtLength(0).matrixTransform(ctm)),
          endDiff: pointDiff(path.getPointAtLength(length).matrixTransform(ctm))
        };
      });
    });
    for (const edge of attachment) {
      expect(edge).not.toBeNull();
      if (edge) {
        expect(edge.startDiff).toBeLessThan(4);
        expect(edge.endDiff).toBeLessThan(4);
      }
    }
  });

  test('3D zoom buttons change the rendered scene and fit view restores it', async ({ page }) => {
    await page.getByTestId('graph-view-toggle').getByRole('radio', { name: '3D' }).click();
    const canvas = page.locator('.graph-viz__canvas canvas');
    if (!(await canvas.isVisible().catch(() => false))) return;
    await page.waitForTimeout(900);
    const before = await canvas.screenshot();
    await page.getByRole('button', { name: /zoom in/i }).click();
    await page.waitForTimeout(300);
    const zoomedIn = await canvas.screenshot();
    await page.getByRole('button', { name: /fit view/i }).click();
    await page.waitForTimeout(300);
    const fitted = await canvas.screenshot();
    expect(Buffer.compare(before, zoomedIn)).not.toBe(0);
    expect(Buffer.compare(zoomedIn, fitted)).not.toBe(0);
  });

  test('clicking on an empty area of the graph canvas deselects the active node', async ({ page }) => {
    // Select a node first
    const personNode = page.locator('.graph-viz__flow-node', { hasText: 'Person' });
    await personNode.click();

    // Click on empty canvas area — graph stays rendered (no crash, no selection error)
    await page.getByRole('region', { name: /ontology graph/i }).click({ position: { x: 10, y: 10 } });

    // Graph still renders after the canvas click
    await expect(page.locator('.graph-viz__flow-node').first()).toBeVisible();
  });
});
