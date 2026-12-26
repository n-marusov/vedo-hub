<!-- @ctx: Agent sandbox page — sandbox list/detail, draft acceptance with semantic diff, gate and policy status (US-agent.sandbox.create-draft) -->
<template>
  <PageShell class="agent-page" width="narrow" :aria-label="t('agent.sandbox_page_label')">
    <PageHeader
      :icon="Bot"
      :eyebrow="t('agent.policy_label')"
      :title="t('agent.sandbox_title')"
      :hint="t('agent.sandbox_page_hint')"
      :breadcrumbs="[
        { label: t('nav.workspace'), to: '/dashboard/home' },
        { label: t('nav.projects'), to: '/dashboard/projects' },
        { label: projectLabel, to: projectId ? `/project/${projectId}/overview` : '/dashboard/home' },
        { label: t('agent.sandbox_title') }
      ]"
    >
      <template #actions>
        <router-link
          class="agent-page__link"
          :to="{ path: '/organization/agent-policy', query: { project: projectId } }"
          data-testid="agent-policy-link"
        >
          {{ t("agent.policy_title") }}
        </router-link>
      </template>
    </PageHeader>

    <p class="agent-page__boundary" data-testid="agent-page-boundary">
      {{ t("agent.policy_boundary") }}
    </p>

    <AgentSandboxPanel
      :sandboxes="sandboxSummaries"
      :loading="loading"
      :error="listError"
      :creating="creating"
      @open="openSandbox"
      @create="onCreateSandbox"
      @retry="loadSandboxes"
    />

    <section v-if="selectedSandbox" class="agent-detail" data-testid="agent-sandbox-detail">
      <header class="agent-detail__header">
        <div>
          <h2 class="agent-detail__title">{{ selectedSandbox.name }}</h2>
          <p class="agent-detail__meta">
            {{ selectedSandbox.branch_name }} · {{ sandboxStatusLabel(selectedSandbox.status, t) }} · {{ t("agent.sandbox_policy_version", { version: selectedSandbox.policy_version }) }}
          </p>
        </div>
        <PrimaryButton
          :loading="gating"
          data-testid="agent-run-gate"
          @click="onRunGate"
        >
          {{ t("agent.gate_button") }}
        </PrimaryButton>
      </header>

      <p v-if="gateMessage" class="agent-detail__message" role="status" data-testid="agent-gate-result">
        {{ gateMessage }}
      </p>
      <p v-if="actionError" class="agent-detail__error" role="alert">{{ actionError }}</p>

      <p v-if="!selectedSandbox.proposals?.length" class="agent-detail__empty">
        {{ t("agent.no_proposals") }}
      </p>
      <ul v-else class="agent-detail__proposals" role="list">
        <li
          v-for="proposal in selectedSandbox.proposals"
          :key="proposal.id"
          class="agent-proposal"
          :data-testid="`agent-proposal-${proposal.id}`"
        >
          <div class="agent-proposal__header">
            <span class="agent-proposal__type">{{ entityTypeLabel(proposal.entity_type, t) }}</span>
            <Badge :text="sandboxStatusLabel(proposal.status, t)" :variant="statusVariant(proposal.status)" />
            <span class="agent-proposal__branch">{{ proposal.branch_name }}</span>
          </div>
          <pre class="agent-proposal__diff" data-testid="agent-proposal-diff">{{ diffText(proposal) }}</pre>
          <p v-if="proposal.gate_decision" class="agent-proposal__gate">
            {{ t("agent.gate_result_line", { decision: sandboxStatusLabel(proposal.gate_decision.decision, t), actor: proposal.gate_decision.gate_actor }) }}
          </p>
          <button
            v-if="proposal.status === 'merged' || proposal.status === 'gate_passed'"
            type="button"
            class="agent-proposal__accept"
            :data-testid="`agent-accept-${proposal.id}`"
            :disabled="acceptingId === proposal.id"
            @click="onAccept(proposal.id)"
          >
            {{ t("agent.accept_button") }}
          </button>
          <span v-if="proposal.accepted_by" class="agent-proposal__accepted" data-testid="agent-accepted-by">
            {{ t("agent.accepted_by", { user: proposal.accepted_by }) }}
          </span>
        </li>
      </ul>
    </section>
  </PageShell>
