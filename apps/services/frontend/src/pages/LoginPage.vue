<!-- @hlv:artifact code-frontend implements spec-gui-login-001 -->
<!-- @ctx: Login page per design/gui-tree.yaml LoginPage — Lattice centered card, brand lockup, OAuth providers, accessible error summary -->
<!-- @hlv:sec [AUTH_BOUNDARY] — login page renders without authentication -->
<template>
  <div class="login-page" role="main" aria-labelledby="login-title">
    <div class="login-card">
      <div class="login-header">
        <BrandLogo :size="56" class="login-logo-icon" />
        <div class="login-text-col">
          <h1 class="login-title" id="login-title">{{ t('login.title') }}</h1>
          <span class="login-subtitle">{{ t('login.subtitle') }}</span>
        </div>
      </div>

      <form class="login-form" novalidate @submit.prevent>
        <div class="oauth-buttons" role="group" :aria-label="t('login.oauth_providers')">
          <OAuthButton
            v-for="provider in providers"
            :key="provider.id"
            :provider="provider.id"
            :label="provider.label"
            :disabled="provider.disabled"
            :description="provider.disabled ? unavailableReason : undefined"
            @click="handleLogin(provider.id)"
          />
        </div>
        <p
          v-if="hasDisabledProviders"
          id="login-providers-unavailable"
          class="login-providers-note"
          role="note"
          data-testid="oauth-unavailable-note"
        >
          {{ unavailableReason }}
        </p>

        <div
          v-if="error"
          ref="errorSummaryRef"
          class="login-error"
          role="alert"
          aria-live="assertive"
          tabindex="-1"
        >
          <AlertCircle :size="16" aria-hidden="true" />
          <span>{{ error }}</span>
        </div>
      </form>
    </div>
  </div>
</template>

<script setup lang="ts">
import { initiateLogin } from '@/auth/keycloak'
import BrandLogo from '@/components/brand/BrandLogo.vue'
import OAuthButton from '@/components/ui-kit/OAuthButton.vue'
import { useI18n } from '@/composables/useI18n'
import { logUiEvent } from '@/utils/structured-logger'
import { AlertCircle } from '@lucide/vue'
import { computed, nextTick, ref } from 'vue'

const { t } = useI18n()

const unavailableReason = computed(() => t('login.providers_unavailable'))
const hasDisabledProviders = computed(() => providers.some((provider) => provider.disabled))

const providers = [
  { id: 'vk' as const, label: 'VK ID', disabled: true },
  { id: 'yandex' as const, label: 'Yandex ID', disabled: true },
  { id: 'mailru' as const, label: 'Mail.ru', disabled: true },
  { id: 'google' as const, label: 'Google', disabled: true },
  {
    id: 'corporate_sso' as const,
    label: t('login.provider_corporate_sso'),
    disabled: false
  }
]

const error = ref<string | null>(null)
const errorSummaryRef = ref<HTMLElement | null>(null)

async function showError(message: string): Promise<void> {
  error.value = message
  await nextTick()
  errorSummaryRef.value?.focus()
}

async function handleLogin(providerId: string): Promise<void> {
  error.value = null
  logUiEvent('auth.provider.select', { provider: providerId }, 'debug')

  const knownProviders = ['vk', 'yandex', 'mailru', 'google', 'corporate_sso']
  if (!knownProviders.includes(providerId)) {
    await showError(t('login.error_unsupported_provider'))
    logUiEvent(
      'auth.login.failed',
      { provider: providerId, errorKind: 'unsupported_provider' },
      'warn'
    )
    return
  }

  const provider = providers.find((p) => p.id === providerId)
  if (provider?.disabled) {
    logUiEvent('auth.provider.unavailable', { provider: providerId }, 'debug')
    await showError(t('login.error_not_configured', { provider: provider.label }))
    logUiEvent('auth.login.failed', { provider: providerId, errorKind: 'not_configured' }, 'warn')
    return
  }

  if (providerId === 'corporate_sso') {
    try {
      await initiateLogin()
    } catch (e: unknown) {
      await showError(e instanceof Error ? e.message : t('login.error_init_failed'))
      logUiEvent('auth.login.failed', { provider: providerId, errorKind: 'init_failed' }, 'warn')
    }
    return
  }

  await showError(t('login.error_not_configured', { provider: provider?.label ?? '' }))
  logUiEvent('auth.login.failed', { provider: providerId, errorKind: 'not_configured' }, 'warn')
}
</script>

<style scoped>
.login-page {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 100vh;
  padding: var(--space-4);
  background: var(--background);
}

.login-card {
  width: min(720px, 100%);
  padding: var(--space-8);
  background: var(--card);
  border-radius: var(--radius-lg);
  border: 1px solid var(--border);
  box-shadow: var(--shadow-md);
  display: flex;
  flex-direction: column;
  gap: var(--space-6);
}

.login-header {
  display: flex;
  gap: var(--space-4);
  align-items: center;
  width: 100%;
}

.login-logo-icon {
  flex-shrink: 0;
}

.login-text-col {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  flex: 1;
  min-width: 0;
}

.login-title {
  margin: 0;
  font-family: var(--font-family-heading);
  font-size: var(--font-size-lg);
  font-weight: var(--font-weight-semibold);
  color: var(--foreground);
}

.login-subtitle {
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  color: var(--text-secondary);
}

.login-form {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.oauth-buttons {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  width: 100%;
}

.login-providers-note {
  margin: 0;
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  background: var(--muted);
  color: var(--text-secondary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  line-height: var(--line-height-normal);
}

.login-error {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
  padding: var(--space-3);
  background: var(--error-bg);
  color: var(--destructive-text);
  border: 1px solid var(--border-error);
  border-radius: var(--radius-md);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  line-height: var(--line-height-normal);
}

.login-error:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

@media (max-width: 480px) {
  .login-card {
    padding: var(--space-4);
  }
  .login-header {
    flex-direction: column;
    align-items: flex-start;
  }
}
</style>
