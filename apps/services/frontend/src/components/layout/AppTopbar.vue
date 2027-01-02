<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: AppTopbar — Lattice topbar with brand, command search trigger, actions, theme and user menu -->
<template>
  <header class="shell-header" role="banner">
    <button
      class="header-menu-btn"
      type="button"
      :aria-label="t('nav.main_navigation')"
      aria-controls="mobile-nav-drawer"
      :aria-expanded="drawerOpen"
      :data-tooltip="t('ui_tooltips.menu')"
      @click="$emit('open-drawer')"
    >
      <Menu :size="18" aria-hidden="true" />
    </button>

    <button
      class="header-brand"
      type="button"
      :aria-label="t('header.go_dashboard')"
      :data-tooltip="t('ui_tooltips.brand')"
      @click="$emit('navigate', '/dashboard/home')"
    >
      <BrandLogo :size="28" decorative />
      <span class="header-brand-text">VEDO Core</span>
    </button>

    <div class="header-fill-spacer"></div>

    <div class="header-search" role="search" :aria-label="t('common.search')">
      <Search :size="15" class="header-search-icon" aria-hidden="true" />
      <input
        :value="searchQuery"
        class="header-search-input"
        type="search"
        :aria-label="t('common.search')"
        :data-tooltip="t('ui_tooltips.global_search')"
        :placeholder="t('header.search_placeholder')"
        @input="$emit('update:searchQuery', ($event.target as HTMLInputElement).value)"
        @keydown.enter="$emit('search')"
      />
      <span class="header-search-shortcut" aria-hidden="true">/</span>
    </div>

    <div class="header-fill-spacer"></div>

    <div class="header-actions" :aria-label="t('header.actions')">
      <DropdownMenu
        :items="createMenuItems"
        :label="t('header.create')"
        align="end"
        @open="logUiEvent('shell.create_menu.open', {}, 'debug')"
        @close="logUiEvent('shell.create_menu.close', {}, 'debug')"
        @select="onCreateSelect"
      >
        <template #trigger="{ attrs }">
          <button
            class="header-icon-btn"
            type="button"
            data-testid="header-create-trigger"
            :aria-label="t('header.create')"
            :disabled="!canCreate"
            :aria-disabled="!canCreate"
            :title="!canCreate ? t('permissions.read_only_hint') : undefined"
            :data-tooltip="!canCreate ? t('ui_tooltips.create_disabled') : t('ui_tooltips.create')"
            v-bind="attrs"
          >
            <Plus :size="15" aria-hidden="true" />
          </button>
        </template>
      </DropdownMenu>
      <span class="header-action-divider" aria-hidden="true"></span>
      <button
        class="header-combo-btn"
        type="button"
        :aria-label="`${t('nav.merge_requests')}: ${navCounts.mr}`"
        :data-tooltip="t('ui_tooltips.merge_requests')"
        @click="$emit('navigate', '/dashboard/merge_requests')"
      >
        <GitMerge :size="16" aria-hidden="true" />
        <span
          v-if="Number(navCounts.mr) > 0"
          :class="['header-pill-badge', { 'header-pill-badge--active': Number(navCounts.mr) > 0 }]"
          aria-hidden="true"
        >{{ navCounts.mr }}</span>
      </button>
      <button
        class="header-combo-btn"
        type="button"
        :aria-label="`${t('nav.comments')}: ${navCounts.comments}`"
        :data-tooltip="t('ui_tooltips.comments')"
        @click="$emit('navigate', '/comments')"
      >
        <MessageSquare :size="16" aria-hidden="true" />
        <span
          v-if="Number(navCounts.comments) > 0"
          :class="['header-pill-badge', { 'header-pill-badge--active': Number(navCounts.comments) > 0 }]"
          aria-hidden="true"
        >{{ navCounts.comments }}</span>
      </button>
      <button
        class="header-icon-btn header-search-trigger"
        type="button"
        :aria-label="t('common.search')"
        :data-tooltip="t('ui_tooltips.search_trigger')"
        data-testid="header-search-trigger"
        @click="$emit('open-search')"
      >
        <Search :size="16" aria-hidden="true" />
      </button>
      <button
        class="header-icon-btn header-help-btn"
        type="button"
        :aria-label="t('header.help')"
        :data-tooltip="t('ui_tooltips.help')"
        @click="$emit('help')"
      >
        <CircleHelp :size="16" aria-hidden="true" />
      </button>
      <button class="header-icon-btn" type="button" :aria-label="themeLabel" :data-tooltip="t('ui_tooltips.theme')" @click="$emit('toggle-theme')">
        <component :is="themeIcon" :size="16" aria-hidden="true" />
      </button>
      <DropdownMenu
        :items="userMenuItems"
        :label="t('header.user_menu')"
        align="end"
        @open="logUiEvent('shell.user_menu.open', {}, 'debug')"
        @close="logUiEvent('shell.user_menu.close', {}, 'debug')"
        @select="onUserMenuSelect"
      >
        <template #trigger="{ attrs }">
          <button
            class="header-avatar-menu"
            type="button"
            data-testid="header-user-trigger"
            :aria-label="t('header.user_menu')"
            :data-tooltip="t('ui_tooltips.user_menu')"
            v-bind="attrs"
          >
            <span class="header-avatar">
              <span v-if="displayInitials && displayInitials !== '?'" class="header-avatar-initials">{{ displayInitials }}</span>
              <User v-else :size="16" aria-hidden="true" />
            </span>
            <span v-if="displayName" class="header-user-name">{{ displayName }}</span>
            <ChevronDown :size="12" class="header-avatar-chevron" aria-hidden="true" />
          </button>
        </template>
      </DropdownMenu>
    </div>
  </header>