</template>

<script setup lang="ts">
import {
  type AgentProposal,
  type AgentSandbox,
  acceptProposal,
  createSandbox,
  getSandbox,
  listSandboxes,
  runDeterministicGate
} from '@/api/agent'
import PageHeader from '@/components/layout/PageHeader.vue'
import PageShell from '@/components/layout/PageShell.vue'
import AgentSandboxPanel, {
  type SandboxSummary
} from '@/components/organisms/AgentSandboxPanel.vue'
import Badge from '@/components/ui-kit/Badge.vue'
import PrimaryButton from '@/components/ui-kit/PrimaryButton.vue'
import { useI18n } from '@/composables/useI18n'
import { useProjectContext } from '@/composables/useProjectContext'
import { entityTypeLabel, sandboxStatusLabel } from '@/utils/presentation'
import { logUiEvent } from '@/utils/structured-logger'
import { describeApiError, errorCodeOf } from '@/utils/user-facing-error'
import { Bot } from '@lucide/vue'
import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'

const route = useRoute()
const { t } = useI18n()
const projectId = computed(() => String(route.params.id ?? ''))
const { label: projectLabel } = useProjectContext(projectId)

const sandboxes = ref<AgentSandbox[]>([])
const loading = ref(false)
const creating = ref(false)
const gating = ref(false)
const listError = ref<string | null>(null)
const actionError = ref<string | null>(null)
const gateMessage = ref<string | null>(null)
const selectedSandbox = ref<AgentSandbox | null>(null)
const acceptingId = ref<string | null>(null)

const sandboxSummaries = computed<SandboxSummary[]>(() =>
  sandboxes.value.map((s) => ({
    id: s.id,
    name: s.name,
    branch: s.branch_name,
    status: s.status,
    updatedAt: s.updated_at
  }))
)

async function loadSandboxes(): Promise<void> {
  if (!projectId.value) return
  loading.value = true
  listError.value = null
  try {
    sandboxes.value = await listSandboxes(projectId.value)
    if (selectedSandbox.value) {
      await openSandbox(selectedSandbox.value.id)
    }
  } catch (err) {
    listError.value = describeApiError(err, t, 'agent-sandbox')
    logUiEvent('agent.sandbox.load_failed', { errorCode: errorCodeOf(err) }, 'debug')
  } finally {
    loading.value = false
  }
}

async function openSandbox(id: string): Promise<void> {
  actionError.value = null
  try {
    selectedSandbox.value = await getSandbox(projectId.value, id)
  } catch (err) {
    actionError.value = describeApiError(err, t, 'agent-sandbox')
    logUiEvent('agent.sandbox.open_failed', { errorCode: errorCodeOf(err) }, 'debug')
  }
}

async function onCreateSandbox(): Promise<void> {
  creating.value = true
  listError.value = null
  try {
    const created = await createSandbox(projectId.value, {
      name: `sandbox-${sandboxes.value.length + 1}`
    })
    sandboxes.value = [...sandboxes.value, created]
    await openSandbox(created.id)
  } catch (err) {
    listError.value = describeApiError(err, t, 'agent-sandbox')
    logUiEvent('agent.sandbox.create_failed', { errorCode: errorCodeOf(err) }, 'debug')
  } finally {
    creating.value = false
  }
}

