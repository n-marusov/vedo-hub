<!-- @ctx: Auth callback page — Lattice OIDC authorization code response handling -->
<!-- @hlv:sec [AUTH_BOUNDARY] — validates state, exchanges code, creates session -->
<template>
  <div class="callback-page" role="main">
    <div class="callback-card">
      <BrandLogo :size="40" />
      <div v-if="error" class="callback-error" role="alert">
        <h1>{{ t('auth_callback.error_title') }}</h1>
        <p>{{ error }}</p>
        <PrimaryButton type="button" :data-tooltip="t('ui_tooltips.auth_retry')" @click="retryLogin">{{ t('auth_callback.return_to_login') }}</PrimaryButton>
      </div>
      <div v-else class="callback-loading" role="status" aria-live="polite">
        <div class="spinner" aria-hidden="true"></div>
        <p>{{ t('auth_callback.signing_in') }}</p>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { handleCallback } from '@/auth/keycloak'
import { consumePostLoginRedirect } from '@/auth/session'
import BrandLogo from '@/components/brand/BrandLogo.vue'
import PrimaryButton from '@/components/ui-kit/PrimaryButton.vue'
import { useI18n } from '@/composables/useI18n'
import { logAuthRedirect, logUiEvent } from '@/utils/structured-logger'
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'

const { t } = useI18n()
const router = useRouter()
const error = ref<string | null>(null)

function mapCallbackError(e: unknown): string {
  const code = e instanceof Error ? e.message : ''
  switch (code) {
    case 'AUTH_TOKEN_EXCHANGE_FAILED':
    case 'AUTH_TOKEN_INVALID':
      return t('auth_callback.exchange_failed')
    case 'AUTH_STATE_MISMATCH':
      return t('auth_callback.state_mismatch')
    case 'AUTH_MISSING_PARAMS':
    case 'AUTH_MISSING_VERIFIER':
      return t('auth_callback.missing_params')
    case 'AUTH_PROVIDER_ERROR':
      return t('auth_callback.provider_error')
    default:
      return t('auth_callback.error_unknown')
  }
}

onMounted(async () => {
  const startedAt = Date.now()
  try {
    await handleCallback()
    const queryRedirect = new URLSearchParams(window.location.search).get('redirect')
    const fallback = queryRedirect?.startsWith('/') ? queryRedirect : '/dashboard/home'
    const redirect = consumePostLoginRedirect(fallback)
    logUiEvent('auth.callback.success', { durationMs: Date.now() - startedAt }, 'debug')
    router.replace(redirect)
  } catch (e: unknown) {
    error.value = mapCallbackError(e)
    logUiEvent(
      'auth.callback.failed',
      {
        errorKind: e instanceof Error ? e.message : 'unknown',
        durationMs: Date.now() - startedAt
      },
      'warn'
    )
    logAuthRedirect({ reason: 'callback_error', target: '/auth/callback' })
  }
})

function retryLogin(): void {
  router.replace('/login')
}
</script>

<style scoped>
.callback-page {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--background);
  padding: var(--space-4);
}

.callback-card {
  width: 100%;
  max-width: 420px;
  background: var(--card);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-lg);
  padding: var(--space-8);
  box-shadow: var(--shadow-lg);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-4);
}

.callback-loading {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-4);
  color: var(--text-secondary);
  font-size: var(--font-size-sm);
}

.spinner {
  width: 36px;
  height: 36px;
  border: 3px solid var(--border-default);
  border-top-color: var(--primary);
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

@media (prefers-reduced-motion: reduce) {
  .spinner { animation: none; }
}

.callback-error {
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-3);
}

.callback-error h1 {
  margin: 0;
  font-size: var(--font-size-lg);
  color: var(--text-primary);
}

.callback-error p {
  margin: 0;
  font-size: var(--font-size-sm);
  color: var(--text-secondary);
}
</style>
