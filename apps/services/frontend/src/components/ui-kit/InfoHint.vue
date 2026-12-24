<!-- @ctx: Accessible info badge with hover, focus, click and Escape tooltip -->
<template>
  <span
    ref="root"
    class="info-hint"
    @mouseenter="hovered = true"
    @mouseleave="hovered = false"
  >
    <button
      ref="trigger"
      class="info-hint__trigger"
      type="button"
      :aria-label="label || t('common.more_info')"
      :aria-describedby="tooltipId"
      :aria-expanded="open"
      :aria-controls="tooltipId"
      @click.stop="pinned = !pinned"
      @focus="focused = true"
      @blur="focused = false"
      @keydown.esc.stop="close"
    >
      <Info :size="16" aria-hidden="true" />
    </button>
    <span v-show="open" :id="tooltipId" class="info-hint__tooltip" role="tooltip">
      {{ text }}
    </span>
  </span>
</template>

<script setup lang="ts">
import { useI18n } from '@/composables/useI18n'
import { Info } from '@lucide/vue'
import { computed, onBeforeUnmount, ref, useId, watch } from 'vue'

defineProps<{
  text: string
  label?: string
}>()

const { t } = useI18n()
const tooltipId = `info-hint-${useId()}`
const root = ref<HTMLElement | null>(null)
const trigger = ref<HTMLButtonElement | null>(null)
const hovered = ref(false)
const focused = ref(false)
const pinned = ref(false)
const open = computed(() => hovered.value || focused.value || pinned.value)

function close(): void {
  pinned.value = false
  focused.value = false
  trigger.value?.blur()
}

function onPointerDown(event: PointerEvent): void {
  if (!root.value?.contains(event.target as Node)) close()
}

watch(open, (isOpen) => {
  if (isOpen) document.addEventListener('pointerdown', onPointerDown)
  else document.removeEventListener('pointerdown', onPointerDown)
})

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onPointerDown)
})
</script>

<style scoped>
.info-hint {
  position: relative;
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
}

.info-hint__trigger {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border-radius: var(--radius-full);
  border: 1px solid var(--border-subtle);
  background: var(--surface-sunken);
  color: var(--text-muted);
  cursor: pointer;
  transition:
    color var(--transition-fast),
    background-color var(--transition-fast),
    border-color var(--transition-fast);
}

.info-hint__trigger:hover,
.info-hint__trigger[aria-expanded='true'] {
  border-color: var(--primary-border);
  background: var(--primary-muted);
  color: var(--primary-text);
}

.info-hint__trigger:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.info-hint__tooltip {
  position: absolute;
  top: calc(100% + var(--space-2));
  left: 0;
  z-index: var(--z-floating);
  width: max-content;
  max-width: min(360px, 70vw);
  padding: var(--space-3);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  background: var(--card);
  box-shadow: var(--shadow-lg);
  color: var(--text-secondary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  line-height: var(--line-height-normal);
  white-space: normal;
  text-align: left;
}

@media (max-width: 640px) {
  .info-hint__trigger {
    width: var(--touch-target);
    height: var(--touch-target);
  }
}
</style>