async function onRunGate(): Promise<void> {
  if (!selectedSandbox.value) return
  gating.value = true
  actionError.value = null
  gateMessage.value = null
  try {
    const result = await runDeterministicGate(projectId.value, selectedSandbox.value.id)
    gateMessage.value = t('agent.gate_completed', {
      decision: result.decision,
      actor: result.gate_actor,
      version: result.policy_version
    })
    await openSandbox(selectedSandbox.value.id)
  } catch (err) {
    actionError.value = describeApiError(err, t, 'agent-sandbox')
    logUiEvent('agent.sandbox.gate_failed', { errorCode: errorCodeOf(err) }, 'debug')
  } finally {
    gating.value = false
  }
}

async function onAccept(proposalId: string): Promise<void> {
  if (!selectedSandbox.value) return
  acceptingId.value = proposalId
  actionError.value = null
  try {
    const accepted = await acceptProposal(projectId.value, selectedSandbox.value.id, proposalId)
    selectedSandbox.value = {
      ...selectedSandbox.value,
      proposals: (selectedSandbox.value.proposals ?? []).map((p) =>
        p.id === proposalId ? accepted : p
      )
    }
  } catch (err) {
    actionError.value = describeApiError(err, t, 'agent-sandbox')
    logUiEvent('agent.sandbox.accept_failed', { errorCode: errorCodeOf(err) }, 'debug')
  } finally {
    acceptingId.value = null
  }
}

function statusVariant(status: string): 'default' | 'success' | 'warning' | 'error' | 'info' {
  if (status === 'merged' || status === 'accepted' || status === 'gate_passed') return 'success'
  if (status === 'gate_rejected') return 'error'
  if (status === 'draft') return 'warning'
  return 'default'
}

function diffText(proposal: AgentProposal): string {
  const payload = JSON.stringify(proposal.payload, null, 2)
  return `+ ${proposal.entity_type}: ${payload}`
}

onMounted(loadSandboxes)
</script>

<style scoped>
.agent-page__link {
  display: inline-flex;
  align-items: center;
  min-height: var(--target-min-size);
  font-size: var(--font-size-sm);
  color: var(--primary);
}

.agent-page__boundary {
  margin: 0;
  padding: 8px 12px;
  border: 1px solid var(--border-default);
  border-radius: 8px;
  background: var(--surface-secondary);
  font-size: var(--font-size-xs);
  color: var(--text-secondary);
}

.agent-detail {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 12px;
  border: 1px solid var(--border-default);
  border-radius: 8px;
}

.agent-detail__header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
}

.agent-detail__title {
  margin: 0;
  font-size: var(--font-size-base);
}

.agent-detail__meta {
  margin: 4px 0 0;
  font-size: var(--font-size-xs);
  color: var(--text-muted);
}

.agent-detail__message {
  margin: 0;
  font-size: var(--font-size-sm);
  color: var(--status-success);
}

.agent-detail__error {
  margin: 0;
  font-size: var(--font-size-sm);
  color: var(--status-error);
}

.agent-detail__empty {
  margin: 0;
  font-size: var(--font-size-sm);
  color: var(--text-muted);
}

.agent-detail__proposals {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.agent-proposal {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px;
  border: 1px solid var(--border-default);
  border-radius: 8px;
  background: var(--card);
}

.agent-proposal__header {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.agent-proposal__type {
  font-weight: 600;
  font-size: var(--font-size-sm);
}

.agent-proposal__branch {
  font-size: var(--font-size-xs);
  color: var(--text-muted);
}

.agent-proposal__diff {
  margin: 0;
  padding: 8px;
  border-radius: 6px;
  background: var(--surface-secondary);
  font-family: var(--font-family-mono);
  font-size: var(--font-size-xs);
  white-space: pre-wrap;
}

.agent-proposal__gate,
.agent-proposal__accepted {
  margin: 0;
  font-size: var(--font-size-xs);
  color: var(--text-muted);
}

.agent-proposal__accept {
  align-self: flex-start;
  padding: 6px 12px;
  border: 0;
  border-radius: 6px;
  background: var(--primary);
  color: var(--text-inverse);
  font-size: var(--font-size-xs);
  cursor: pointer;
}
</style>
