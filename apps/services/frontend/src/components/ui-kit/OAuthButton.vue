<!-- @hlv:artifact code-frontend implements spec-gui-login-001 -->
<!-- @ctx: UI-Kit OAuthButton component — provider button with Lattice focus/disabled states -->
<template>
  <button
    :type="type"
    :class="['oauth-btn', `oauth-btn--${provider}`, { 'oauth-btn--disabled': disabled }]"
    :disabled="disabled"
    :aria-disabled="disabled"
    :aria-label="ariaLabel || label"
    :aria-describedby="description ? descriptionId : undefined"
    :title="description || undefined"
    @click="$emit('click', $event)"
  >
    <span class="oauth-btn__mark" aria-hidden="true">
      <ShieldCheck v-if="provider === 'corporate_sso'" :size="18" />
      <template v-else>{{ providerMark }}</template>
    </span>
    <span class="oauth-btn__label">{{ label }}</span>
    <Lock v-if="disabled" :size="13" class="oauth-btn__lock" aria-hidden="true" />
    <span v-if="description" :id="descriptionId" class="oauth-btn__description">{{ description }}</span>
  </button>
</template>

<script setup lang="ts">
import { Lock, ShieldCheck } from '@lucide/vue'
import { computed } from 'vue'

const props = withDefaults(
  defineProps<{
    provider: 'vk' | 'yandex' | 'mailru' | 'google' | 'corporate_sso'
    label: string
    icon?: string
    ariaLabel?: string
    disabled?: boolean
    description?: string
    type?: 'button' | 'submit' | 'reset'
  }>(),
  { type: 'button' }
)

defineEmits<{
  click: [event: MouseEvent]
}>()

const descriptionId = computed(() => `oauth-desc-${props.provider}`)

const providerMark = computed(() => {
  const marks: Record<typeof props.provider, string> = {
    vk: 'VK',
    yandex: 'Я',
    mailru: '@',
    google: 'G',
    corporate_sso: ''
  }
  return marks[props.provider]
})
</script>

<style scoped>
.oauth-btn {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: flex-start;
  gap: 10px;
  width: 100%;
  min-height: 46px;
  padding: 0 14px;
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  border-radius: 12px;
  border: 1px solid var(--border-subtle);
  background: color-mix(in srgb, var(--surface-sunken) 64%, var(--card));
  color: var(--text-primary);
  transition:
    background-color var(--transition-fast),
    border-color var(--transition-fast),
    box-shadow var(--transition-fast),
    transform var(--transition-fast);
  cursor: pointer;
}

.oauth-btn:hover:not(:disabled) {
  background: var(--surface-hover);
  border-color: var(--border-strong);
  box-shadow: var(--shadow-sm);
}

.oauth-btn:active:not(:disabled) {
  transform: translateY(1px);
}

.oauth-btn:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.oauth-btn--disabled,
.oauth-btn:disabled {
  opacity: 0.66;
  cursor: not-allowed;
}

.oauth-btn--corporate_sso {
  justify-content: center;
  min-height: 48px;
  border-color: transparent;
  background: var(--gradient-primary);
  color: var(--primary-foreground);
  font-size: var(--font-size-base);
  font-weight: var(--font-weight-semibold);
  box-shadow: 0 10px 24px -12px color-mix(in srgb, var(--primary) 75%, transparent);
}

.oauth-btn--corporate_sso:hover:not(:disabled) {
  background: var(--primary-hover);
  color: var(--primary-foreground);
  box-shadow: 0 12px 28px -12px color-mix(in srgb, var(--primary) 85%, transparent);
}

.oauth-btn__mark {
  width: 28px;
  height: 28px;
  border-radius: 9px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  background: var(--card);
  border: 1px solid var(--border-subtle);
  color: var(--primary-text);
  font-family: var(--font-family-sans);
  font-size: 11px;
  font-weight: var(--font-weight-bold);
  letter-spacing: -0.02em;
}

.oauth-btn--corporate_sso .oauth-btn__mark {
  width: 30px;
  height: 30px;
  background: color-mix(in srgb, var(--primary-foreground) 18%, transparent);
  border-color: transparent;
  color: var(--primary-foreground);
}

.oauth-btn--vk .oauth-btn__mark { color: var(--oauth-vk); }
.oauth-btn--yandex .oauth-btn__mark { color: var(--oauth-yandex); }
.oauth-btn--mailru .oauth-btn__mark { color: var(--oauth-mailru); }
.oauth-btn--google .oauth-btn__mark { color: var(--oauth-google); }

.oauth-btn__label {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.oauth-btn__lock {
  margin-left: auto;
  flex-shrink: 0;
  color: var(--text-muted);
}

.oauth-btn__description {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

@media (prefers-reduced-motion: reduce) {
  .oauth-btn,
  .oauth-btn:active:not(:disabled) {
    transition: none;
    transform: none;
  }
}
</style>
