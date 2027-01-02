<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: WorkspaceSidebar — Lattice grouped navigation rail with 240/64px widths and active cobalt rail -->
<template>
  <aside
    :class="['shell-sidebar', { 'shell-sidebar--collapsed': collapsed }]"
    :aria-label="t('nav.main_navigation')"
  >
    <div class="sidebar-header">
      <span class="sidebar-header-text">{{ heading }}</span>
    </div>

    <nav ref="navRef" class="sidebar-nav" :aria-label="t('nav.main_navigation')">
      <template v-for="(item, index) in items" :key="item.key">
        <template v-if="showsSection(item, index)">
          <div class="sidebar-divider" role="separator"></div>
          <span class="sidebar-section" :class="{ 'sidebar-section--hidden': collapsed }">
            {{ item.section }}
          </span>
        </template>
        <RouterLink
          :to="item.to"
          :class="['sidebar-item', { 'sidebar-item--active': isActive(item.matches) }]"
          :aria-current="isActive(item.matches) ? 'page' : undefined"
          :title="item.label"
          :data-tooltip="t('ui_tooltips.sidebar_item', { label: item.label })"
        >
          <span class="sidebar-item-indicator" aria-hidden="true"></span>
          <component :is="item.icon" :size="17" class="sidebar-item-icon" aria-hidden="true" />
          <span class="sidebar-item-label">{{ item.label }}</span>
          <span
            v-if="item.badge !== undefined && item.badge !== ''"
            class="sidebar-badge"
            :aria-label="`${item.label}: ${item.badge}`"
          >{{ item.badge }}</span>
        </RouterLink>
      </template>
    </nav>

    <div class="sidebar-divider" role="separator"></div>

    <span class="sidebar-spacer"></span>

    <button class="sidebar-item" type="button" :aria-label="t('header.help')" :data-tooltip="t('ui_tooltips.help')" @click="$emit('help')">
      <Info :size="17" class="sidebar-item-icon" aria-hidden="true" />
      <span class="sidebar-item-label">{{ t('header.help') }}</span>
    </button>

    <div class="sidebar-divider" role="separator"></div>

    <button
      class="sidebar-item"
      type="button"
      :aria-label="collapsed ? t('nav.expand_sidebar') : t('nav.collapse_sidebar')"
      :title="collapsed ? t('nav.expand_sidebar') : t('nav.collapse_sidebar')"
      :data-tooltip="collapsed ? t('ui_tooltips.sidebar_expand') : t('ui_tooltips.sidebar_collapse')"
      :aria-expanded="!collapsed"
      @click="$emit('toggle')"
    >
      <component :is="collapsed ? PanelLeftOpen : PanelLeftClose" :size="17" class="sidebar-item-icon" aria-hidden="true" />
      <span class="sidebar-item-label">{{ collapsed ? t('nav.expand') : t('nav.collapse') }}</span>
    </button>
  </aside>
</template>

<script setup lang="ts">
import { useI18n } from '@/composables/useI18n'
import { Info, type LucideIcon, PanelLeftClose, PanelLeftOpen } from '@lucide/vue'
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'

export interface SidebarNavItem {
  key: string
  label: string
  icon: LucideIcon
  to: string
  matches: string[]
  badge?: string
  section?: string
}

const props = defineProps<{
  items: SidebarNavItem[]
  collapsed: boolean
}>()

defineEmits<{
  help: []
  toggle: []
}>()

const { t } = useI18n()
const route = useRoute()
const navRef = ref<HTMLElement | null>(null)
const heading = computed(() => props.items[0]?.section || t('nav.workspace'))

function showsSection(item: SidebarNavItem, index: number): boolean {
  if (!item.section) return false
  if (props.items.every((entry) => entry.section === item.section)) return false
  if (index === 0) return true
  return props.items[index - 1]?.section !== item.section
}

function scrollActiveIntoView(): void {
  void nextTick(() => {
    const active = navRef.value?.querySelector<HTMLElement>('.sidebar-item--active')
    const container = navRef.value?.closest<HTMLElement>('.shell-sidebar')
    if (!active || !container) return
    // Scroll by mutating scrollTop instead of scrollIntoView(): Chrome moves
    // the sequential focus navigation starting point to the scrolled element,
    // which made the first Tab skip the skip link and the whole top bar.
    const activeRect = active.getBoundingClientRect()
    const containerRect = container.getBoundingClientRect()
    if (activeRect.top < containerRect.top) {
      container.scrollTop -= containerRect.top - activeRect.top
    } else if (activeRect.bottom > containerRect.bottom) {
      container.scrollTop += activeRect.bottom - containerRect.bottom
    }
  })
}

