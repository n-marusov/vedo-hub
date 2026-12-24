<!-- @ctx: Agent autonomy policy page — allowed/denied scopes, deterministic gate status and audit (US-agent.autonomy.define-boundaries) -->
<template>
  <div class="agent-policy-page" role="main" :aria-label="t('agent.policy_page_label')">
    <h1 class="agent-policy-page__title">{{ t("agent.policy_title") }}</h1>
    <AgentPolicyView
      :scopes="policy.allowed_scopes"
      :denied-scopes="policy.denied_scopes"
      :gate-status="t('agent.policy_gate_enforced')"
      :audit="auditEntries"
      :loading="loading"
      :error="error"
      @retry="loadPolicy"
    />
  </div>
</template>

<script setup lang="ts">
import { type AgentPolicy, getAgentAudit, getAgentPolicy } from '@/api/agent'
import AgentPolicyView, { type PolicyAuditEntry } from '@/components/organisms/AgentPolicyView.vue'
import { useI18n } from '@/composables/useI18n'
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
    error.value = err instanceof Error ? err.message : String(err)
  } finally {
    loading.value = false
  }
}

onMounted(loadPolicy)
</script>

<style scoped>
.agent-policy-page {
  padding: var(--space-6) var(--space-8);
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  max-width: 900px;
}

.agent-policy-page__title {
  margin: 0;
  font-family: var(--font-family-heading);
  font-size: var(--font-size-2xl);
  font-weight: var(--font-weight-semibold);
  letter-spacing: -0.02em;
  color: var(--text-primary);
}

@media (max-width: 768px) {
  .agent-policy-page { padding: var(--space-4); }
}
</style>
