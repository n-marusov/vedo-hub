<!-- @hlv:artifact code-frontend implements spec-gui-login-001 -->
<!-- @ctx: UI-Kit OAuthButton component — provider button with Lattice focus/disabled states -->
<template>
  <button
    :type="type"
    :class="['oauth-btn', `oauth-btn--${provider}`]"
    :disabled="disabled"
    :aria-disabled="disabled"
    :aria-label="`Sign in with ${label}`"
    :aria-describedby="description ? descriptionId : undefined"
    :title="description || undefined"
    @click="$emit('click', $event)"
  >
    <span v-if="icon" class="oauth-btn__icon" aria-hidden="true">{{ icon }}</span>
    <span class="oauth-btn__label">{{ label }}</span>
    <span v-if="description" :id="descriptionId" class="oauth-btn__description">{{ description }}</span>
  </button>
</template>

<script setup lang="ts">
import { computed } from 'vue'

const props = withDefaults(
  defineProps<{
    provider: 'vk' | 'yandex' | 'mailru' | 'google' | 'corporate_sso'
    label: string
    icon?: string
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
</script>

<style scoped>
.oauth-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  width: 100%;
  min-height: var(--control-height-lg);
  padding: 0 var(--space-4);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-base);
  font-weight: var(--font-weight-medium);
  border-radius: var(--radius-md);
  border: 1px solid var(--border-default);
  border-left: 3px solid var(--border-default);
  background-color: var(--card);
  color: var(--text-primary);
  transition:
    background-color var(--transition-fast),
    border-color var(--transition-fast);
  cursor: pointer;
}

.oauth-btn:hover:not(:disabled) {
  background-color: var(--surface-hover);
  border-color: var(--primary-border);
}

.oauth-btn:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.oauth-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.oauth-btn__icon {
  font-size: var(--font-size-lg);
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

.oauth-btn--google { border-left-color: var(--oauth-google); }
.oauth-btn--vk { border-left-color: var(--oauth-vk); }
.oauth-btn--yandex { border-left-color: var(--oauth-yandex); }
.oauth-btn--mailru { border-left-color: var(--oauth-mailru); }
.oauth-btn--corporate_sso { border-left-color: var(--primary); }
</style>
