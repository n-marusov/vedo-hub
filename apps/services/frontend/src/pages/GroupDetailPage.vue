<template>
  <div class="group-detail-page" role="main" :aria-label="t('groups.detail_page_label')">
    <!-- Loading -->
    <div v-if="loading" class="gdp-state">
      <Loader :size="24" class="gdp-spinner" />
      <span>{{ t('common.loading') }}</span>
    </div>

    <!-- Error -->
    <div v-else-if="error" class="gdp-state gdp-state--error" role="alert">
      <span>{{ error }}</span>
      <button class="gdp-retry-btn" type="button" @click="fetchGroup">{{ t('groups.retry') }}</button>
    </div>

    <!-- Data -->
    <template v-else-if="group">
      <!-- Breadcrumbs -->
      <div class="gdp-breadcrumbs">
        <router-link to="/dashboard/home" class="gdp-breadcrumb-link">{{ t('groups.breadcrumb_workspace') }}</router-link>
        <ChevronRight :size="12" class="gdp-breadcrumb-sep" />
        <router-link to="/dashboard/groups" class="gdp-breadcrumb-link">{{ t('groups.breadcrumb_groups') }}</router-link>
        <ChevronRight :size="12" class="gdp-breadcrumb-sep" />
        <span class="gdp-breadcrumb-current">{{ group.name }}</span>
      </div>

      <!-- Header -->
      <div class="gdp-header">
        <div class="gdp-name-row">
          <FolderTree :size="24" class="gdp-folder-icon" />
          <h1 class="gdp-title">{{ group.name }}</h1>
          <span :class="['gdp-vis-badge', `gdp-vis-badge--${group.visibility}`]">
            <component :is="visIcon" :size="12" />
            {{ visibilityLabel(group.visibility) }}
          </span>
        </div>
        <p v-if="group.description" class="gdp-desc">{{ group.description }}</p>
      </div>

      <!-- Stats -->
      <div class="gdp-stats">
        <div class="gdp-stat">
          <FolderTree :size="14" />
          <span>{{ group.childGroups?.length ?? 0 }} {{ t('groups.subgroups') }}</span>
        </div>
        <div class="gdp-stat">
          <Folder :size="14" />
          <span>{{ group.projectCount }} {{ t('groups.projects') }}</span>
        </div>
        <div class="gdp-stat">
          <Users :size="14" />
          <span>{{ group.memberCount }} {{ t('groups.members') }}</span>
        </div>
      </div>

      <!-- Back button -->
      <router-link to="/dashboard/groups" class="gdp-back-btn">
        ← {{ t('groups.breadcrumb_groups') }}
      </router-link>
    </template>
  </div>
</template>

<script setup lang="ts">
import { type GroupInfo, getGroup } from '@/api/org'
import { useI18n } from '@/composables/useI18n'
import { ChevronRight, Folder, FolderTree, Globe, Loader, Lock, Shield, Users } from '@lucide/vue'
import type { Component } from 'vue'
import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'

const { t } = useI18n()
const route = useRoute()

const loading = ref(false)
const error = ref<string | null>(null)
const group = ref<GroupInfo | null>(null)

const visIconMap: Record<string, Component> = {
  private: Lock,
  internal: Shield,
  public: Globe
}

const visIcon = computed(() => visIconMap[group.value?.visibility || ''] || Globe)

function visibilityLabel(visibility: string): string {
  const key = `groups.visibility_${visibility}`
  const label = t(key)
  return label === key ? visibility : label
}

async function fetchGroup() {
  const id = route.params.id as string
  if (!id) return

  loading.value = true
  error.value = null

  console.info(
    JSON.stringify({
      event: 'GroupDetailPage.fetch',
      group_id: id,
      ts: new Date().toISOString()
    })
  )

  try {
    group.value = await getGroup(id)
    console.info(
      JSON.stringify({
        event: 'GroupDetailPage.success',
        group_id: id,
        name: group.value.name,
        ts: new Date().toISOString()
      })
    )
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err)
    error.value = msg || t('groups.load_error')
    console.error(
      JSON.stringify({
        event: 'GroupDetailPage.error',
        group_id: id,
        error: msg,
        ts: new Date().toISOString()
      })
    )
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  fetchGroup()
})
</script>

<style scoped>
.group-detail-page {
  padding: var(--space-6) var(--space-8);
  max-width: 840px;
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.gdp-breadcrumbs {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  flex-wrap: wrap;
}

.gdp-breadcrumb-link {
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  color: var(--text-muted);
  text-decoration: none;
}

.gdp-breadcrumb-link:hover {
  color: var(--text-primary);
  text-decoration: none;
}

.gdp-breadcrumb-current {
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  font-weight: var(--font-weight-medium);
  color: var(--text-primary);
}

.gdp-breadcrumb-sep {
  color: var(--text-muted);
  flex-shrink: 0;
}

.gdp-header {
  margin: 0;
}

.gdp-name-row {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  margin-bottom: var(--space-2);
  flex-wrap: wrap;
}

.gdp-folder-icon {
  color: var(--text-muted);
  flex-shrink: 0;
}

.gdp-title {
  margin: 0;
  font-family: var(--font-family-heading);
  font-size: var(--font-size-3xl);
  font-weight: var(--font-weight-semibold);
  letter-spacing: -0.02em;
  color: var(--text-primary);
}

.gdp-vis-badge {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  padding: 2px var(--space-2);
  border-radius: var(--radius-full);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  font-weight: var(--font-weight-medium);
  text-transform: capitalize;
}

.gdp-vis-badge--private {
  background: var(--status-warning-bg);
  color: var(--warning);
}

.gdp-vis-badge--internal {
  background: var(--status-info-bg);
  color: var(--info);
}

.gdp-vis-badge--public {
  background: var(--status-success-bg);
  color: var(--success);
}

.gdp-desc {
  margin: 0;
  font-family: var(--font-family-sans);
  font-size: var(--font-size-base);
  line-height: var(--line-height-normal);
  color: var(--text-secondary);
}

.gdp-stats {
  display: flex;
  gap: var(--space-6);
  flex-wrap: wrap;
  padding: var(--space-4);
  border-radius: var(--radius-lg);
  background: var(--card);
  border: 1px solid var(--border-default);
  box-shadow: var(--shadow-sm);
}

.gdp-stat {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  color: var(--text-secondary);
}

.gdp-stat svg {
  color: var(--text-muted);
}

.gdp-back-btn {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  min-height: var(--control-height-md);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  color: var(--primary-text);
  text-decoration: none;
}

.gdp-back-btn:hover {
  text-decoration: underline;
}

.gdp-back-btn:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.gdp-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-16) 0;
  font-family: var(--font-family-sans);
  font-size: var(--font-size-base);
  color: var(--text-secondary);
}

.gdp-state--error {
  color: var(--destructive-text);
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

.gdp-spinner {
  animation: spin 1s linear infinite;
  color: var(--text-muted);
}

.gdp-retry-btn {
  min-height: var(--control-height-md);
  border-radius: var(--radius-md);
  border: 1px solid var(--border-default);
  background: var(--card);
  color: var(--text-primary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  padding: 0 var(--space-4);
  cursor: pointer;
}

.gdp-retry-btn:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

@media (prefers-reduced-motion: reduce) {
  .gdp-spinner { animation: none; }
}

@media (max-width: 768px) {
  .group-detail-page { padding: var(--space-4); }
}
</style>
