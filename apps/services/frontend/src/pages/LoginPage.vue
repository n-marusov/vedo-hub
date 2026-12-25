<!-- @hlv:artifact code-frontend implements spec-gui-login-001 -->
<!-- @ctx: Login page per design/gui-tree.yaml LoginPage — split brand hero and auth card, OAuth providers, accessible error summary -->
<!-- @hlv:sec [AUTH_BOUNDARY] — login page renders without authentication -->
<template>
  <div class="login-page" role="main" aria-labelledby="login-title">
    <div class="login-shell">
      <section class="login-hero">
        <div class="login-hero__glow login-hero__glow--primary" aria-hidden="true"></div>
        <div class="login-hero__glow login-hero__glow--agent" aria-hidden="true"></div>

        <div class="login-brand">
          <BrandLogo :size="36" decorative />
          <span class="login-brand__name">VEDO Core</span>
          <span class="login-brand__tag">{{ t('login.brand_tag') }}</span>
        </div>

        <div class="login-hero__copy">
          <p class="login-eyebrow">{{ t('login.hero_eyebrow') }}</p>
          <h2 class="login-hero__title">{{ t('login.hero_title') }}</h2>
          <p class="login-hero__lead">{{ t('login.hero_lead') }}</p>
        </div>

        <svg
          class="login-graph"
          viewBox="0 0 440 190"
          fill="none"
          aria-hidden="true"
          focusable="false"
        >
          <g class="login-graph__edges" stroke="currentColor" stroke-width="1.5">
            <path d="M42 126 136 58 232 96 326 42 400 112" />
            <path d="M42 126 232 96 322 156 400 112" />
            <path d="M136 58 326 42" />
            <path d="M136 58 322 156" />
            <path d="M232 96 400 112" />
          </g>
          <g class="login-graph__nodes">
            <circle cx="42" cy="126" r="9" class="node node--primary" />
            <circle cx="136" cy="58" r="7" class="node node--agent" />
            <circle cx="232" cy="96" r="11" class="node node--tool" />
            <circle cx="326" cy="42" r="8" class="node node--primary" />
            <circle cx="322" cy="156" r="7" class="node node--agent" />
            <circle cx="400" cy="112" r="9" class="node node--primary" />
          </g>
        </svg>

        <ul class="login-features">
          <li>
            <CheckCircle2 :size="16" aria-hidden="true" />
            <span>{{ t('login.hero_feature_1') }}</span>
          </li>
          <li>
            <CheckCircle2 :size="16" aria-hidden="true" />
            <span>{{ t('login.hero_feature_2') }}</span>
          </li>
          <li>
            <CheckCircle2 :size="16" aria-hidden="true" />
            <span>{{ t('login.hero_feature_3') }}</span>
          </li>
        </ul>
      </section>

      <section class="login-card" aria-labelledby="login-title">
        <div class="login-header">
          <div class="login-mark">
            <BrandLogo :size="36" variant="dark" decorative />
          </div>
          <div class="login-text-col">
            <h1 class="login-title" id="login-title">{{ t('login.title') }}</h1>
            <p class="login-subtitle">{{ t('login.subtitle') }}</p>
          </div>
        </div>

        <form class="login-form" novalidate @submit.prevent>
          <div class="oauth-buttons" role="group" :aria-label="t('login.oauth_providers')">
            <OAuthButton
              :provider="ssoProvider.id"
              :label="ssoProvider.label"
              :aria-label="t('login.sign_in_with', { provider: ssoProvider.label })"
              @click="handleLogin(ssoProvider.id)"
            />

            <div class="login-divider" aria-hidden="true">
              <span>{{ t('login.divider') }}</span>
            </div>

            <div class="oauth-grid">
              <OAuthButton
                v-for="provider in externalProviders"
                :key="provider.id"
                :provider="provider.id"
                :label="provider.label"
                :aria-label="t('login.sign_in_with', { provider: provider.label })"
                :disabled="provider.disabled"
                :description="provider.disabled ? unavailableReason : undefined"
                @click="handleLogin(provider.id)"
              />
            </div>
          </div>

          <p
            v-if="hasDisabledProviders"
            id="login-providers-unavailable"
            class="login-providers-note"
            role="note"
            data-testid="oauth-unavailable-note"
          >
            <Info :size="15" aria-hidden="true" />
            <span>{{ unavailableReason }}</span>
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

        <p class="login-footer">{{ t('login.footer_note') }}</p>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import { initiateLogin } from '@/auth/keycloak'
