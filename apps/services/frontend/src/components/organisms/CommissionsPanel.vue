<!-- @ctx: Commissions panel — earned commissions, payout request, unavailable/error states -->
<template>
	<section
		class="commissions-panel"
		data-testid="commissions-panel"
		:aria-label="t('social.commissions_label')"
	>
		<header class="commissions-panel__header">
			<h2 class="commissions-panel__title">{{ t("social.commissions_title") }}</h2>
		</header>

		<p v-if="loading" class="commissions-panel__state" role="status">{{ t("social.commissions_loading") }}</p>
		<div v-else-if="error" class="commissions-panel__state commissions-panel__state--error" role="alert">
			<span>{{ error }}</span>
			<button type="button" class="commissions-panel__retry" @click="$emit('retry')">
				{{ t("common.retry") }}
			</button>
		</div>
		<p v-else-if="unavailable" class="commissions-panel__state" role="status" data-testid="commissions-unavailable">
			{{ t("social.commissions_unavailable") }}
		</p>
		<p v-else-if="commissions.length === 0" class="commissions-panel__state" data-testid="commissions-empty">
			{{ t("social.commissions_empty") }}
		</p>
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
						{{ item.status }} · {{ item.amount }} · {{ item.date || "—" }}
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
import { useI18n } from '@/composables/useI18n'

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

const { t } = useI18n()
</script>

<style scoped>
.commissions-panel {
	display: flex;
	flex-direction: column;
	gap: var(--spacing-2);
	padding: var(--spacing-3);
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
	gap: var(--spacing-1);
	margin: 0;
	padding: 0;
	list-style: none;
}

.commissions-panel__item {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: var(--spacing-2);
	padding: var(--spacing-2);
	border: 1px solid var(--border-default);
	border-radius: var(--radius-sm);
}

.commissions-panel__info {
	display: flex;
	flex-direction: column;
	gap: var(--spacing-1);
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
	padding: var(--spacing-1) var(--spacing-2);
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
