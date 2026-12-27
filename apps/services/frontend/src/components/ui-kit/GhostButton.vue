<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: UI-Kit GhostButton component — Lattice secondary action primitive -->
<template>
  <button
    ref="buttonRef"
    :type="type"
    :class="[
      'btn',
      'btn--ghost',
      `btn--${size}`,
      { 'btn--disabled': disabled, 'btn--danger': variant === 'danger' }
    ]"
    :disabled="disabled"
    :aria-disabled="disabled"
    @click="$emit('click', $event)"
  >
    <slot />
  </button>
</template>

<script setup lang="ts">
import { ref } from 'vue'

withDefaults(
  defineProps<{
    disabled?: boolean
    size?: 'sm' | 'md' | 'lg'
    type?: 'button' | 'submit' | 'reset'
    variant?: 'default' | 'danger'
  }>(),
  { size: 'md', type: 'button', variant: 'default' }
)

defineEmits<{
  click: [event: MouseEvent]
}>()

const buttonRef = ref<HTMLButtonElement | null>(null)

defineExpose({
  focus: () => buttonRef.value?.focus()
})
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

.btn--ghost {
  background-color: color-mix(in srgb, var(--card) 72%, var(--surface-sunken));
  border-color: var(--border-subtle);
  color: var(--text-primary);
}

.btn--ghost:hover:not(.btn--disabled) {
  background-color: var(--surface-hover);
  border-color: var(--border-strong);
  color: var(--text-primary);
  box-shadow: var(--shadow-sm);
}

.btn--ghost:active:not(.btn--disabled) {
  background-color: var(--surface-active);
  box-shadow: none;
}

.btn--danger,
.btn--ghost.btn--danger {
  color: var(--destructive-text);
  border-color: var(--border-error);
  background: transparent;
}

.btn--danger:hover:not(.btn--disabled) {
  background: var(--status-error-bg);
  border-color: var(--border-error);
}

.btn:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.btn--disabled,
.btn--ghost:disabled {
  background-color: var(--disabled-bg);
  color: var(--disabled-fg);
  border-color: var(--disabled-border);
  box-shadow: none;
  opacity: 1;
  cursor: not-allowed;
}
@media (max-width: 1023px) {
  .btn--sm,
  .btn--md {
    min-height: var(--touch-target);
  }
}
</style>
