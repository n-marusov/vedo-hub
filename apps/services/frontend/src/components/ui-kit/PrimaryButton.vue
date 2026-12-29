<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: UI-Kit PrimaryButton component — Lattice action primitive -->
<template>
  <button
    :type="type"
    :class="[
      'btn',
      'btn--primary',
      `btn--${size}`,
      { 'btn--disabled': disabled, 'btn--loading': loading }
    ]"
    :disabled="disabled || loading"
    :aria-disabled="disabled || loading"
    :aria-busy="loading"
    @click="$emit('click', $event)"
  >
    <span v-if="loading" class="btn__spinner spinning" aria-hidden="true"></span>
    <slot />
  </button>
</template>

<script setup lang="ts">
withDefaults(
  defineProps<{
    disabled?: boolean
    loading?: boolean
    size?: 'sm' | 'md' | 'lg'
    type?: 'button' | 'submit' | 'reset'
  }>(),
  { size: 'md', type: 'button' }
)

defineEmits<{
  click: [event: MouseEvent]
}>()
</script>

<style scoped>
.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-base);
  font-weight: var(--font-weight-medium);
  line-height: 1;
  letter-spacing: -0.005em;
  border-radius: var(--radius-md);
  border: 1px solid transparent;
  transition:
    background-color var(--transition-fast),
    border-color var(--transition-fast),
    box-shadow var(--transition-fast),
    color var(--transition-fast);
  cursor: pointer;
  white-space: nowrap;
}

.btn--sm { min-height: var(--control-height-sm); padding: 0 var(--space-3); font-size: var(--font-size-sm); }
.btn--md { min-height: var(--control-height-md); padding: 0 var(--space-4); }
.btn--lg { min-height: var(--control-height-lg); padding: 0 var(--space-6); }

.btn--primary {
  background: var(--gradient-primary);
  color: var(--primary-foreground);
  border-color: color-mix(in srgb, var(--primary) 72%, transparent);
  box-shadow:
    0 1px 2px color-mix(in srgb, var(--primary) 28%, transparent),
    0 6px 16px -10px color-mix(in srgb, var(--primary) 70%, transparent);
}

.btn--primary:hover:not(.btn--disabled) {
  background: var(--primary-hover);
  border-color: var(--primary-hover);
  box-shadow: 0 10px 22px -12px color-mix(in srgb, var(--primary) 80%, transparent);
}

.btn--primary:active:not(.btn--disabled) {
  background: var(--primary-dark);
  box-shadow: none;
}

.btn:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.btn--disabled,
.btn--primary:disabled {
  background: var(--disabled-bg);
  color: var(--disabled-fg);
  border-color: var(--disabled-border);
  box-shadow: none;
  opacity: 1;
  cursor: not-allowed;
}

.btn__spinner {
  width: 14px;
  height: 14px;
  border: 2px solid currentColor;
  border-top-color: transparent;
  border-radius: 50%;
  animation: spin 0.6s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

@media (max-width: 1023px) {
  .btn--sm,
  .btn--md {
    min-height: var(--touch-target);
  }
}

@media (prefers-reduced-motion: reduce) {
  .btn__spinner {
    animation: none;
    border-top-color: currentColor;
    opacity: 0.7;
  }
}
</style>
