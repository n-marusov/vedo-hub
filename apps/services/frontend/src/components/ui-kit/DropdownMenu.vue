<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: UI-Kit DropdownMenu — accessible menu button primitive with roving focus -->
<template>
  <div ref="rootRef" class="dropdown-menu">
    <slot
      name="trigger"
      :open="open"
      :toggle="toggle"
      :attrs="triggerAttrs"
      :menu-id="menuId"
    />

    <Transition name="dropdown-menu-fade">
      <ul
        v-if="open"
        :id="menuId"
        ref="listRef"
        :class="['dropdown-menu__list', `dropdown-menu__list--${align}`]"
        role="menu"
        :aria-label="label || undefined"
        @keydown="onMenuKeydown"
      >
        <template v-for="(entry, index) in items" :key="entryKey(entry, index)">
          <li v-if="isDivider(entry)" class="dropdown-menu__divider" role="separator"></li>
          <li v-else role="none">
            <button
              type="button"
              role="menuitem"
              :data-testid="entry.testId"
              :data-tooltip="entry.tooltip"
              :class="[
                'dropdown-menu__item',
                {
                  'dropdown-menu__item--disabled': entry.disabled,
                  'dropdown-menu__item--selected': entry.selected,
                  'dropdown-menu__item--danger': entry.danger
                }
              ]"
              :disabled="entry.disabled"
              :aria-disabled="entry.disabled || undefined"
              tabindex="-1"
              @click="activate(entry)"
            >
              <component
                :is="entry.icon"
                v-if="entry.icon"
                :size="16"
                class="dropdown-menu__icon"
                aria-hidden="true"
              />
              <span class="dropdown-menu__label">{{ entry.label }}</span>
              <CircleCheck
                v-if="entry.selected"
                :size="16"
                class="dropdown-menu__check"
                aria-hidden="true"
              />
            </button>
          </li>
        </template>
      </ul>
    </Transition>
  </div>
</template>

<script setup lang="ts">
import { CircleCheck } from '@lucide/vue'
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import type { Component } from 'vue'

export interface DropdownMenuItem {
  id: string
  label: string
  icon?: Component
  disabled?: boolean
  selected?: boolean
  danger?: boolean
  testId?: string
  tooltip?: string
}

export interface DropdownMenuDivider {
  id?: string
  divider: true
}

export type DropdownMenuEntry = DropdownMenuItem | DropdownMenuDivider

type CloseReason = 'escape' | 'outside' | 'select' | 'tab' | 'toggle'

const props = withDefaults(
  defineProps<{
    items: DropdownMenuEntry[]
    label?: string
    align?: 'start' | 'end'
  }>(),
  { label: '', align: 'end' }
)

const emit = defineEmits<{
  select: [item: DropdownMenuItem]
  open: []
  close: [reason: CloseReason]
}>()

let menuSequence = 0

function nextMenuId(): string {
  menuSequence += 1
  return `ui-kit-dropdown-menu-${menuSequence}`
}

const menuId = nextMenuId()

const rootRef = ref<HTMLElement | null>(null)
const listRef = ref<HTMLElement | null>(null)
const open = ref(false)
const triggerEl = ref<HTMLElement | null>(null)

const triggerAttrs = computed(() => ({
  'aria-haspopup': 'menu' as const,
  'aria-expanded': open.value,
  'aria-controls': open.value ? menuId : undefined,
  onClick: toggle,
  onKeydown: onTriggerKeydown
}))

function isDivider(entry: DropdownMenuEntry): entry is DropdownMenuDivider {
  return 'divider' in entry
}

function entryKey(entry: DropdownMenuEntry, index: number): string {
  return entry.id ?? `entry-${index}`
}

function enabledItemElements(): HTMLButtonElement[] {
  if (!listRef.value) return []
  return Array.from(
    listRef.value.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not([disabled])')
  )
}

function focusItem(index: number): void {
  const elements = enabledItemElements()
  if (elements.length === 0) return
  const normalized = (index + elements.length) % elements.length
  elements[normalized].focus()
}

