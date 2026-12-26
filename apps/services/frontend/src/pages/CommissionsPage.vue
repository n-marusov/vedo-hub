<!-- @ctx: Commissions and payouts page (US-social.commissions.earn-commission) -->
<template>
  <PageShell class="commissions-page" width="narrow" :aria-label="t('social.commissions_page_label')">
    <PageHeader
      :icon="Wallet"
      :title="t('social.commissions_title')"
      :hint="t('social.commissions_page_hint')"
      :breadcrumbs="[
        { label: t('nav.workspace'), to: '/dashboard/home' },
        { label: t('social.commissions_title') }
      ]"
    />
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
  </PageShell>
</template>

<script setup lang="ts">
import { mapApiError } from '@/api/errors'
import { listCommissions, requestCommissionPayout } from '@/api/social'
import PageHeader from '@/components/layout/PageHeader.vue'
import PageShell from '@/components/layout/PageShell.vue'
import CommissionsPanel, {
  type CommissionSummary
} from '@/components/organisms/CommissionsPanel.vue'
import { useI18n } from '@/composables/useI18n'
import { commissionStatusLabel } from '@/utils/presentation'
import { logUiEvent } from '@/utils/structured-logger'
import { describeApiError, errorCodeOf } from '@/utils/user-facing-error'
import { Wallet } from '@lucide/vue'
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
    const mapped = mapApiError(err)
    if (mapped.code === 'unavailable' || /unavailable|503/i.test(mapped.message)) {
      unavailable.value = true
    } else {
      error.value = describeApiError(err, t, 'commissions')
    }
    logUiEvent('commissions.load_failed', { errorCode: errorCodeOf(err) }, 'debug')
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
      status: commissionStatusLabel(payout.status, t)
    })
    await loadCommissions()
  } catch (err) {
    error.value = describeApiError(err, t, 'commissions')
    logUiEvent('commissions.payout_failed', { errorCode: errorCodeOf(err) }, 'debug')
  } finally {
    processing.value = false
  }
}

onMounted(loadCommissions)
</script>

<style scoped>
.commissions-page__message {
  margin: 0;
  font-size: var(--font-size-sm);
  color: var(--success);
}

</style>
