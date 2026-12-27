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
                <Checkbox
                    v-model="includeStopped"
                    :label="t('deployments.show_stopped')"
                    input-class="dp-show-stopped"
                    testid="page-deployments-show-stopped"
                    @update:model-value="fetchDeployments"
                />
            </template>
        </PageHeader>

        <!-- @m4 Loading state -->
        <Panel
            v-if="loading"
            class="dp-section"
            flush
            role="status"
            aria-busy="true"
            data-testid="deployments-loading"
        >
            <span class="sr-only">{{ t('common.loading') }}</span>
            <div class="dp-skeleton-row" v-for="n in 3" :key="n">
                <Skeleton :lines="2" :height="14" :width="65" />
            </div>
        </Panel>

        <!-- @m4 Error state -->
        <Panel v-else-if="error" class="dp-section" data-testid="deployments-error-state">
            <ErrorState
                :title="t('deployments.load_error')"
                :message="error"
                :retry-label="t('common.retry')"
                retry-testid="deployments-retry"
                @retry="fetchDeployments()"
            />
        </Panel>

        <!-- @m4 Empty state -->
        <Panel v-else-if="resolvedDeployments.length === 0" class="dp-section" data-testid="deployments-empty">
            <EmptyState :title="t('deployments.empty')" :description="t('deployments.empty_hint')">
                <template #actions>
                    <GhostButton size="sm" data-testid="deployments-refresh" @click="fetchDeployments()">
                        {{ t('common.refresh') }}
                    </GhostButton>
                </template>
            </EmptyState>
        </Panel>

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
import Checkbox from '@/components/ui-kit/Checkbox.vue'
import ConfirmDialog from '@/components/ui-kit/ConfirmDialog.vue'
import EmptyState from '@/components/ui-kit/EmptyState.vue'
import ErrorState from '@/components/ui-kit/ErrorState.vue'
import GhostButton from '@/components/ui-kit/GhostButton.vue'
import Panel from '@/components/ui-kit/Panel.vue'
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
.dp-section {
  width: 100%;
}

.dp-skeleton-row {
  padding: var(--space-3) var(--space-4);
  border-bottom: 1px solid var(--border-subtle);
}

.dp-skeleton-row:last-child {
  border-bottom: none;
}
</style>
