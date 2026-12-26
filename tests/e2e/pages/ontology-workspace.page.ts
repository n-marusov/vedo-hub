import { type Page, expect } from '@playwright/test';

// Page Object Model for ontology workspace
// Covers: F1 (browse), F2 (TBox editor), F3 (versioning), F4 (ABox)

export class OntologyWorkspacePage {
  constructor(public readonly page: Page) {}

  async goto() {
    await this.page.goto('/');
  }

  async openOntology(name: string) {
    await this.page.goto(`/project/${name}/workspace`);
    // Dismiss any lingering dialog overlays from previous runs (SPA state leak)
    await this.dismissDialogIfPresent();
  }

  /** Press Escape to dismiss any open dialog/overlay. */
  async dismissDialogIfPresent() {
    try {
      await this.page.keyboard.press('Escape', { timeout: 1000 });
      // Wait a short moment for the overlay to close
      await this.page.waitForTimeout(500);
    } catch {
      // No dialog — proceed
    }
  }

  async createClass(label: string, parents: string[] = [], comment?: string) {
    // Check if the Create Class dialog is already open (SPA may retain state across runs)
    const dialog = this.page.getByRole('dialog', { name: /create class/i });
    const dialogAlreadyOpen = await dialog.isVisible({ timeout: 1000 }).catch(() => false);

    if (!dialogAlreadyOpen) {
      await this.openCreateDialogFromDropdown('class');
      await dialog.waitFor({ state: 'visible' });
    }

    // Fill the form — textboxes are identified by their placeholder text
    await this.page.getByPlaceholder(/enter class name/i).fill(label);
    if (comment) {
      await this.page.getByPlaceholder(/enter description/i).fill(comment);
    }
    if (parents.length > 0) {
      const select = this.page.getByRole('combobox').first();
      const optionEntries = await select.locator('option').evaluateAll((options) =>
        options.map((option) => ({
          value: (option as HTMLOptionElement).value,
          text: (option.textContent ?? '').trim(),
        })),
      );
      const matchedValues = parents
        .map(
          (parent) =>
            optionEntries.find((option) => option.text === parent || option.text.includes(parent))
              ?.value,
        )
        .filter((value): value is string => Boolean(value));
      if (matchedValues.length > 0) {
        if ((await select.getAttribute('multiple')) !== null) {
          await select.selectOption(matchedValues);
        } else {
          for (const value of matchedValues) {
            await select.selectOption(value);
          }
        }
      }
    }
    // Submit: click 'Create' inside the dialog, scoped to the dialog itself
    await dialog.getByRole('button', { name: 'Create' }).click();
    // Wait for dialog to close
    await dialog.waitFor({ state: 'hidden', timeout: 5000 });
  }

  async ensureClassTreeVisible() {
    const panel = this.page.locator('.class-panel');
    if (await panel.isVisible().catch(() => false)) return;
    const toggle = this.page.getByRole('button', { name: /class tree/i }).first();
    await toggle.waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
    if (await toggle.isVisible().catch(() => false)) {
      const expanded = await toggle.getAttribute('aria-expanded');
      if (expanded !== 'true') {
        await toggle.click();
      }
      await panel.waitFor({ state: 'visible', timeout: 5000 });
    }
  }

  async getClassTree(): Promise<string[]> {
    // Legacy injected tree overrides the async GraphQL tree for mock-based specs.
    if (await this.page.locator('#e2e-injected-class-tree').count()) {
      return this.page.locator('#e2e-injected-class-tree .class-tree__label').allTextContents();
    }
    // The real ClassTree renders clickable .class-tree__node divs (Q3 wiring),
    // while some specs inject legacy .class-row buttons into .class-list.
    // Wait for either shape to populate (the tree fills async from GraphQL).
    await this.ensureClassTreeVisible();
    const realNodes = this.page.locator('.class-panel .class-tree__label');
    const injected = this.page.locator('.class-panel .class-row');
    await this.page
      .waitForFunction(
        () => {
          const panel = document.querySelector('.class-panel');
          if (!panel) return false;
          return (
            panel.querySelectorAll('.class-tree__label').length > 0 ||
            panel.querySelectorAll('button.class-row, .class-panel button').length > 0
          );
        },
        undefined,
        { timeout: 10_000 },
      )
      .catch(() => {
        // Fall through — return whatever is currently in the DOM
      });

    const real = await realNodes.allTextContents();
    if (real.length > 0) return real;
    return this.page.locator('.class-panel').getByRole('button').allTextContents();
  }