</template>

<script setup lang="ts">
import { logout as keycloakLogout } from '@/auth/keycloak'
import { logout as clearSession } from '@/auth/session'
import BrandLogo from '@/components/brand/BrandLogo.vue'
import DropdownMenu, {
  type DropdownMenuEntry,
  type DropdownMenuItem
} from '@/components/ui-kit/DropdownMenu.vue'
import { useI18n } from '@/composables/useI18n'
import { usePermissions } from '@/composables/usePermissions'
import { logUiEvent } from '@/utils/structured-logger'
import {
  ChevronDown,
  CircleHelp,
  GitMerge,
  Languages,
  LogOut,
  Menu,
  MessageSquare,
  Plus,
  Search,
  User
} from '@lucide/vue'
import { type Component, computed } from 'vue'
import { useRouter } from 'vue-router'

const props = defineProps<{
  searchQuery: string
  themeLabel: string
  themeIcon: Component
  displayName: string
  displayInitials: string
  navCounts: { mr: string; comments: string }
  drawerOpen: boolean
}>()

const emit = defineEmits<{
  'update:searchQuery': [value: string]
  search: []
  create: [target: string]
  help: []
  'toggle-theme': []
  'toggle-locale': []
  'open-search': []
  'open-drawer': []
  navigate: [to: string]
}>()

const { t, locale } = useI18n()
const { canCreateProjects, canCreateGroups } = usePermissions()
const router = useRouter()

const canCreate = computed(() => canCreateProjects.value || canCreateGroups.value)

const createMenuItems = computed<DropdownMenuEntry[]>(() => [
  {
    id: 'new-project',
    label: t('header.create_project'),
    icon: Plus,
    disabled: !canCreateProjects.value
  },
  {
    id: 'new-group',
    label: t('header.create_group'),
    icon: Plus,
    disabled: !canCreateGroups.value
  }
])

const userMenuItems = computed<DropdownMenuEntry[]>(() => [
  { id: 'user-info', label: props.displayName || t('header.user_menu'), disabled: true },
  { divider: true },
  {
    id: 'toggle-locale',
    label: `${t('header.language')}: ${locale.value === 'ru' ? 'English' : 'Русский'}`,
    icon: Languages
  },
  { divider: true },
  { id: 'sign-out', label: t('header.sign_out'), icon: LogOut, danger: true }
])

function onCreateSelect(item: DropdownMenuItem): void {
  emit('create', item.id)
}

function onUserMenuSelect(item: DropdownMenuItem): void {
  if (item.id === 'toggle-locale') {
    emit('toggle-locale')
    return
  }
  if (item.id !== 'sign-out') return
  logUiEvent('shell.user_menu.sign_out', {}, 'info')
  clearSession()
  const skipAuth = (window.__VEDO_CONFIG__?.SKIP_AUTH || 'false') === 'true'
  if (skipAuth) {
    void router.push('/login')
    return
  }
  keycloakLogout()
}
</script>

<style scoped>
.shell-header {
  position: relative;
  z-index: var(--z-sticky);
  flex-shrink: 0;
  height: var(--header-height);
  background: color-mix(in srgb, var(--card) 86%, transparent);
  backdrop-filter: blur(14px);
  border-bottom: 1px solid var(--border-subtle);
  padding: 0 var(--space-4);
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.header-menu-btn {
  display: none;
  width: var(--control-height-md);
  height: var(--control-height-md);
  align-items: center;
  justify-content: center;
  border-radius: var(--radius-md);
  color: var(--text-primary);
  transition: background-color var(--transition-fast);
}
.header-icon-btn.header-search-trigger {
  display: none;
}
.header-menu-btn:hover {
  background: var(--surface-hover);
}
.header-menu-btn:focus-visible,
.header-brand:focus-visible,
.header-icon-btn:focus-visible,
.header-combo-btn:focus-visible,
.header-avatar-menu:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.header-brand {
  height: var(--control-height-md);
  border-radius: var(--radius-md);
  padding: 0 var(--space-2);
  display: flex;
  align-items: center;
  gap: var(--space-2);
  cursor: pointer;
  color: var(--text-primary);
  transition: background-color var(--transition-fast);
}
.header-brand:hover {
  background: var(--surface-hover);
}

.header-fill-spacer {
  flex: 1;
  min-width: 0;
}

.header-brand-text {
  font-family: var(--font-family-sans);
  font-size: var(--font-size-base);
  font-weight: var(--font-weight-bold);
  letter-spacing: -0.02em;
  color: var(--foreground);
  white-space: nowrap;
}

.header-search {
  width: 440px;
  max-width: 38vw;
  height: var(--control-height-md);
  background: color-mix(in srgb, var(--surface-sunken) 66%, var(--card));
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-full);
  padding: 0 var(--space-3);
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-shrink: 1;
  transition:
    border-color var(--transition-fast),
    box-shadow var(--transition-fast),
    background-color var(--transition-fast);
}
.header-search:hover {
  border-color: var(--border-strong);
}
.header-search:focus-within {
  border-color: var(--border-focus);
  background: var(--card);
  box-shadow: var(--focus-ring);
}

