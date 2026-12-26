<!-- @ctx: Agent autonomy policy page — allowed/denied scopes, deterministic gate status and audit (US-agent.autonomy.define-boundaries) -->
<template>
  <PageShell class="agent-policy-page" width="narrow" :aria-label="t('agent.policy_page_label')">
    <PageHeader
      :icon="ShieldCheck"
      :title="t('agent.policy_title')"
      :hint="t('agent.policy_page_hint')"
      :breadcrumbs="[
        { label: t('nav.workspace'), to: '/dashboard/home' },
        { label: t('agent.policy_title') }
      ]"
    />
    <AgentPolicyView
      :scopes="policy.allowed_scopes"
      :denied-scopes="policy.denied_scopes"
      :gate-status="t('agent.policy_gate_enforced')"
      :audit="auditEntries"
      :loading="loading"
      :error="error"
      @retry="loadPolicy"
    />
  </PageShell>
</template>

<script setup lang="ts">
import { type AgentPolicy, getAgentAudit, getAgentPolicy } from '@/api/agent'
import PageHeader from '@/components/layout/PageHeader.vue'
import PageShell from '@/components/layout/PageShell.vue'
import AgentPolicyView, { type PolicyAuditEntry } from '@/components/organisms/AgentPolicyView.vue'
import { useI18n } from '@/composables/useI18n'
import { logUiEvent } from '@/utils/structured-logger'
import { describeApiError, errorCodeOf } from '@/utils/user-facing-error'
import { ShieldCheck } from '@lucide/vue'
import { onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'

const route = useRoute()
const { t } = useI18n()
const projectId = ref(typeof route.query.project === 'string' ? route.query.project : '')

const DEFAULT_POLICY: AgentPolicy = {
  project_id: '',
  allowed_scopes: ['read', 'propose:abox', 'propose:tbox', 'mr:create'],
  denied_scopes: ['write:direct', 'merge:self', 'publish:public'],
  version: 'v1'
}

const policy = ref<AgentPolicy>(DEFAULT_POLICY)
const auditEntries = ref<PolicyAuditEntry[]>([])
const loading = ref(false)
const error = ref<string | null>(null)

async function loadPolicy(): Promise<void> {
  if (!projectId.value) {
    policy.value = DEFAULT_POLICY
    return
  }
  loading.value = true
  error.value = null
  try {
    policy.value = await getAgentPolicy(projectId.value)
    const entries = await getAgentAudit(projectId.value)
    auditEntries.value = entries.map((entry) => ({
      id: entry.id,
      action: entry.action,
      decision: entry.decision,
      actor: entry.actor,
      at: entry.at
    }))
  } catch (err) {
    error.value = describeApiError(err, t, 'agent-policy')
    logUiEvent('agent.policy.load_failed', { errorCode: errorCodeOf(err) }, 'debug')
  } finally {
    loading.value = false
  }
}

onMounted(loadPolicy)
</script>

<style scoped>
</style>