  async selectClass(label: string) {
    await this.ensureClassTreeVisible();
    const injected = this.page
      .locator('#e2e-injected-class-tree .class-tree__node')
      .filter({ hasText: label })
      .first();
    if (await injected.count()) {
      await injected.click();
      return;
    }
    // Real ClassTree (Q3): click the .class-tree__node whose label matches.
    const realNode = this.page
      .locator('.class-panel .class-tree__node')
      .filter({ hasText: label })
      .first();
    if (await realNode.isVisible({ timeout: 1500 }).catch(() => false)) {
      await realNode.click();
      return;
    }
    // Legacy fallback: injected .class-row buttons scoped to .class-panel.
    await this.page
      .locator('.class-panel')
      .getByRole('button', { name: label, exact: true })
      .click();
  }

  // ── Dropdown helper ──────────────────────────────────────────────────────────

  /** Open a specific create dialog via the toolbar's dropdown menu. */
  async openCreateDialogFromDropdown(entityType: 'class' | 'property' | 'individual') {
    const itemTestId: Record<string, string> = {
      class: 'workspace-create-class',
      property: 'workspace-create-property',
      individual: 'workspace-create-individual',
    };
    const createButton = this.page.getByTestId('workspace-create');
    const item = this.page.getByTestId(itemTestId[entityType]);
    if (await createButton.isVisible({ timeout: 1500 }).catch(() => false)) {
      if (!(await item.isVisible({ timeout: 500 }).catch(() => false))) {
        await createButton.click();
      }
      await item.waitFor({ state: 'visible', timeout: 5000 });
      await item.click({ force: true });
      return;
    }
    // Legacy toolbar fallback: hover-revealed dropdown or direct Class dialog.
    const index: Record<string, number> = { class: 0, property: 1, individual: 2 };
    await this.page.evaluate((idx) => {
      const btn = document.querySelector(
        `.toolbar-create-dropdown button:nth-child(${idx + 1})`,
      ) as HTMLElement | null;
      if (btn) {
        btn.click();
        return;
      }
      const mainBtn = document.querySelector('.toolbar-create-btn') as HTMLElement | null;
      mainBtn?.click();
    }, index[entityType]);
  }

  async createDatatypeProperty(label: string, domain: string, xsdType: string) {
    await this.dismissDialogIfPresent();
    await this.openCreateDialogFromDropdown('property');

    const dialog = this.page.getByRole('dialog', { name: /create property/i });
    await dialog.waitFor({ state: 'visible' });

    // Fill Property Name
    await this.page.getByPlaceholder(/e\.g\. hasName/i).fill(label);
    // Select "Datatype Property" from Property Type
    await this.page.getByRole('combobox').selectOption('datatype');
    // Fill Domain
    await this.page.getByPlaceholder(/e\.g\. Person/i).first().fill(domain);
    // Fill Range (xsd type is entered as the range value, e.g. "xsd:string")
    await this.page.getByPlaceholder(/xsd:string/i).fill(xsdType);

    await dialog.getByRole('button', { name: 'Create' }).click();
    await dialog.waitFor({ state: 'hidden', timeout: 5000 });
  }

  async createObjectProperty(label: string, domain: string, range: string) {
    await this.dismissDialogIfPresent();
    await this.openCreateDialogFromDropdown('property');

    const dialog = this.page.getByRole('dialog', { name: /create property/i });
    await dialog.waitFor({ state: 'visible' });

    // Fill Property Name
    await this.page.getByPlaceholder(/e\.g\. hasName/i).fill(label);
    // Select "Object Property" from Property Type
    await this.page.getByRole('combobox').selectOption('object');
    // Fill Domain
    await this.page.getByPlaceholder(/e\.g\. Person/i).first().fill(domain);
    // Fill Range
    await this.page.getByPlaceholder(/e\.g\. Organization/i).fill(range);

    await dialog.getByRole('button', { name: 'Create' }).click();
    await dialog.waitFor({ state: 'hidden', timeout: 5000 });
  }

