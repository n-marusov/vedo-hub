<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: Deployments page — aligned to design/gui-tree.yaml DeploymentsPage -->
<!-- @m4 — Wired to LIST_DEPLOYMENTS_QUERY via Apollo GraphQL -->
<template>
    <PageShell class="dp-page" :aria-label="t('deployments.page_label')">
        <PageHeader
            :icon="Cloud"
            title-class="dp-page-title"
            :title="t('nav.deployments')"
            :hint="t('deployments.page_hint')"
            :breadcrumbs="[
                { label: t('nav.workspace'), to: '/dashboard/home' },
                { label: t('nav.projects'), to: '/dashboard/projects' },
                { label: t('nav.deployments') }
            ]"
        >
            <template #actions>
                <label class="dp-stopped-filter">
                    <input
                        v-model="includeStopped"
                        type="checkbox"
                        class="dp-show-stopped"
                        data-testid="page-deployments-show-stopped"
                        @change="fetchDeployments"
                    />
                    <span>{{ t('deployments.show_stopped') }}</span>
                </label>
            </template>
        </PageHeader>

        <!-- @m4 Loading state -->
        <div
            v-if="loading"
            class="dp-section"
            role="status"
            aria-busy="true"
            data-testid="deployments-loading"
        >
            <span class="sr-only">{{ t('common.loading') }}</span>
            <div class="skeleton-card" v-for="n in 3" :key="n">
                <Skeleton :lines="2" :height="14" :width="65" />
            </div>
        </div>

        <!-- @m4 Error state -->
        <div v-else-if="error" class="dp-section" data-testid="deployments-error-state">
            <ErrorState
                :title="t('deployments.load_error')"
                :message="error"
                :retry-label="t('common.retry')"
                retry-testid="deployments-retry"
                @retry="fetchDeployments()"
            />
        </div>

        <!-- @m4 Empty state -->
        <div v-else-if="resolvedDeployments.length === 0" class="dp-section" data-testid="deployments-empty">
            <EmptyState :title="t('deployments.empty')" :description="t('deployments.empty_hint')">
                <template #actions>
                    <button class="retry-btn" type="button" data-testid="deployments-refresh" @click="fetchDeployments()">
                        {{ t('common.refresh') }}
                    </button>
                </template>
            </EmptyState>
        </div>

        <!-- @m4 Data state — pass API deployments to organism -->
        <Deployments
            v-else
            class="dp-section"
            :deployments="resolvedDeployments"
            :include-stopped="includeStopped"
            @delete="handleDelete"
        />

        <ConfirmDialog
            :open="pendingDeleteId !== null"
            :title="t('deployments.delete_confirm_title')"
            :description="t('deployments.delete_confirm_description', { id: pendingDeleteId || '' })"
            test-id="deployment-delete-confirm"
            @confirm="confirmDelete"
            @cancel="pendingDeleteId = null"
        />
    </PageShell>
</template>

<script setup lang="ts">
import { type DeploymentInfo, deleteDeployment, listDeployments } from '@/api/deployments'
import PageHeader from '@/components/layout/PageHeader.vue'
import PageShell from '@/components/layout/PageShell.vue'
import Deployments from '@/components/organisms/Deployments.vue'
import ConfirmDialog from '@/components/ui-kit/ConfirmDialog.vue'
import EmptyState from '@/components/ui-kit/EmptyState.vue'
import ErrorState from '@/components/ui-kit/ErrorState.vue'
import Skeleton from '@/components/ui-kit/Skeleton.vue'
import { useI18n } from '@/composables/useI18n'
import { logUiEvent } from '@/utils/structured-logger'
import { describeApiError, errorCodeOf } from '@/utils/user-facing-error'
import { Cloud } from '@lucide/vue'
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
    error.value = describeApiError(e, t, 'deployments')
    logUiEvent('deployments.load.failed', { errorCode: errorCodeOf(e) }, 'debug')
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
  commitId?: string
  ontologyId: string
  ontologyName: string
  deployedAt: string
  deployedBy: string
  stopped?: boolean
  failureReason?: string | null
  previousVersion?: string | null
  previousAvailable?: boolean
}

const resolvedDeployments = computed<DeploymentEntry[]>(() => {
  return depsData.value.map((d) => ({
    ...d,
    stopped: d.status === 'stopped'
  }))
})

const pendingDeleteId = ref<string | null>(null)

function handleDelete(deploymentId: string): void {
  pendingDeleteId.value = deploymentId
}

async function confirmDelete(): Promise<void> {
  const deploymentId = pendingDeleteId.value
  pendingDeleteId.value = null
  if (!deploymentId) return
  try {
    await deleteDeployment(deploymentId)
    logUiEvent('deployments.delete.success', { deploymentId }, 'info')
    await fetchDeployments()
  } catch (e: unknown) {
    error.value = describeApiError(e, t, 'deployments')
    logUiEvent('deployments.delete.failed', { deploymentId, errorCode: errorCodeOf(e) }, 'warn')
  }
}
</script>

<style scoped>
.dp-show-stopped,
.dp-checkbox {
  width: var(--target-min-size);
  height: var(--target-min-size);
  accent-color: var(--primary);
}

.dp-stopped-filter {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  min-height: var(--control-height-md);
  padding: 0 var(--space-3);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background: var(--surface-sunken);
  font-size: var(--font-size-sm);
  color: var(--text-secondary);
  cursor: pointer;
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

</style>
