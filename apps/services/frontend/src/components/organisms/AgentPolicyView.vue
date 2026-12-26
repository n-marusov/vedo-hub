<!-- @ctx: Agent autonomy policy view — allowed/denied scopes, deterministic gate status, audit trail -->
<template>
	<section
		class="agent-policy"
		data-testid="agent-policy-view"
		:aria-label="t('agent.policy_label')"
	>
		<header class="agent-policy__header">
			<h2 class="agent-policy__title">{{ t("agent.policy_panel_title") }}</h2>
			<span
				v-if="gateStatus"
				class="agent-policy__gate"
				data-testid="agent-gate-status"
			>
				{{ t("agent.policy_gate_status", { status: gateStatus }) }}
			</span>
		</header>

		<p class="agent-policy__boundary" data-testid="agent-policy-boundary">
			{{ t("agent.policy_boundary") }}
		</p>

		<div class="agent-policy__scopes">
			<div>
				<h3 class="agent-policy__subtitle">{{ t("agent.policy_allowed") }}</h3>
				<ul class="agent-policy__scope-list" data-testid="agent-allowed-scopes" role="list">
					<li v-for="scope in scopes" :key="scope" class="agent-policy__scope agent-policy__scope--allowed">
						{{ scope }}
					</li>
				</ul>
			</div>
			<div>
				<h3 class="agent-policy__subtitle">{{ t("agent.policy_denied") }}</h3>
				<ul class="agent-policy__scope-list" data-testid="agent-denied-scopes" role="list">
					<li v-for="scope in deniedScopes" :key="scope" class="agent-policy__scope agent-policy__scope--denied">
						{{ scope }}
					</li>
				</ul>
			</div>
		</div>

		<div v-if="loading" class="agent-policy__state" role="status" aria-busy="true">
			<span>{{ t("agent.policy_loading") }}</span>
			<Skeleton :lines="3" :height="12" :width="65" />
		</div>
		<div v-else-if="error" class="agent-policy__state agent-policy__state--error" data-testid="agent-policy-error">
			<ErrorState
				:title="t('common.load_error')"
				:message="error"
				:retry-label="t('common.retry')"
				retry-testid="agent-policy-retry"
				@retry="$emit('retry')"
			/>
		</div>
		<div v-else-if="audit.length === 0" class="agent-policy__state" data-testid="agent-audit-empty">
			<EmptyState :title="t('agent.policy_audit_empty')">
				<template #actions>
					<button type="button" class="agent-policy__retry" @click="$emit('retry')">
						{{ t('common.refresh') }}
					</button>
				</template>
			</EmptyState>
		</div>
		<ul v-else class="agent-policy__audit" data-testid="agent-audit-list" role="list">
			<li v-for="entry in audit" :key="entry.id" class="agent-policy__audit-item">
				<span class="agent-policy__audit-action">{{ entry.action }}</span>
				<span class="agent-policy__audit-meta">
					{{ entry.decision }} · {{ entry.actor }} · {{ entry.at }}
				</span>
			</li>
		</ul>
	</section>
</template>

<script setup lang="ts">
import EmptyState from '@/components/ui-kit/EmptyState.vue'
import ErrorState from '@/components/ui-kit/ErrorState.vue'
import Skeleton from '@/components/ui-kit/Skeleton.vue'
import { useI18n } from '@/composables/useI18n'

export interface PolicyAuditEntry {
  id: string
  action: string
  decision: string
  actor: string
  at: string
}

withDefaults(
  defineProps<{
    scopes?: string[]
    deniedScopes?: string[]
    gateStatus?: string
    audit?: PolicyAuditEntry[]
    loading?: boolean
    error?: string | null
  }>(),
  {
    scopes: () => [],
    deniedScopes: () => [],
    gateStatus: '',
    audit: () => [],
    loading: false,
    error: null
  }
)

defineEmits<{
  retry: []
}>()

const { t } = useI18n()
</script>

<style scoped>
.agent-policy {
	display: flex;
	flex-direction: column;
	gap: var(--space-3);
	padding: var(--space-3);
	border: 1px solid var(--border-default);
	border-radius: var(--radius-md);
}

.agent-policy__header {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: var(--space-2);
}

.agent-policy__title {
	margin: 0;
	font-size: var(--font-size-base);
	font-weight: var(--font-weight-semibold);
}

.agent-policy__gate {
	font-size: var(--font-size-xs);
	color: var(--text-muted);
}

.agent-policy__boundary {
	margin: 0;
	font-size: var(--font-size-sm);
	color: var(--text-secondary);
}

.agent-policy__scopes {
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
	gap: var(--space-3);
}

.agent-policy__subtitle {
	margin: 0 0 var(--space-1);
	font-size: var(--font-size-xs);
	color: var(--text-muted);
	text-transform: uppercase;
	letter-spacing: 0.04em;
}

.agent-policy__scope-list {
	display: flex;
	flex-wrap: wrap;
	gap: var(--space-1);
	margin: 0;
	padding: 0;
	list-style: none;
}

.agent-policy__scope {
	padding: var(--space-1) var(--space-2);
	border-radius: var(--radius-full);
	font-size: var(--font-size-xs);
}

.agent-policy__scope--allowed {
	background-color: var(--status-success-bg);
	color: var(--status-success);
}

.agent-policy__scope--denied {
	background-color: var(--status-error-bg);
	color: var(--status-error);
}

.agent-policy__state {
	margin: 0;
	font-size: var(--font-size-sm);
	color: var(--text-muted);
}

.agent-policy__state--error {
	color: var(--status-error);
}

.agent-policy__audit {
	display: flex;
	flex-direction: column;
	gap: var(--space-1);
	margin: 0;
	padding: 0;
	list-style: none;
}

.agent-policy__audit-item {
	display: flex;
	justify-content: space-between;
	gap: var(--space-2);
	padding: var(--space-1) var(--space-2);
	border: 1px solid var(--border-default);
	border-radius: var(--radius-sm);
	font-size: var(--font-size-xs);
}

.agent-policy__audit-meta {
	color: var(--text-muted);
}

.agent-policy__retry {
	min-height: var(--control-height-sm);
	padding: 0 var(--space-3);
	border: 1px solid var(--border-default);
	border-radius: var(--radius-md);
	background-color: var(--card);
	color: var(--text-primary);
	font-family: var(--font-family-sans);
	font-size: var(--font-size-sm);
	font-weight: var(--font-weight-medium);
	cursor: pointer;
}

.agent-policy__retry:hover {
	background: var(--surface-hover);
}

.agent-policy__retry:focus-visible {
	outline: 2px solid var(--border-focus);
	outline-offset: 2px;
}
</style>