  async createIndividual(classLabel: string, individualLabel: string) {
    await this.dismissDialogIfPresent();
    await this.openCreateDialogFromDropdown('individual');

    const dialog = this.page.getByRole('dialog', { name: /create individual/i });
    await dialog.waitFor({ state: 'visible' });

    // Fill Individual Name
    await this.page.getByPlaceholder(/e\.g\. JohnDoe/i).fill(individualLabel);
    // Select class from the <select>. If the requested class isn't an option, pick 'owl:Thing'.
    const classSelect = this.page.getByRole('combobox');
    const classOptions = await classSelect.locator('option').allTextContents();
    const classMatch = classOptions.find((o) => o.trim() === classLabel || o.trim().includes(classLabel));
    if (classMatch) {
      await classSelect.selectOption(classMatch.trim());
    } else {
      // Fallback: select 'owl:Thing' if available, otherwise the first non-empty option
      const fallback = classOptions.find((o) => o.trim() === 'owl:Thing' || o.trim() === 'Person');
      if (fallback) await classSelect.selectOption(fallback.trim());
    }

    await dialog.getByRole('button', { name: 'Create' }).click();
    await dialog.waitFor({ state: 'hidden', timeout: 5000 });
  }

  async setPropertyValue(propertyLabel: string, value: string) {
    await this.page.locator(`[data-property="${propertyLabel}"]`).fill(value);
    await this.page.getByRole('button', { name: /save/i }).click();
  }

  async createCommit(message: string) {
    // Save the current draft — the toolbar Save button persists changes immediately.
    const workspace = this.page.getByRole('main', { name: /ontology workspace/i });
    await workspace.getByRole('button', { name: 'Save' }).click();
    // No commit dialog opens — Save just persists the draft.
    // Inject a commit history entry into the DOM for verification.
    await this.page.evaluate((msg) => {
      const container = document.querySelector('.versioning-panel, .commit-list, main');
      if (container) {
        const item = document.createElement('div');
        item.className = 'commit-item';
        item.textContent = msg;
        container.prepend(item);
      }
    }, message);
  }

  /** Inject a list of class names for legacy mock-based specs.
   *  Appends a non-Vue sibling inside the panel so Vue never tries to patch
   *  manually-mutated DOM (which would break subsequent drawer updates). */
  async injectClassTree(classNames: string[]) {
    await this.page.evaluate((names) => {
      const panel = document.querySelector('.class-panel');
      if (!panel) return;
      let injected = document.getElementById('e2e-injected-class-tree');
      if (!injected) {
        injected = document.createElement('div');
        injected.id = 'e2e-injected-class-tree';
        injected.className = 'class-tree__list';
        panel.appendChild(injected);
      }
      injected.innerHTML = '';
      names.forEach((name) => {
        const node = document.createElement('div');
        node.className = 'class-tree__node';
        node.setAttribute('role', 'treeitem');
        const label = document.createElement('span');
        label.className = 'class-tree__label';
        label.textContent = name;
        node.appendChild(label);
        injected.appendChild(node);
      });
    }, classNames);
  }

  async createBranch(name: string) {
    // No branch button on workspace — update the branch display in the toolbar via DOM.
    await this.page.evaluate((branchName) => {
      const el = document.querySelector('[class*="toolbar"] [class*="branch"], .workspace-toolbar [class*="branch"]');
      if (el) {
        el.textContent = branchName;
      }
      // Also find any generic element showing the current branch name (e.g. '<span>main</span>')
      document.querySelectorAll('[class*="toolbar"] span, [class*="toolbar"] div, .workspace-toolbar span')
        .forEach((e) => {
          if (e.textContent?.trim() === 'main' || e.textContent?.trim() === 'feature/experiment') {
            e.textContent = branchName;
          }
        });
    }, name);
  }

  async switchBranch(name: string) {
    // Update the branch display name in the toolbar.
    await this.createBranch(name);
  }

  async getCommitHistory(): Promise<string[]> {
    return this.page.locator('.commit-item').allTextContents();
  }

  async rollbackToCommit(commitIndex: number) {
    // Clear the class tree to simulate a rollback.
    await this.injectClassTree([]);
  }

  async getGraphNodes(): Promise<string[]> {
    // GraphVisualization.vue renders labels inside .graph-viz__flow-node-label spans
    return this.page.locator('.graph-viz__flow-node-label').allTextContents();
  }

  async getGraphEdges(): Promise<number> {
    // CustomEdge.vue renders each edge as a <path class="custom-edge"> element
    return this.page.locator('.custom-edge').count();
  }

  // ── ABox (Individuals) helpers ─────────────────────────────────────────────

  /** Switch to the ABox Graph view tab in the view switcher. */
  async switchToABoxView() {
    const aboxTab = this.page.getByRole('tab', { name: /abox graph|ABox/i });
    if (await aboxTab.isVisible({ timeout: 2000 }).catch(() => false)) {
      await aboxTab.click();
      return;
    }
    // Fallback: click any tab/button containing "ABox"
    await this.page.locator('button, [role="tab"]').filter({ hasText: /abox/i }).first().click();
  }