watch(
  () => route.path,
  () => scrollActiveIntoView(),
  { flush: 'post' }
)

onMounted(scrollActiveIntoView)

function isActive(matches: string[]): boolean {
  return matches.some((value) => {
    if (route.path === value) return true
    const prefix = value.endsWith('/') ? value : `${value}/`
    return route.path.startsWith(prefix)
  })
}
</script>

<style scoped>
.shell-sidebar {
  width: var(--sidebar-width);
  height: 100%;
  background: color-mix(in srgb, var(--card) 74%, var(--background));
  border-right: 1px solid var(--border-subtle);
  padding: var(--space-4) var(--space-3);
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  transition: width var(--transition-fast), padding var(--transition-fast);
  overflow-y: auto;
  flex-shrink: 0;
}

.shell-sidebar--collapsed {
  width: var(--sidebar-compact-width);
  padding: var(--space-4) var(--space-2);
}

.shell-sidebar--collapsed .sidebar-item {
  padding: var(--space-2);
  justify-content: center;
}

.shell-sidebar--collapsed .sidebar-item-indicator {
  display: none;
}

.shell-sidebar--collapsed .sidebar-item-label,
.shell-sidebar--collapsed .sidebar-badge,
.shell-sidebar--collapsed .sidebar-header-text {
  display: none;
}

.sidebar-header {
  width: 100%;
  padding: 0 var(--space-2);
  display: flex;
  align-items: center;
  min-height: 24px;
}

.sidebar-header-text {
  color: var(--text-muted);
  font-family: var(--font-family-sans);
  font-size: 10px;
  font-weight: var(--font-weight-semibold);
  letter-spacing: 0.12em;
  text-transform: uppercase;
  white-space: nowrap;
}

.sidebar-nav {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}

.sidebar-item {
  width: 100%;
  min-height: 42px;
  border-radius: 12px;
  padding: var(--space-2);
  display: flex;
  align-items: center;
  gap: var(--space-2);
  color: var(--text-secondary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  line-height: var(--line-height-tight);
  text-align: left;
  white-space: nowrap;
  position: relative;
  scroll-margin-block: var(--space-4);
  background: transparent;
  border: 1px solid transparent;
  cursor: pointer;
  transition:
    background-color var(--transition-fast),
    border-color var(--transition-fast),
    color var(--transition-fast);
}

.sidebar-section {
  padding: 0 var(--space-2);
  color: var(--text-muted);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-3xs);
  font-weight: var(--font-weight-semibold);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  white-space: nowrap;
}

.sidebar-section--hidden {
  display: none;
}

.sidebar-item:hover {
  background: var(--surface-hover);
  border-color: var(--border-subtle);
  color: var(--text-primary);
}

.sidebar-item:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: -2px;
}

.sidebar-item-indicator {
  display: none;
  position: absolute;
  left: 3px;
  width: 3px;
  height: 18px;
  border-radius: var(--radius-full);
  background: var(--primary);
}

.sidebar-item--active {
  background: linear-gradient(
    90deg,
    color-mix(in srgb, var(--primary) 20%, transparent),
    color-mix(in srgb, var(--primary) 8%, transparent)
  );
  border-color: color-mix(in srgb, var(--primary) 28%, transparent);
  color: var(--primary-text);
  font-weight: var(--font-weight-semibold);
}

.sidebar-item--active .sidebar-item-indicator {
  display: block;
}

.sidebar-item-icon {
  flex-shrink: 0;
}

.sidebar-item-label {
  flex: 1;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  line-height: var(--line-height-tight);
}

.sidebar-badge {
  min-width: 20px;
  height: 20px;
  border-radius: var(--radius-full);
  padding: 0 var(--space-1);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--card);
  border: 1px solid var(--border-subtle);
  color: var(--text-secondary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-3xs);
  font-variant-numeric: tabular-nums;
}

.sidebar-divider {
  width: 100%;
  height: 1px;
  background: var(--border-subtle);
  margin: var(--space-2) 0;
}

.sidebar-spacer {
  flex: 1;
}

@media (max-width: 1023px) {
  .shell-sidebar {
    display: none;
  }
}

@media (pointer: coarse) {
  .sidebar-item {
    min-height: var(--touch-target);
  }
}
</style>
