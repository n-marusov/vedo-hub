<!-- @ctx: Commissions panel — earned commissions, payout request, unavailable/error states -->
<template>
  <Panel
    class="commissions-panel"
    flush
    data-testid="commissions-panel"
    :aria-label="t('social.commissions_label')"
    :title="t('social.commissions_panel_title')"
  >
    <div v-if="loading" class="ui-list-state commissions-panel__state" role="status" aria-busy="true">
      <span>{{ t("social.commissions_loading") }}</span>
      <Skeleton :lines="3" :height="12" :width="65" />
    </div>
    <div v-else-if="error" class="ui-list-state commissions-panel__state commissions-panel__state--error" data-testid="commissions-error">
      <ErrorState
        :title="t('common.load_error')"
        :message="error"
        :retry-label="t('common.retry')"
        retry-testid="commissions-retry"
        @retry="$emit('retry')"
      />
    </div>
    <div v-else-if="unavailable" class="ui-list-state commissions-panel__state" data-testid="commissions-unavailable">
      <EmptyState :title="t('social.commissions_unavailable')" />
    </div>
    <div v-else-if="commissions.length === 0" class="ui-list-state commissions-panel__state" data-testid="commissions-empty">
      <EmptyState :title="t('social.commissions_empty')">
        <template #actions>
          <GhostButton size="sm" data-testid="commissions-refresh" @click="$emit('retry')">
            {{ t('common.refresh') }}
          </GhostButton>
        </template>
      </EmptyState>
    </div>
    <ul v-else class="ui-list commissions-panel__items">
      <li
        v-for="item in commissions"
        :key="item.id"
        class="ui-list-row commissions-panel__item"
        :data-testid="`commission-item-${item.id}`"
      >
        <span class="ui-list-row-icon" aria-hidden="true"><Wallet :size="16" /></span>
        <span class="ui-list-row-main">
          <span class="ui-list-row-name commissions-panel__item-title">{{ item.title }}</span>
          <span class="ui-list-row-desc commissions-panel__meta">
            {{ commissionStatusLabel(item.status, t) }} · {{ item.amount }} · {{ formatDateValue(item.date, locale) }}
          </span>
        </span>
        <span class="ui-list-row-actions">
          <GhostButton
            size="sm"
            data-testid="commission-request-payout"
            :disabled="disabled || item.status !== 'available'"
            @click="$emit('requestPayout', item.id)"
          >
            {{ t("social.commissions_request_payout") }}
          </GhostButton>
        </span>
      </li>
    </ul>
  </Panel>
</template>

<script setup lang="ts">
import EmptyState from '@/components/ui-kit/EmptyState.vue'
import ErrorState from '@/components/ui-kit/ErrorState.vue'
import GhostButton from '@/components/ui-kit/GhostButton.vue'
import Panel from '@/components/ui-kit/Panel.vue'
import Skeleton from '@/components/ui-kit/Skeleton.vue'
import { useI18n } from '@/composables/useI18n'
import { commissionStatusLabel, formatDateValue } from '@/utils/presentation'
import { Wallet } from '@lucide/vue'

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
.commissions-panel__state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-2);
  color: var(--text-muted);
  font-size: var(--font-size-sm);
}

.commissions-panel__state--error {
  color: var(--status-error);
}

.commissions-panel__items {
  display: flex;
  flex-direction: column;
}
</style>
