<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: MobileNavDrawer — responsive navigation drawer (<1024px) with focus trap and Esc close -->
<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="drawer-overlay"
      @click.self="$emit('close', 'overlay')"
    >
      <div
        id="mobile-nav-drawer"
        ref="drawerRef"
        class="drawer"
        role="dialog"
        aria-modal="true"
        :aria-label="t('nav.main_navigation')"
        tabindex="-1"
        @keydown="onKeydown"
      >
        <div class="drawer__header">
          <span class="drawer__title">{{ heading }}</span>
          <button
            type="button"
            class="drawer__close"
            :aria-label="t('nav.close')"
            :data-tooltip="t('ui_tooltips.mobile_close')"
            @click="$emit('close', 'close_button')"
          >
            <X :size="18" aria-hidden="true" />
          </button>
        </div>
        <nav class="drawer__nav" :aria-label="t('nav.main_navigation')">
          <button
            v-for="item in items"
            :key="item.key"
            type="button"
            :class="['drawer__item', { 'drawer__item--active': isActive(item.matches) }]"
            :aria-current="isActive(item.matches) ? 'page' : undefined"
            :data-tooltip="t('ui_tooltips.sidebar_item', { label: item.label })"
            @click="navigate(item.to)"
          >
            <component :is="item.icon" :size="18" aria-hidden="true" />
            <span class="drawer__label">{{ item.label }}</span>
            <span v-if="item.badge !== undefined" class="drawer__badge">{{ item.badge }}</span>
          </button>
        </nav>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import type { SidebarNavItem } from '@/components/layout/WorkspaceSidebar.vue'
import { useI18n } from '@/composables/useI18n'
import { X } from '@lucide/vue'
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute } from 'vue-router'

const props = defineProps<{
  open: boolean
  items: SidebarNavItem[]
}>()

const emit = defineEmits<{
  close: [reason: string]
  navigate: [to: string]
}>()

const { t } = useI18n()
const route = useRoute()
const drawerRef = ref<HTMLElement | null>(null)
const heading = computed(() => props.items[0]?.section || t('nav.workspace'))
let previousFocus: HTMLElement | null = null

function isActive(matches: string[]): boolean {
  return matches.some((value) => route.path.startsWith(value))
}

function navigate(to: string): void {
  emit('navigate', to)
  emit('close', 'navigate')
}

function focusable(): HTMLElement[] {
  if (!drawerRef.value) return []
  return Array.from(
    drawerRef.value.querySelectorAll<HTMLElement>(
      'button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'
    )
  )
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') {
    event.preventDefault()
    emit('close', 'escape')
    return
  }
  if (event.key !== 'Tab') return
  const items = focusable()
  if (items.length === 0) {
    event.preventDefault()
    return
  }
  const first = items[0]
  const last = items[items.length - 1]
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault()
    first.focus()
  }
}

watch(
  () => props.open,
  async (isOpen) => {
    if (isOpen) {
      previousFocus = document.activeElement as HTMLElement | null
      await nextTick()
      const items = focusable()
      if (items.length > 0) items[0].focus()
      else drawerRef.value?.focus()
    } else {
      previousFocus?.focus?.()
      previousFocus = null
    }
  },
  { immediate: true }
)
</script>

<style scoped>
.drawer-overlay {
  position: fixed;
  inset: 0;
  z-index: var(--z-modal);
  background: var(--overlay-scrim);
  display: flex;
  align-items: stretch;
}
.drawer {
  width: min(var(--sidebar-width), 82vw);
  height: 100%;
  background: var(--card);
  border-right: 1px solid var(--border-subtle);
  box-shadow: var(--shadow-xl);
  display: flex;
  flex-direction: column;
  padding: var(--space-4) var(--space-3);
  gap: var(--space-2);
  overflow-y: auto;
}
.drawer__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 var(--space-2) var(--space-2);
  border-bottom: 1px solid var(--border-subtle);
}
.drawer__title {
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  font-weight: var(--font-weight-semibold);
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--muted-foreground);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.drawer__close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--touch-target);
  height: var(--touch-target);
  border-radius: var(--radius-md);
  color: var(--text-primary);
}
.drawer__close:hover {
  background: var(--surface-hover);
}
.drawer__close:focus-visible,
.drawer__item:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}
.drawer__nav {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}
.drawer__item {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  min-height: var(--touch-target);
  padding: 0 var(--space-3);
  border-radius: var(--radius-md);
  color: var(--muted-foreground);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  text-align: left;
}
.drawer__item:hover {
  background: var(--surface-hover);
  color: var(--text-primary);
}
.drawer__item--active {
  background: var(--primary-muted);
  color: var(--primary-text);
  font-weight: var(--font-weight-semibold);
}
.drawer__label {
  flex: 1;
}
.drawer__badge {
  min-width: 20px;
  height: 20px;
  border-radius: var(--radius-full);
  padding: 0 var(--space-1);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--muted);
  border: 1px solid var(--border-subtle);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-3xs);
}
</style>
