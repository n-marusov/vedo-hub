<!-- @ctx: Commissions and payouts page (US-social.commissions.earn-commission) -->
<template>
  <div class="commissions-page" role="main" :aria-label="t('social.commissions_page_label')">
    <h1 class="commissions-page__title">{{ t("social.commissions_title") }}</h1>
    <p v-if="message" class="commissions-page__message" role="status" data-testid="commissions-message">
      {{ message }}
    </p>
    <CommissionsPanel
      :commissions="commissions"
      :loading="loading"
      :error="error"
      :unavailable="unavailable"
      :disabled="processing"
      @request-payout="onRequestPayout"
      @retry="loadCommissions"
    />
  </div>
</template>

<script setup lang="ts">
import { listCommissions, requestCommissionPayout } from '@/api/social'
import CommissionsPanel, {
  type CommissionSummary
} from '@/components/organisms/CommissionsPanel.vue'
import { useI18n } from '@/composables/useI18n'
import { onMounted, ref } from 'vue'

const { t } = useI18n()
const commissions = ref<CommissionSummary[]>([])
const loading = ref(false)
const processing = ref(false)
const error = ref<string | null>(null)
const unavailable = ref(false)
const message = ref<string | null>(null)

async function loadCommissions(): Promise<void> {
  loading.value = true
  error.value = null
  unavailable.value = false
  try {
    const items = await listCommissions()
    commissions.value = items.map((item) => ({
      id: item.id,
      title: item.title,
      amount: item.amount,
      status: item.status,
      date: item.date
    }))
  } catch (err) {
    const text = err instanceof Error ? err.message : String(err)
    if (/unavailable|503/i.test(text)) {
      unavailable.value = true
    } else {
      error.value = text
    }
  } finally {
    loading.value = false
  }
}

async function onRequestPayout(id: string): Promise<void> {
  processing.value = true
  error.value = null
  try {
    const payout = await requestCommissionPayout(id)
    message.value = t('social.commissions_payout_requested', {
      status: payout.status
    })
    await loadCommissions()
  } catch (err) {
    error.value = err instanceof Error ? err.message : String(err)
  } finally {
    processing.value = false
  }
}

onMounted(loadCommissions)
</script>

<style scoped>
.commissions-page {
  padding: var(--space-6) var(--space-8);
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  max-width: 860px;
}

.commissions-page__title {
  margin: 0;
  font-family: var(--font-family-heading);
  font-size: var(--font-size-2xl);
  font-weight: var(--font-weight-semibold);
  letter-spacing: -0.02em;
  color: var(--text-primary);
}

.commissions-page__message {
  margin: 0;
  font-size: var(--font-size-sm);
  color: var(--success);
}

@media (max-width: 768px) {
  .commissions-page { padding: var(--space-4); }
}
</style>