import { consumeAuthNotice, savePostLoginRedirect } from '@/auth/session'
import BrandLogo from '@/components/brand/BrandLogo.vue'
import OAuthButton from '@/components/ui-kit/OAuthButton.vue'
import { useI18n } from '@/composables/useI18n'
import { logUiEvent } from '@/utils/structured-logger'
import { AlertCircle, CheckCircle2, Info } from '@lucide/vue'
import { computed, nextTick, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'

const { t } = useI18n()
const route = useRoute()

onMounted(() => {
  const notice = consumeAuthNotice()
  if (notice === 'session_expired') {
    error.value = t('auth.session_expired')
  }
})

const unavailableReason = computed(() => t('login.providers_unavailable'))
const hasDisabledProviders = computed(() => providers.some((provider) => provider.disabled))

const providers = [
  {
    id: 'corporate_sso' as const,
    label: t('login.provider_corporate_sso'),
    disabled: false
  },
  { id: 'vk' as const, label: 'VK ID', disabled: true },
  { id: 'yandex' as const, label: 'Yandex ID', disabled: true },
  { id: 'mailru' as const, label: 'Mail.ru', disabled: true },
  { id: 'google' as const, label: 'Google', disabled: true }
]

const ssoProvider = computed(() => providers[0])
const externalProviders = computed(() => providers.slice(1))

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
      const redirect = typeof route.query.redirect === 'string' ? route.query.redirect : ''
      savePostLoginRedirect(redirect?.startsWith('/') ? redirect : '/dashboard/home')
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
  min-height: 100vh;
  min-height: 100dvh;
  display: grid;
  place-items: center;
  padding: clamp(16px, 3vw, 40px);
  background:
    radial-gradient(
      900px 520px at 8% -10%,
      color-mix(in srgb, var(--primary) 16%, transparent),
      transparent 62%
    ),
    radial-gradient(
      760px 520px at 100% 105%,
      color-mix(in srgb, var(--agent) 12%, transparent),
      transparent 62%
    ),
    var(--background);
}

.login-shell {
  width: min(1120px, 100%);
  display: grid;
  grid-template-columns: minmax(0, 1.08fr) minmax(0, 0.92fr);
  border: 1px solid var(--border-subtle);
  border-radius: 24px;
  background: var(--surface-glass);
  box-shadow: var(--shadow-xl);
  overflow: hidden;
  backdrop-filter: blur(18px);
}

.login-hero {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  gap: var(--space-8);
  padding: clamp(28px, 4vw, 52px);
  background:
    radial-gradient(
      420px 320px at 88% 8%,
      color-mix(in srgb, var(--tool) 22%, transparent),
      transparent 65%
    ),
    linear-gradient(
      155deg,
      color-mix(in srgb, var(--card) 70%, var(--primary) 30%),
      color-mix(in srgb, var(--card) 86%, var(--agent) 14%)
    );
}

.login-hero::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: -1;
  background-image: radial-gradient(
    color-mix(in srgb, var(--foreground) 16%, transparent) 1px,
    transparent 1px
  );
  background-size: 22px 22px;
  opacity: 0.4;
  pointer-events: none;
}

.login-hero__glow {
  position: absolute;
  z-index: -1;
  width: 280px;
  height: 280px;
  border-radius: var(--radius-full);
  filter: blur(70px);
  opacity: 0.45;
  pointer-events: none;
}

.login-hero__glow--primary {
  top: -110px;
  left: -80px;
  background: var(--primary);
}

.login-hero__glow--agent {
  right: -120px;
  bottom: -130px;
  background: var(--agent);
  opacity: 0.3;
}

.login-brand {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  flex-wrap: wrap;
}

.login-brand__name {
  font-family: var(--font-family-heading);
  font-size: var(--font-size-lg);
  font-weight: var(--font-weight-bold);
  letter-spacing: -0.02em;
  color: var(--text-primary);
}

.login-brand__tag {
  padding: 3px 10px;
  border-radius: var(--radius-full);
  border: 1px solid var(--border-subtle);
  background: color-mix(in srgb, var(--card) 60%, transparent);
  color: var(--text-secondary);
  font-size: var(--font-size-3xs);
  font-weight: var(--font-weight-medium);
  letter-spacing: 0.02em;
}

.login-hero__copy {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  max-width: 500px;
}

