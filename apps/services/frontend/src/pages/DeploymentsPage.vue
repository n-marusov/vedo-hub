<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: Deployments page — aligned to design/gui-tree.yaml DeploymentsPage -->
<!-- @m4 — Wired to LIST_DEPLOYMENTS_QUERY via Apollo GraphQL -->
<template>
    <div class="dp-page" role="main" :aria-label="t('deployments.page_label')">
        <div class="dp-title-col">
            <div class="dp-breadcrumbs">
                <span class="dp-crumb">{{ t('nav.workspace') }}</span>
                <ChevronRight :size="12" class="dp-crumb-sep" />
                <span class="dp-crumb">{{ t('nav.deployments') }}</span>
            </div>
            <h1 class="dp-page-title">{{ t('nav.deployments') }}</h1>
            <label class="dp-stopped-filter">
                <input
                    v-model="includeStopped"
                    type="checkbox"
                    data-testid="deployments-show-stopped"
                    @change="fetchDeployments"
                />
                <span>{{ t('deployments.show_stopped') }}</span>
            </label>
        </div>

        <!-- @m4 Loading state -->
        <div v-if="loading" class="dp-section">
            <div class="skeleton-card" v-for="n in 3" :key="n">
                <div class="skeleton-line skeleton-line--wide"></div>
                <div class="skeleton-line skeleton-line--med"></div>
            </div>
        </div>

        <!-- @m4 Error state -->
        <div v-else-if="error" class="dp-section">
            <div class="error-state">
                <p>{{ t('deployments.load_error') }}</p>
                <button class="retry-btn" type="button" @click="fetchDeployments()">{{ t('common.retry') }}</button>
            </div>
        </div>

        <!-- @m4 Data state — pass API deployments to organism -->
        <Deployments v-else class="dp-section" :deployments="resolvedDeployments" @delete="handleDelete" />
    </div>
</template>

<script setup lang="ts">
import { type DeploymentInfo, listDeployments } from '@/api/deployments'
import Deployments from '@/components/organisms/Deployments.vue'
import { useI18n } from '@/composables/useI18n'
import { ChevronRight } from '@lucide/vue'
import { computed, onMounted, ref } from 'vue'

const { t } = useI18n()

// @m4 — Wire deployments via REST client
const loading = ref(false)
const error = ref<string | null>(null)
const depsData = ref<DeploymentInfo[]>([])
const includeStopped = ref(false)

async function fetchDeployments() {
  loading.value = true
  error.value = null
  try {
    depsData.value = await listDeployments(includeStopped.value)
  } catch (e: unknown) {
    error.value = e instanceof Error ? e.message : t('deployments.load_error')
  } finally {
    loading.value = false
  }
}

onMounted(fetchDeployments)

interface DeploymentEntry {
  id: string
  status: string
  url: string
  version: string
  ontologyId: string
  ontologyName: string
  deployedAt: string
  deployedBy: string
  stopped?: boolean
}

const resolvedDeployments = computed<DeploymentEntry[]>(() => {
  return depsData.value.map((d) => ({
    ...d,
    stopped: d.status === 'stopped'
  }))
})

function handleDelete(deploymentId: string): void {
  console.debug(
    JSON.stringify({
      level: 'debug',
      msg: 'deployments.delete',
      deploymentId,
      ts: new Date().toISOString()
    })
  )
  // In a full implementation, this would call a DELETE endpoint
  // For now, refetch the list to reflect the deletion
  fetchDeployments()
}
</script>

<style scoped>
.dp-page {
  padding: var(--space-6) var(--space-8);
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.dp-title-col {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.dp-breadcrumbs {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  flex-wrap: wrap;
}

.dp-crumb {
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  color: var(--text-muted);
}

.dp-crumb-sep {
  color: var(--text-muted);
  flex-shrink: 0;
}

.dp-page-title {
  margin: 0;
  font-family: var(--font-family-heading);
  font-size: var(--font-size-2xl);
  font-weight: var(--font-weight-semibold);
  letter-spacing: -0.02em;
  color: var(--text-primary);
}

.dp-section {
  width: 100%;
}

.skeleton-card {
  padding: var(--space-3) var(--space-4);
  border-bottom: 1px solid var(--border-default);
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  animation: pulse 1.5s ease-in-out infinite;
}

.skeleton-line {
  height: 12px;
  border-radius: var(--radius-sm);
  background: var(--muted);
}
.skeleton-line--wide { width: 70%; }
.skeleton-line--med { width: 40%; }

@keyframes pulse {
  0%, 100% { opacity: 0.45; }
  50% { opacity: 0.8; }
}

.error-state {
  padding: var(--space-8);
  text-align: center;
  font-family: var(--font-family-sans);
  font-size: var(--font-size-base);
  color: var(--text-secondary);
}

.retry-btn {
  margin-top: var(--space-3);
  min-height: var(--control-height-sm);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  padding: 0 var(--space-3);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  background: var(--card);
  color: var(--text-primary);
  cursor: pointer;
}

.retry-btn:hover { background: var(--surface-hover); }

.retry-btn:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

@media (max-width: 768px) {
  .dp-page { padding: var(--space-4); }
}
</style>
