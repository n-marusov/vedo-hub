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
    />

    <ListPagePanel
      class="dp-section"
      testid="deployments-panel"
      :aria-label="t('deployments.region_label')"
    >
      <template #toolbar>
        <Checkbox
          v-model="includeStopped"
          :label="t('deployments.show_stopped')"
          input-class="dp-show-stopped"
          testid="page-deployments-show-stopped"
          :tooltip="t('ui_tooltips.deployments_show_stopped')"
          @update:model-value="fetchDeployments"
        />
      </template>

      <div
        v-if="loading"
        class="ui-list dp-list"
        role="status"
        aria-busy="true"
        data-testid="deployments-loading"
      >
        <span class="sr-only">{{ t('common.loading') }}</span>
        <div v-for="n in 3" :key="n" class="ui-list-skeleton-row dp-skeleton-row">
          <Skeleton :lines="2" :height="14" :width="65" />
        </div>
      </div>

      <div v-else-if="error" class="ui-list-state" data-testid="deployments-error-state">
        <ErrorState
          :title="t('deployments.load_error')"
          :message="error"
          :retry-label="t('common.retry')"
          retry-testid="deployments-retry"
          @retry="fetchDeployments()"
        />
      </div>

      <div v-else-if="resolvedDeployments.length === 0" class="ui-list-state" data-testid="deployments-empty">
        <EmptyState :title="t('deployments.empty')" :description="t('deployments.empty_hint')">
          <template #actions>
            <GhostButton size="sm" data-testid="deployments-refresh" :data-tooltip="t('ui_tooltips.deployments_refresh')" @click="fetchDeployments()">
              {{ t('common.refresh') }}
            </GhostButton>
          </template>
        </EmptyState>
      </div>

      <Deployments
        v-else
        :deployments="resolvedDeployments"
        :include-stopped="includeStopped"
        @delete="handleDelete"
      />
    </ListPagePanel>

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
import ListPagePanel from '@/components/layout/ListPagePanel.vue'
import PageHeader from '@/components/layout/PageHeader.vue'
import PageShell from '@/components/layout/PageShell.vue'
import Deployments from '@/components/organisms/Deployments.vue'
import Checkbox from '@/components/ui-kit/Checkbox.vue'
import ConfirmDialog from '@/components/ui-kit/ConfirmDialog.vue'
import EmptyState from '@/components/ui-kit/EmptyState.vue'
import ErrorState from '@/components/ui-kit/ErrorState.vue'
import GhostButton from '@/components/ui-kit/GhostButton.vue'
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
.dp-list {
  display: flex;
  flex-direction: column;
}
</style>
