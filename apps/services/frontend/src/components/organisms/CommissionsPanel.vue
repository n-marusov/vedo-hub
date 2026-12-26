<!-- @ctx: Commissions panel — earned commissions, payout request, unavailable/error states -->
<template>
	<section
		class="commissions-panel"
		data-testid="commissions-panel"
		:aria-label="t('social.commissions_label')"
	>
		<header class="commissions-panel__header">
			<h2 class="commissions-panel__title">{{ t("social.commissions_panel_title") }}</h2>
		</header>

		<div v-if="loading" class="commissions-panel__state" role="status" aria-busy="true">
			<span>{{ t("social.commissions_loading") }}</span>
			<Skeleton :lines="3" :height="12" :width="65" />
		</div>
		<div v-else-if="error" class="commissions-panel__state commissions-panel__state--error" data-testid="commissions-error">
			<ErrorState
				:title="t('common.load_error')"
				:message="error"
				:retry-label="t('common.retry')"
				retry-testid="commissions-retry"
				@retry="$emit('retry')"
			/>
		</div>
		<div v-else-if="unavailable" class="commissions-panel__state" data-testid="commissions-unavailable">
			<EmptyState :title="t('social.commissions_unavailable')" />
		</div>
		<div v-else-if="commissions.length === 0" class="commissions-panel__state" data-testid="commissions-empty">
			<EmptyState :title="t('social.commissions_empty')">
				<template #actions>
					<button type="button" class="commissions-panel__retry" @click="$emit('retry')">
						{{ t('common.refresh') }}
					</button>
				</template>
			</EmptyState>
		</div>
		<ul v-else class="commissions-panel__items">
			<li
				v-for="item in commissions"
				:key="item.id"
				class="commissions-panel__item"
				:data-testid="`commission-item-${item.id}`"
			>
				<div class="commissions-panel__info">
					<span class="commissions-panel__item-title">{{ item.title }}</span>
					<span class="commissions-panel__meta">
						{{ commissionStatusLabel(item.status, t) }} · {{ item.amount }} · {{ formatDateValue(item.date, locale) }}
					</span>
				</div>
				<button
					type="button"
					class="commissions-panel__payout"
					data-testid="commission-request-payout"
					:disabled="disabled || item.status !== 'available'"
					@click="$emit('requestPayout', item.id)"
				>
					{{ t("social.commissions_request_payout") }}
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
import { commissionStatusLabel, formatDateValue } from '@/utils/presentation'

export interface CommissionSummary {
  id: string
  title: string
  amount: string
  status: string
  date?: string
}

withDefaults(
  defineProps<{
    commissions?: CommissionSummary[]
    loading?: boolean
    error?: string | null
    unavailable?: boolean
    disabled?: boolean
  }>(),
  {
    commissions: () => [],
    loading: false,
    error: null,
    unavailable: false,
    disabled: false
  }
)

defineEmits<{
  requestPayout: [id: string]
  retry: []
}>()

const { t, locale } = useI18n()
</script>

<style scoped>
.commissions-panel {
	display: flex;
	flex-direction: column;
	gap: var(--space-2);
	padding: var(--space-3);
	border: 1px solid var(--border-default);
	border-radius: var(--radius-md);
}

.commissions-panel__title {
	margin: 0;
	font-size: var(--font-size-base);
	font-weight: var(--font-weight-semibold);
}

.commissions-panel__state {
	margin: 0;
	font-size: var(--font-size-sm);
	color: var(--text-muted);
}

.commissions-panel__state--error {
	color: var(--status-error);
}

.commissions-panel__items {
	display: flex;
	flex-direction: column;
	gap: var(--space-1);
	margin: 0;
	padding: 0;
	list-style: none;
}

.commissions-panel__item {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: var(--space-2);
	padding: var(--space-2);
	border: 1px solid var(--border-default);
	border-radius: var(--radius-sm);
}

.commissions-panel__info {
	display: flex;
	flex-direction: column;
	gap: var(--space-1);
}

.commissions-panel__item-title {
	font-size: var(--font-size-sm);
	font-weight: var(--font-weight-medium);
}

.commissions-panel__meta {
	font-size: var(--font-size-xs);
	color: var(--text-muted);
}

.commissions-panel__payout,
.commissions-panel__retry {
	padding: var(--space-1) var(--space-2);
	border: 1px solid var(--border-default);
	border-radius: var(--radius-sm);
	background-color: var(--card);
	color: var(--text-secondary);
	font-size: var(--font-size-xs);
	cursor: pointer;
}

.commissions-panel__payout:disabled {
	opacity: 0.5;
	cursor: not-allowed;
}
</style>