.login-eyebrow {
  margin: 0;
  color: var(--primary-text);
  font-size: var(--font-size-3xs);
  font-weight: var(--font-weight-semibold);
  letter-spacing: 0.14em;
  text-transform: uppercase;
}

.login-hero__title {
  margin: 0;
  font-family: var(--font-family-heading);
  font-size: clamp(28px, 3.1vw, 40px);
  font-weight: var(--font-weight-bold);
  line-height: 1.08;
  letter-spacing: -0.035em;
  color: var(--text-primary);
  text-wrap: balance;
}

.login-hero__lead {
  margin: 0;
  max-width: 46ch;
  color: var(--text-secondary);
  font-size: var(--font-size-base);
  line-height: var(--line-height-relaxed);
}

.login-graph {
  width: min(100%, 440px);
  height: auto;
  margin-top: auto;
  color: var(--primary-text);
  overflow: visible;
}

.login-graph__edges {
  opacity: 0.3;
}

.login-graph__nodes {
  filter: drop-shadow(0 6px 14px color-mix(in srgb, var(--primary) 35%, transparent));
}

.node--primary {
  fill: var(--primary);
}

.node--agent {
  fill: var(--agent);
}

.node--tool {
  fill: var(--tool);
}

.login-features {
  display: grid;
  gap: var(--space-2);
}

.login-features li {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
  color: var(--text-secondary);
  font-size: var(--font-size-sm);
  line-height: var(--line-height-normal);
}

.login-features svg {
  flex-shrink: 0;
  margin-top: 1px;
  color: var(--success);
}

.login-card {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: var(--space-6);
  padding: clamp(28px, 4vw, 48px);
  background: color-mix(in srgb, var(--card) 88%, transparent);
}

.login-header {
  display: flex;
  align-items: center;
  gap: var(--space-4);
  width: 100%;
}

.login-mark {
  width: 48px;
  height: 48px;
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 14px;
  background: var(--gradient-primary);
  box-shadow: 0 8px 20px -10px color-mix(in srgb, var(--primary) 70%, transparent);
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
  font-size: var(--font-size-2xl);
  font-weight: var(--font-weight-bold);
  letter-spacing: -0.03em;
  color: var(--text-primary);
}

.login-subtitle {
  margin: 0;
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  color: var(--text-secondary);
  line-height: var(--line-height-normal);
}

.login-form {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.oauth-buttons {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  width: 100%;
}

.oauth-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-2);
}

.login-divider {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  color: var(--text-muted);
  font-size: var(--font-size-xs);
  text-align: center;
}

.login-divider::before,
.login-divider::after {
  content: '';
  flex: 1;
  height: 1px;
  background: var(--border-subtle);
}

.login-providers-note {
  margin: 0;
  padding: var(--space-3);
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
  border: 1px solid var(--border-subtle);
  border-radius: 12px;
  background: color-mix(in srgb, var(--info) 8%, var(--surface-sunken));
  color: var(--text-secondary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  line-height: var(--line-height-normal);
}

.login-providers-note svg {
  flex-shrink: 0;
  margin-top: 1px;
  color: var(--info);
}

.login-error {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
  padding: var(--space-3);
  background: var(--error-bg);
  color: var(--destructive-text);
  border: 1px solid var(--border-error);
  border-radius: 12px;
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  line-height: var(--line-height-normal);
}

.login-error:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.login-footer {
  margin: 0;
  color: var(--text-muted);
  font-size: var(--font-size-xs);
  line-height: var(--line-height-normal);
  text-align: center;
}

@media (max-width: 900px) {
  .login-shell {
    grid-template-columns: 1fr;
    max-width: 560px;
  }

  .login-hero {
    gap: var(--space-6);
    padding: var(--space-6);
  }

  .login-graph {
    display: none;
  }

  .login-features {
    grid-template-columns: 1fr;
  }

  .login-card {
    border-top: 1px solid var(--border-subtle);
    padding: var(--space-6);
  }
}

@media (max-width: 480px) {
  .login-page {
    padding: var(--space-3);
  }

  .login-shell {
    border-radius: 18px;
  }

  .login-hero,
  .login-card {
    padding: var(--space-4);
  }

  .login-header {
    align-items: flex-start;
  }

  .login-title {
    font-size: var(--font-size-xl);
  }

  .oauth-grid {
    grid-template-columns: 1fr;
  }
}
</style>
