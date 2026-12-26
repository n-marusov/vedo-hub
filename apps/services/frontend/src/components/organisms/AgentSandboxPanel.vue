<!-- @ctx: Agent sandbox list — sandboxes, branch namespace, create/open actions -->
<template>
	<section
		class="agent-sandbox-panel"
		data-testid="agent-sandbox-panel"
		:aria-label="t('agent.sandbox_label')"
	>
		<header class="agent-sandbox-panel__header">
			<h2 class="agent-sandbox-panel__title">{{ t("agent.sandbox_panel_title") }}</h2>
			<button
				type="button"
				class="agent-sandbox-panel__create"
				data-testid="agent-sandbox-create"
				:disabled="disabled || creating"
				@click="$emit('create')"
			>
				{{ creating ? t("agent.sandbox_creating") : t("agent.sandbox_create") }}
			</button>
		</header>

		<div v-if="loading" class="agent-sandbox-panel__state" role="status" aria-busy="true">
			<span>{{ t("agent.sandbox_loading") }}</span>
			<Skeleton :lines="3" :height="12" :width="65" />
		</div>
		<div v-else-if="error" class="agent-sandbox-panel__state agent-sandbox-panel__state--error" data-testid="agent-sandbox-error">
			<ErrorState
				:title="t('common.load_error')"
				:message="error"
				:retry-label="t('common.retry')"
				retry-testid="agent-sandbox-retry"
				@retry="$emit('retry')"
			/>
		</div>
		<div v-else-if="sandboxes.length === 0" class="agent-sandbox-panel__state" data-testid="agent-sandbox-empty">
			<EmptyState :title="t('agent.sandbox_empty')">
				<template #actions>
					<button type="button" class="agent-sandbox-panel__create" data-testid="agent-sandbox-empty-create" @click="$emit('create')">
						{{ t('agent.sandbox_create') }}
					</button>
				</template>
			</EmptyState>
		</div>
		<ul v-else class="agent-sandbox-panel__items">
			<li
				v-for="sandbox in sandboxes"
				:key="sandbox.id"
				class="agent-sandbox-panel__item"
				:data-testid="`agent-sandbox-${sandbox.id}`"
			>
				<button type="button" class="agent-sandbox-panel__open" @click="$emit('open', sandbox.id)">
					<span class="agent-sandbox-panel__name">{{ sandbox.name }}</span>
					<span class="agent-sandbox-panel__meta">
						{{ sandbox.branch }} · {{ sandboxStatusLabel(sandbox.status, t) }} · {{ formatDateValue(sandbox.updatedAt, locale) }}
					</span>
				</button>
			</li>
		</ul>
	</section>
</template>

<script setup lang="ts">
import EmptyState from '@/components/ui-kit/EmptyState.vue'
import ErrorState from '@/components/ui-kit/ErrorState.vue'
import Skeleton from '@/components/ui-kit/Skeleton.vue'
import { useI18n } from '@/composables/useI18n'
import { formatDateValue, sandboxStatusLabel } from '@/utils/presentation'

export interface SandboxSummary {
  id: string
  name: string
  branch: string
  status: string
  updatedAt?: string
}

withDefaults(
  defineProps<{
    sandboxes?: SandboxSummary[]
    loading?: boolean
    error?: string | null
    disabled?: boolean
    creating?: boolean
  }>(),
  {
    sandboxes: () => [],
    loading: false,
    error: null,
    disabled: false,
    creating: false
  }
)

defineEmits<{
  open: [id: string]
  create: []
  retry: []
}>()

const { t, locale } = useI18n()
</script>

<style scoped>
.agent-sandbox-panel {
	display: flex;
	flex-direction: column;
	gap: var(--space-2);
	padding: var(--space-3);
	border: 1px solid var(--border-default);
	border-radius: var(--radius-md);
}

.agent-sandbox-panel__header {
	display: flex;
	align-items: center;
	justify-content: space-between;
}

.agent-sandbox-panel__title {
	margin: 0;
	font-size: var(--font-size-base);
	font-weight: var(--font-weight-semibold);
}

.agent-sandbox-panel__create,
.agent-sandbox-panel__retry {
	min-height: var(--control-height-sm);
	padding: 0 var(--space-3);
	border: 1px solid var(--primary-border);
	border-radius: var(--radius-md);
	background-color: var(--primary);
	color: var(--primary-foreground);
	font-family: var(--font-family-sans);
	font-size: var(--font-size-sm);
	font-weight: var(--font-weight-medium);
	cursor: pointer;
	transition: background-color var(--transition-fast);
}

.agent-sandbox-panel__create:hover:not(:disabled),
.agent-sandbox-panel__retry:hover:not(:disabled) {
	background-color: var(--primary-hover);
}

.agent-sandbox-panel__create:focus-visible,
.agent-sandbox-panel__retry:focus-visible {
	outline: 2px solid var(--border-focus);
	outline-offset: 2px;
}

.agent-sandbox-panel__create:disabled {
	opacity: 0.5;
	cursor: not-allowed;
}

.agent-sandbox-panel__state {
	margin: 0;
	font-size: var(--font-size-sm);
	color: var(--text-muted);
}

.agent-sandbox-panel__state--error {
	color: var(--status-error);
}

.agent-sandbox-panel__items {
	display: flex;
	flex-direction: column;
	gap: var(--space-1);
	margin: 0;
	padding: 0;
	list-style: none;
}

.agent-sandbox-panel__open {
	display: flex;
	flex-direction: column;
	align-items: flex-start;
	gap: var(--space-1);
	width: 100%;
	padding: var(--space-3);
	border: 1px solid var(--border-default);
	border-radius: var(--radius-md);
	background-color: var(--card);
	color: var(--text-primary);
	text-align: left;
	font-family: var(--font-family-sans);
	cursor: pointer;
	transition: border-color var(--transition-fast), background-color var(--transition-fast);
}

.agent-sandbox-panel__open:hover {
	border-color: var(--primary-border);
	background: var(--surface-hover);
}

.agent-sandbox-panel__open:focus-visible {
	outline: 2px solid var(--border-focus);
	outline-offset: 2px;
}

.agent-sandbox-panel__name {
	font-size: var(--font-size-sm);
	font-weight: var(--font-weight-medium);
}

.agent-sandbox-panel__meta {
	font-size: var(--font-size-xs);
	color: var(--text-muted);
}
</style>