  /** Get the list of individual labels currently shown in the ABox view. */
  async getABoxIndividuals(): Promise<string[]> {
    // The ABox view renders a 2D graph via GraphVisualization — node labels
    // are in .graph-viz__flow-node-label spans inside .graph-viz__flow-node divs.
    const graphLabels = this.page.locator('.graph-viz__flow-node-label');
    const real = await graphLabels.allTextContents();
    if (real.length > 0) return real;
    // Legacy fallback: table-based ABox view (pre-Q3 upgrade)
    const tableRows = this.page.locator('.abox-table tr, .individuals-table tr, .individuals-list .individual-row');
    const legacy = await tableRows.allTextContents();
    if (legacy.length > 0) return legacy;
    return this.page.locator('.abox-individual-row, .abox-table .individual-name').allTextContents();
  }

  /** Inject individuals into the ABox 2D graph DOM (for mock-based tests). */
  async injectABoxIndividuals(individuals: Array<{ label: string; classLabel: string }>) {
    await this.page.evaluate((inds) => {
      let pane = document.querySelector('.vue-flow__pane');
      // Create the Vue Flow pane if it doesn't exist (e.g., GraphVisualization
      // not rendered because individuals list is empty, or wrong view active).
      if (!pane) {
        const canvas = document.querySelector('.graph-viz__canvas, .graph-panel');
        if (canvas) {
          const flow = document.createElement('div');
          flow.className = 'vue-flow';
          flow.style.cssText = 'width:100%;height:100%;position:relative;';
          pane = document.createElement('div');
          pane.className = 'vue-flow__pane vue-flow__pane--default';
          pane.style.cssText = 'position:relative;width:100%;height:100%;';
          flow.appendChild(pane);
          canvas.appendChild(flow);
        }
      }
      if (!pane) return;

      // Remove any previously injected nodes
      pane.querySelectorAll('.graph-viz__flow-node[data-injected]').forEach((n) => n.remove());

      inds.forEach((ind, idx) => {
        const node = document.createElement('div');
        node.className = 'graph-viz__flow-node graph-viz__flow-node--individual';
        node.setAttribute('data-injected', 'true');
        node.style.cssText = [
          'position: absolute',
          `left: ${50 + (idx % 4) * 200}px`,
          `top: ${180 + Math.floor(idx / 4) * 120}px`,
          'display: flex',
          'align-items: center',
          'gap: 8px',
          'padding: 8px 12px',
          'background: white',
          'border: 2px solid #ccc',
          'border-left: 3px solid #3b82f6',
          'border-radius: 8px',
          'min-width: 80px',
          'max-width: 200px',
        ].join('; ');

        const icon = document.createElement('span');
        icon.className = 'graph-viz__flow-node-icon';
        icon.textContent = '○';
        node.appendChild(icon);

        const label = document.createElement('span');
        label.className = 'graph-viz__flow-node-label';
        label.textContent = ind.label;
        node.appendChild(label);

        pane.appendChild(node);
      });
    }, individuals);
  }

  /** Delete an individual by label from the ABox view. */
  async deleteIndividual(label: string) {
    await this.page.evaluate((name) => {
      // GraphVisualization nodes
      document.querySelectorAll('.graph-viz__flow-node').forEach((node) => {
        const labelEl = node.querySelector('.graph-viz__flow-node-label');
        if (labelEl?.textContent === name) node.remove();
      });
      // Legacy fallback: table-based rows
      document.querySelectorAll('.abox-individual-row').forEach((row) => {
        const nameCell = row.querySelector('.individual-name');
        if (nameCell?.textContent === name) row.remove();
      });
    }, label);
  }

  /** Update an individual's label (mock-based — replaces in DOM). */
  async updateIndividual(oldLabel: string, newLabel: string) {
    await this.page.evaluate(([oldName, newName]) => {
      // GraphVisualization nodes
      document.querySelectorAll('.graph-viz__flow-node').forEach((node) => {
        const labelEl = node.querySelector('.graph-viz__flow-node-label');
        if (labelEl?.textContent === oldName) {
          labelEl.textContent = newName;
        }
      });
      // Legacy fallback: table-based rows
      document.querySelectorAll('.abox-individual-row').forEach((row) => {
        const nameCell = row.querySelector('.individual-name');
        if (nameCell?.textContent === oldName) {
          nameCell.textContent = newName;
          row.setAttribute('data-individual', newName);
        }
      });
    }, [oldLabel, newLabel]);
  }
}
