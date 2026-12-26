<!-- @ctx: Issue list for ontology social hub — loading/empty/error/retry states -->
<template>
	<section class="issue-list" data-testid="issue-list" :aria-label="t('social.issues_label')">
		<header class="issue-list__header">
			<h2 class="issue-list__title">{{ t("social.issue_list_title") }}</h2>
		</header>

		<div v-if="loading" class="issue-list__state" role="status" aria-busy="true">
			<span>{{ t("social.issues_loading") }}</span>
			<Skeleton :lines="3" :height="12" :width="65" />
		</div>
		<div v-else-if="error" class="issue-list__state issue-list__state--error" data-testid="issues-error-state">
			<ErrorState
				:title="t('common.load_error')"
				:message="error"
				:retry-label="t('common.retry')"
				retry-testid="issues-retry"
				@retry="$emit('retry')"
			/>
		</div>
		<div v-else-if="issues.length === 0" class="issue-list__state" data-testid="issues-empty">
			<EmptyState :title="t('social.issues_empty')">
				<template #actions>
					<button type="button" class="issue-list__create" data-testid="issues-empty-create" @click="$emit('create')">
						{{ t('issues.empty_cta') }}
					</button>
				</template>
			</EmptyState>
		</div>
		<ul v-else class="issue-list__items">
			<li
				v-for="issue in issues"
				:key="issue.id"
				class="issue-list__item"
				:data-testid="`issue-item-${issue.id}`"
			>
				<button type="button" class="issue-list__open" @click="$emit('select', issue)">
					<span class="issue-list__issue-title">{{ issue.title }}</span>
					<span class="issue-list__meta">
						{{ issueStatusLabel(issue.status, t) }} · {{ issue.author || issue.author_id || "—" }} · {{ formatDateValue(issue.createdAt || issue.created_at, locale) }}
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
import { formatDateValue, issueStatusLabel } from '@/utils/presentation'

export interface IssueSummary {
  id: string
  title: string
  body?: string
  author_id?: string
  status?: string
  author?: string
  createdAt?: string
  created_at?: string
  template?: string
}

withDefaults(
  defineProps<{
    issues?: IssueSummary[]
    loading?: boolean
    error?: string | null
    disabled?: boolean
  }>(),
  { issues: () => [], loading: false, error: null, disabled: false }
)

defineEmits<{
  create: []
  select: [issue: IssueSummary]
  retry: []
}>()

const { t, locale } = useI18n()
</script>

<style scoped>
.issue-list {
	display: flex;
	flex-direction: column;
	gap: var(--space-2);
	padding: var(--space-3);
	border: 1px solid var(--border-default);
	border-radius: var(--radius-md);
}

.issue-list__header {
	display: flex;
	align-items: center;
	justify-content: space-between;
}

.issue-list__title {
	margin: 0;
	font-size: var(--font-size-base);
	font-weight: var(--font-weight-semibold);
}

.issue-list__create,
.issue-list__retry {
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

.issue-list__create:hover,
.issue-list__retry:hover {
	background-color: var(--primary-hover);
}

.issue-list__create:focus-visible,
.issue-list__retry:focus-visible {
	outline: 2px solid var(--border-focus);
	outline-offset: 2px;
}

.issue-list__state {
	margin: 0;
	font-size: var(--font-size-sm);
	color: var(--text-muted);
}

.issue-list__state--error {
	color: var(--status-error);
}

.issue-list__items {
	display: flex;
	flex-direction: column;
	gap: var(--space-1);
	margin: 0;
	padding: 0;
	list-style: none;
}

.issue-list__open {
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

.issue-list__open:hover {
	border-color: var(--primary-border);
	background: var(--surface-hover);
}

.issue-list__open:focus-visible {
	outline: 2px solid var(--border-focus);
	outline-offset: 2px;
}

.issue-list__issue-title {
	font-size: var(--font-size-sm);
	font-weight: var(--font-weight-medium);
}

.issue-list__meta {
	font-size: var(--font-size-xs);
	color: var(--text-muted);
}
</style>
