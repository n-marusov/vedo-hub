// Resolves accessible tooltip text for interactive controls in the ontology editor.
// Order of preference: explicit data-tooltip, native title, aria-label,
// aria-labelledby, associated label, placeholder, selected option, visible text.

export const CONTROL_SELECTOR = [
  'button',
  'summary',
  'a[href]',
  'input:not([type="hidden"]):not([type="file"])',
  'select',
  'textarea',
  '[role="button"]',
  '[role="tab"]',
  '[role="radio"]',
  '[role="checkbox"]',
  '[role="switch"]',
  '[role="combobox"]',
  '[role="menuitem"]',
  '[role="option"]',
  '[role="slider"]',
  '[role="separator"]',
  '[tabindex]:not([tabindex="-1"])',
  '[contenteditable="true"]'
].join(', ')

export const EDITOR_TOOLTIP_SCOPE_SELECTOR = '.workspace-page, [role="dialog"]'

const MAX_TOOLTIP_LENGTH = 240

export function normalizeTooltipText(value: string | null | undefined): string {
  if (!value) return ''
  const text = value.replace(/\s+/g, ' ').trim()
  if (text.length <= MAX_TOOLTIP_LENGTH) return text
  return `${text.slice(0, MAX_TOOLTIP_LENGTH - 1)}…`
}

function labelledByText(element: Element): string {
  const ids = element.getAttribute('aria-labelledby')
  if (!ids) return ''
  const root = element.ownerDocument
  return normalizeTooltipText(
    ids
      .split(/\s+/)
      .map((id) => root.getElementById(id)?.textContent ?? '')
      .join(' ')
  )
}

function associatedLabelText(element: Element): string {
  const labels = (element as HTMLInputElement).labels
  if (labels && labels.length > 0) {
    const text = normalizeTooltipText(
      Array.from(labels)
        .map((label) => label.textContent ?? '')
        .join(' ')
    )
    if (text) return text
  }
  const wrappingLabel = element.closest('label')
  if (wrappingLabel?.querySelector('.checkbox__label')) {
    return normalizeTooltipText(wrappingLabel.textContent)
  }
  return ''
}

function selectedOptionText(element: Element): string {
  if (!(element instanceof HTMLSelectElement)) return ''
  return normalizeTooltipText(element.selectedOptions?.[0]?.textContent ?? '')
}

export function resolveControlTooltipText(element: Element): string {
  if (element.hasAttribute('data-tooltip')) {
    return normalizeTooltipText(element.getAttribute('data-tooltip'))
  }

  const title = normalizeTooltipText(element.getAttribute('title'))
  if (title) return title

  const ariaLabel = normalizeTooltipText(element.getAttribute('aria-label'))
  if (ariaLabel) return ariaLabel

  const labelledBy = labelledByText(element)
  if (labelledBy) return labelledBy

  const label = associatedLabelText(element)
  if (label) return label

  const placeholder = normalizeTooltipText(element.getAttribute('placeholder'))
  if (placeholder) return placeholder

  const option = selectedOptionText(element)
  if (option) return option

  return normalizeTooltipText(element.textContent)
}

export function isEditorControl(element: Element): boolean {
  if (!element.matches(CONTROL_SELECTOR)) return false
  if (element.closest('.editor-tooltip')) return false
  return Boolean(element.closest(EDITOR_TOOLTIP_SCOPE_SELECTOR))
}

export function hasExistingTooltip(element: Element): boolean {
  if (element.closest('.info-hint')) return true
  const ids = element.getAttribute('aria-describedby')
  if (!ids) return false
  const root = element.ownerDocument
  return ids.split(/\s+/).some((id) => root.getElementById(id)?.getAttribute('role') === 'tooltip')
}
