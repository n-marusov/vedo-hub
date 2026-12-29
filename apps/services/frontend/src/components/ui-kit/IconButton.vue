<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: UI-Kit IconButton — Lattice icon-only control with accessible name -->
<template>
  <button
    ref="buttonRef"
    :type="type"
    :class="[
      'icon-btn',
      `icon-btn--${size}`,
      { 'icon-btn--disabled': disabled, 'icon-btn--pressed': pressed }
    ]"
    :disabled="disabled"
    :aria-label="label"
    :aria-pressed="pressed"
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
    label: string
    disabled?: boolean
    size?: 'sm' | 'md' | 'lg'
    pressed?: boolean
    type?: 'button' | 'submit' | 'reset'
  }>(),
  { size: 'md', type: 'button' }
)
defineEmits<{ click: [event: MouseEvent] }>()

const buttonRef = ref<HTMLButtonElement | null>(null)

defineExpose({
  focus: () => buttonRef.value?.focus()
})
</script>
<style scoped>
.icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--radius-md);
  color: var(--text-secondary);
  transition:
    background-color var(--transition-fast),
    color var(--transition-fast);
}
.icon-btn--sm { width: var(--control-height-sm); height: var(--control-height-sm); }
.icon-btn--md { width: var(--control-height-md); height: var(--control-height-md); }
.icon-btn--lg { width: var(--control-height-lg); height: var(--control-height-lg); }
.icon-btn:hover:not(.icon-btn--disabled) {
  background-color: var(--surface-hover);
  color: var(--text-primary);
}
.icon-btn:active:not(.icon-btn--disabled) {
  background-color: var(--surface-active);
}
.icon-btn--pressed,
.icon-btn--pressed:hover:not(.icon-btn--disabled) {
  background-color: var(--primary-muted);
  color: var(--primary-text);
}
.icon-btn:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}
.icon-btn--disabled {
  background-color: var(--disabled-bg);
  color: var(--disabled-fg);
  border: 1px solid var(--disabled-border);
  opacity: 1;
  cursor: not-allowed;
}
.icon-btn {
  min-width: var(--target-min-size);
  min-height: var(--target-min-size);
}
@media (max-width: 1023px) {
  .icon-btn--sm,
  .icon-btn--md {
    width: var(--touch-target);
    height: var(--touch-target);
  }
}
</style>
