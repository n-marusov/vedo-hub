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
      @click="$emit('open-drawer')"
    >
      <Menu :size="18" aria-hidden="true" />
    </button>

    <button
      class="header-brand"
      type="button"
      :aria-label="t('header.go_dashboard')"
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
        :placeholder="t('header.search_placeholder')"
        @input="$emit('update:searchQuery', ($event.target as HTMLInputElement).value)"
        @keydown.enter="$emit('search')"
      />
      <span class="header-search-shortcut" aria-hidden="true">/</span>
    </div>

    <div class="header-fill-spacer"></div>

    <div class="header-actions" :aria-label="t('header.actions')">
      <button class="header-icon-btn" type="button" :aria-label="t('header.create')" @click="$emit('create')">
        <Plus :size="15" aria-hidden="true" />
      </button>
      <span class="header-action-divider" aria-hidden="true"></span>
      <button
        class="header-combo-btn"
        type="button"
        :aria-label="t('nav.merge_requests')"
        @click="$emit('navigate', '/dashboard/merge_requests')"
      >
        <GitMerge :size="16" aria-hidden="true" />
        <span class="header-pill-badge">{{ navCounts.mr }}</span>
      </button>
      <button
        class="header-combo-btn"
        type="button"
        :aria-label="t('nav.comments')"
        @click="$emit('navigate', '/comments')"
      >
        <MessageSquare :size="16" aria-hidden="true" />
        <span class="header-pill-badge">{{ navCounts.comments }}</span>
      </button>
      <button class="header-icon-btn" type="button" :aria-label="t('header.help')" @click="$emit('help')">
        <CircleHelp :size="16" aria-hidden="true" />
      </button>
      <button class="header-icon-btn" type="button" :aria-label="themeLabel" @click="$emit('toggle-theme')">
        <component :is="themeIcon" :size="16" aria-hidden="true" />
      </button>
      <button class="header-avatar-menu" type="button" :aria-label="t('header.user_menu')">
        <span class="header-avatar">
          <span v-if="displayInitials && displayInitials !== '?'" class="header-avatar-initials">{{ displayInitials }}</span>
          <User v-else :size="16" aria-hidden="true" />
        </span>
        <span v-if="displayName" class="header-user-name">{{ displayName }}</span>
        <ChevronDown :size="12" class="header-avatar-chevron" aria-hidden="true" />
      </button>
    </div>
  </header>
</template>

<script setup lang="ts">
import BrandLogo from "@/components/brand/BrandLogo.vue";
import { useI18n } from "@/composables/useI18n";
import {
	ChevronDown,
	CircleHelp,
	GitMerge,
	Menu,
	MessageSquare,
	Plus,
	Search,
	User,
} from "@lucide/vue";
import type { Component } from "vue";

defineProps<{
	searchQuery: string;
	themeLabel: string;
	themeIcon: Component;
	displayName: string;
	displayInitials: string;
	navCounts: { mr: string; comments: string };
	drawerOpen: boolean;
}>();

defineEmits<{
	"update:searchQuery": [value: string];
	search: [];
	create: [];
	help: [];
	"toggle-theme": [];
	"open-drawer": [];
	navigate: [to: string];
}>();

const { t } = useI18n();
</script>

<style scoped>
.shell-header {
  flex-shrink: 0;
  height: var(--header-height);
  background: var(--card);
  border-bottom: 1px solid var(--border);
  padding: 0 var(--space-4);
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.header-menu-btn {
  display: none;
  width: 36px;
  height: 36px;
  align-items: center;
  justify-content: center;
  border-radius: var(--radius-md);
  color: var(--text-primary);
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
  height: 36px;
  border-radius: var(--radius-md);
  padding: 0 var(--space-2);
  display: flex;
  align-items: center;
  gap: var(--space-2);
  cursor: pointer;
  color: var(--text-primary);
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
  font-weight: var(--font-weight-semibold);
  color: var(--foreground);
  white-space: nowrap;
}

.header-search {
  width: 480px;
  max-width: 40vw;
  height: 36px;
  background: var(--surface-sunken);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  padding: 0 var(--space-3);
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-shrink: 1;
  transition: border-color var(--transition-fast), box-shadow var(--transition-fast);
}
.header-search:focus-within {
  border-color: var(--border-focus);
  box-shadow: 0 0 0 3px var(--primary-muted);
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
  color: var(--foreground);
  outline: none;
}
.header-search-input::placeholder {
  color: var(--muted-foreground);
}

.header-search-shortcut {
  height: 22px;
  min-width: 22px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border);
  background: var(--muted);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0 var(--space-1);
  font-family: var(--font-family-mono);
  font-size: var(--font-size-xs);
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
  background: var(--border);
  margin: 0 var(--space-1);
}

.header-icon-btn,
.header-avatar {
  width: 34px;
  height: 34px;
  border-radius: var(--radius-md);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--text-primary);
}

.header-icon-btn {
  background: transparent;
  border: none;
  cursor: pointer;
  transition: background-color var(--transition-fast);
}
.header-icon-btn:hover {
  background: var(--surface-hover);
}

.header-combo-btn {
  height: 34px;
  border-radius: var(--radius-md);
  padding: 0 var(--space-2);
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  color: var(--text-primary);
  background: transparent;
  border: none;
  cursor: pointer;
  transition: background-color var(--transition-fast);
}
.header-combo-btn:hover {
  background: var(--surface-hover);
}

.header-pill-badge {
  min-width: 18px;
  height: 18px;
  border-radius: var(--radius-full);
  border: 1px solid var(--border);
  background: var(--muted);
  padding: 0 5px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-family: var(--font-family-mono);
  font-size: 10px;
  font-weight: var(--font-weight-semibold);
}

.header-avatar {
  border-radius: var(--radius-full);
  color: var(--muted-foreground);
  background: var(--muted);
  border: 1px solid var(--border);
}

.header-avatar-initials {
  font-family: var(--font-family-mono);
  font-size: var(--font-size-xs);
  font-weight: var(--font-weight-bold);
  color: var(--primary-text);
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
  height: 36px;
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  background: transparent;
  border: none;
  cursor: pointer;
  padding: 0;
}

.header-avatar-chevron {
  color: var(--muted-foreground);
}

@media (max-width: 1023px) {
  .header-menu-btn {
    display: inline-flex;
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
  .header-action-divider {
    display: none;
  }
}
</style>