.header-search-icon {
  color: var(--muted-foreground);
  flex-shrink: 0;
}

.header-search-input {
  flex: 1;
  min-width: 0;
  border: none;
  background: transparent;
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  color: var(--text-primary);
  outline: none;
}
.header-search-input::placeholder {
  color: var(--muted-foreground);
}

.header-search-shortcut {
  height: 22px;
  min-width: 22px;
  border-radius: 6px;
  border: 1px solid var(--border-subtle);
  background: var(--card);
  color: var(--text-secondary);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0 var(--space-1);
  font-family: var(--font-family-mono);
  font-size: var(--font-size-3xs);
  font-weight: var(--font-weight-semibold);
}

.header-actions {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  flex-shrink: 0;
}

.header-action-divider {
  width: 1px;
  height: 20px;
  background: var(--border-subtle);
  margin: 0 var(--space-1);
}

.header-icon-btn,
.header-avatar {
  width: var(--control-height-md);
  height: var(--control-height-md);
  border-radius: var(--radius-md);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--text-primary);
}

.header-icon-btn {
  background: transparent;
  border: 1px solid transparent;
  cursor: pointer;
  transition:
    background-color var(--transition-fast),
    border-color var(--transition-fast),
    color var(--transition-fast);
}
.header-icon-btn:hover {
  background: var(--surface-hover);
  border-color: var(--border-subtle);
}

.header-combo-btn {
  height: var(--control-height-md);
  border-radius: var(--radius-md);
  padding: 0 var(--space-2);
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  color: var(--text-primary);
  background: transparent;
  border: 1px solid transparent;
  cursor: pointer;
  transition:
    background-color var(--transition-fast),
    border-color var(--transition-fast);
}
.header-combo-btn:hover {
  background: var(--surface-hover);
  border-color: var(--border-subtle);
}

.header-pill-badge {
  min-width: 20px;
  height: 20px;
  border-radius: var(--radius-full);
  border: 1px solid var(--border-subtle);
  background: var(--card);
  color: var(--text-secondary);
  padding: 0 5px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-family: var(--font-family-sans);
  font-size: var(--font-size-3xs);
  font-weight: var(--font-weight-semibold);
  font-variant-numeric: tabular-nums;
}
.header-pill-badge--active {
  background: var(--primary-muted);
  border-color: transparent;
  color: var(--primary-text);
}

.header-avatar {
  border-radius: var(--radius-full);
  color: var(--primary-foreground);
  background: var(--gradient-primary);
  border: none;
}

.header-avatar-initials {
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  font-weight: var(--font-weight-bold);
  color: var(--primary-foreground);
}

.header-user-name {
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  color: var(--foreground);
  max-width: 120px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.header-avatar-menu {
  height: var(--control-height-md);
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  background: transparent;
  border: none;
  border-radius: var(--radius-md);
  cursor: pointer;
  padding: 0 var(--space-1);
  transition: background-color var(--transition-fast);
}

.header-avatar-menu:hover {
  background: var(--surface-hover);
}

.header-avatar-chevron {
  color: var(--muted-foreground);
}

@media (max-width: 1023px) {
  .header-menu-btn {
    display: inline-flex;
    width: var(--touch-target);
    height: var(--touch-target);
  }
  .header-icon-btn,
  .header-avatar {
    width: var(--touch-target);
    height: var(--touch-target);
  }
  .header-combo-btn {
    min-height: var(--touch-target);
  }
  .header-avatar-menu {
    min-width: var(--touch-target);
    min-height: var(--touch-target);
    justify-content: center;
  }
  .header-search {
    height: var(--touch-target);
  }
}

@media (max-width: 900px) {
  .shell-header {
    padding: 0 var(--space-3);
    gap: var(--space-2);
  }
  .header-search {
    flex: 1 1 140px;
    min-width: 0;
    max-width: none;
  }
  .header-brand-text,
  .header-user-name {
    display: none;
  }
}

@media (max-width: 640px) {
  .shell-header {
    padding: 0 var(--space-2);
    gap: var(--space-1);
  }
  .header-search,
  .header-combo-btn,
  .header-action-divider,
  .header-icon-btn.header-help-btn {
    display: none;
  }
  .header-icon-btn.header-search-trigger {
    display: inline-flex;
  }
}
</style>
