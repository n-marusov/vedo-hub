// @ctx: Shared modal focus contract — initial focus, Tab trap, Esc close, focus return, scroll lock, background inert
import { type Ref, nextTick, onBeforeUnmount, ref, watch } from 'vue'

export interface ModalFocusOptions {
  container: Ref<HTMLElement | null>
  onClose?: () => void
  /** Modal dialogs lock scroll and mark the app root inert. Non-modal panels only trap focus. */
  modal?: boolean
  /** Set false when the dialog lives inside #app and must stay interactive. */
  inert?: boolean
  /** Set false when the owner restores or suppresses focus itself. */
  restoreFocus?: boolean
}

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'textarea:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  '[contenteditable="true"]',
  '[tabindex]:not([tabindex="-1"])'
].join(', ')

let openModalCount = 0
let inertCount = 0
let previousBodyOverflow = ''
let inertRoot: HTMLElement | null = null

function acquireModalLayer(markInert: boolean): void {
  openModalCount += 1
  if (openModalCount === 1) {
    previousBodyOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
  }
  if (markInert) {
    inertCount += 1
    if (inertCount === 1) {
      inertRoot = document.getElementById('app')
      inertRoot?.setAttribute('inert', '')
    }
  }
}

function releaseModalLayer(markInert: boolean): void {
  if (openModalCount > 0) {
    openModalCount -= 1
    if (openModalCount === 0) {
      document.body.style.overflow = previousBodyOverflow
    }
  }
  if (markInert && inertCount > 0) {
    inertCount -= 1
    if (inertCount === 0) {
      inertRoot?.removeAttribute('inert')
      inertRoot = null
    }
  }
}

export function useModalFocus(isOpen: () => boolean, options: ModalFocusOptions) {
  const modal = options.modal !== false
  const markInert = modal && options.inert !== false
  const active = ref(false)
  let previousFocus: HTMLElement | null = null
  let layerHeld = false

  function focusableElements(): HTMLElement[] {
    const container = options.container.value
    if (!container) return []
    return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
      (el) => !el.hasAttribute('disabled') && el.getAttribute('aria-hidden') !== 'true'
    )
  }

  function focusInitial(): void {
    const container = options.container.value
    if (!container) return
    const focusable = focusableElements()
    if (focusable.length > 0) focusable[0].focus()
    else container.focus()
  }

  function onDocumentKeydown(event: KeyboardEvent): void {
    if (!active.value) return
    if (event.key === 'Escape') {
      event.preventDefault()
      options.onClose?.()
      return
    }
    if (event.key !== 'Tab') return
    const focusable = focusableElements()
    if (focusable.length === 0) {
      event.preventDefault()
      options.container.value?.focus()
      return
    }
    const first = focusable[0]
    const last = focusable[focusable.length - 1]
    const current = document.activeElement
    if (event.shiftKey && (current === first || current === options.container.value)) {
      event.preventDefault()
      last.focus()
    } else if (
      !event.shiftKey &&
      (current === last || !options.container.value?.contains(current))
    ) {
      event.preventDefault()
      first.focus()
    }
  }

  function activate(): void {
    if (active.value) return
    active.value = true
    previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    document.addEventListener('keydown', onDocumentKeydown)
    if (modal && !layerHeld) {
      acquireModalLayer(markInert)
      layerHeld = true
    }
    void nextTick(() => focusInitial())
  }

  function deactivate(): void {
    if (!active.value) return
    active.value = false
    document.removeEventListener('keydown', onDocumentKeydown)
    if (layerHeld) {
      releaseModalLayer(markInert)
      layerHeld = false
    }
    const target = previousFocus
    previousFocus = null
    if (options.restoreFocus !== false && target?.isConnected) target.focus()
  }

  watch(
    isOpen,
    (open) => {
      if (open) activate()
      else deactivate()
    },
    { immediate: true, flush: 'post' }
  )

  onBeforeUnmount(() => {
    deactivate()
  })

  return { focusInitial }
}