function toggle(event?: Event): void {
  if (event?.currentTarget instanceof HTMLElement) {
    triggerEl.value = event.currentTarget
  }
  if (open.value) {
    close('toggle')
  } else {
    openMenu()
  }
}

function openMenu(): void {
  if (open.value) return
  open.value = true
  emit('open')
  nextTick(() => focusItem(0))
}

function close(reason: CloseReason, returnFocus = true): void {
  if (!open.value) return
  open.value = false
  emit('close', reason)
  if (returnFocus) {
    nextTick(() => triggerEl.value?.focus())
  }
}

function activate(item: DropdownMenuItem): void {
  if (item.disabled) return
  emit('select', item)
  close('select')
}

function onTriggerKeydown(event: KeyboardEvent): void {
  if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    if (event.currentTarget instanceof HTMLElement) {
      triggerEl.value = event.currentTarget
    }
    openMenu()
  }
}

function onMenuKeydown(event: KeyboardEvent): void {
  const elements = enabledItemElements()
  const currentIndex = elements.indexOf(document.activeElement as HTMLButtonElement)
  switch (event.key) {
    case 'ArrowDown':
      event.preventDefault()
      focusItem(currentIndex + 1)
      break
    case 'ArrowUp':
      event.preventDefault()
      focusItem(currentIndex <= 0 ? elements.length - 1 : currentIndex - 1)
      break
    case 'Home':
      event.preventDefault()
      focusItem(0)
      break
    case 'End':
      event.preventDefault()
      focusItem(elements.length - 1)
      break
    case 'Escape':
      event.preventDefault()
      close('escape')
      break
    case 'Tab':
      close('tab', false)
      break
  }
}

function onDocumentPointerDown(event: PointerEvent): void {
  const target = event.target as Node | null
  if (target && rootRef.value?.contains(target)) return
  close('outside', false)
}

watch(open, (isOpen) => {
  if (isOpen) {
    document.addEventListener('pointerdown', onDocumentPointerDown)
  } else {
    document.removeEventListener('pointerdown', onDocumentPointerDown)
  }
})

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onDocumentPointerDown)
})
</script>

<style scoped>
.dropdown-menu {
  position: relative;
  display: inline-flex;
}

.dropdown-menu__list {
  position: absolute;
  top: calc(100% + var(--space-1));
  z-index: 50;
  min-width: 200px;
  max-width: min(320px, calc(100vw - var(--space-4) * 2));
  margin: 0;
  padding: var(--space-1);
  list-style: none;
  background: var(--card);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-lg);
}

.dropdown-menu__list--start {
  left: 0;
}

.dropdown-menu__list--end {
  right: 0;
}

.dropdown-menu__item {
  width: 100%;
  min-height: 36px;
  padding: var(--space-2) var(--space-3);
  display: flex;
  align-items: center;
  gap: var(--space-2);
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--foreground);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  text-align: left;
  cursor: pointer;
  transition: background-color var(--transition-fast);
}

.dropdown-menu__item:hover:not(:disabled),
.dropdown-menu__item:focus-visible {
  background: var(--surface-hover);
}

.dropdown-menu__item:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: -2px;
}

.dropdown-menu__item--selected {
  color: var(--primary-text);
  font-weight: var(--font-weight-semibold);
}

.dropdown-menu__item--danger {
  color: var(--destructive-text);
}

.dropdown-menu__item--disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

@media (max-width: 1023px) {
  .dropdown-menu__item {
    min-height: var(--touch-target);
  }
}
.dropdown-menu__icon {
  flex-shrink: 0;
  color: currentColor;
}

.dropdown-menu__label {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}

.dropdown-menu__check {
  flex-shrink: 0;
}

.dropdown-menu__divider {
  height: 1px;
  margin: var(--space-1) 0;
  background: var(--border);
}

.dropdown-menu-fade-enter-active,
.dropdown-menu-fade-leave-active {
  transition: opacity var(--transition-fast);
}

.dropdown-menu-fade-enter-from,
.dropdown-menu-fade-leave-to {
  opacity: 0;
}

@media (prefers-reduced-motion: reduce) {
  .dropdown-menu-fade-enter-active,
  .dropdown-menu-fade-leave-active {
    transition: none;
  }
}
</style>
