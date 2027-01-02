<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: Organism ConflictResolver — modal for resolving name conflicts between batch files -->
<template>
  <Teleport to="body">
    <div v-if="visible" class="conflict-overlay" @click.self="$emit('close')" role="dialog" aria-modal="true" :aria-label="t('conflict.label')">
      <div ref="modalRef" class="conflict-modal" tabindex="-1">
        <div class="conflict-modal__header">
          <h3 class="conflict-modal__title">{{ t('conflict.title') }}</h3>
          <p class="conflict-modal__desc">
            {{ t('conflict.description', { count: String(conflicts.length) }) }}
          </p>
        </div>

        <div class="conflict-modal__list">
          <div
            v-for="(conflict, index) in conflicts"
            :key="`${conflict.stepA.entityId}-${index}`"
            class="conflict-item"
          >
            <div class="conflict-item__header">
              <AlertTriangle :size="16" class="conflict-item__icon" />
              <span class="conflict-item__entity">{{ conflict.stepA.entityId }}</span>
            </div>

            <div class="conflict-item__values">
              <div class="conflict-item__value">
                <span class="conflict-item__file">{{ conflict.stepA.sourceFile || t('conflict.file_a') }}</span>
                <span class="conflict-item__label">{{ conflict.valueA }}</span>
                <button
                  class="conflict-item__choose"
                  :class="{ 'conflict-item__choose--selected': conflict.resolution === 'keep_a' }"
                  type="button"
                  :data-tooltip="t('editor_tooltips.conflict_keep_a')"
                  @click="selectResolution(index, 'keep_a')"
                >
                  {{ conflict.resolution === 'keep_a' ? t('conflict.selected') : t('conflict.keep_a') }}
                </button>
              </div>
              <div class="conflict-item__value">
                <span class="conflict-item__file">{{ conflict.stepB.sourceFile || t('conflict.file_b') }}</span>
                <span class="conflict-item__label">{{ conflict.valueB }}</span>
                <button
                  class="conflict-item__choose"
                  :class="{ 'conflict-item__choose--selected': conflict.resolution === 'keep_b' }"
                  type="button"
                  :data-tooltip="t('editor_tooltips.conflict_keep_b')"
                  @click="selectResolution(index, 'keep_b')"
                >
                  {{ conflict.resolution === 'keep_b' ? t('conflict.selected') : t('conflict.keep_b') }}
                </button>
              </div>
            </div>

            <div class="conflict-item__custom">
              <label class="conflict-item__custom-label">
                <input
                  type="radio"
                  :checked="conflict.resolution === 'custom'"
                  :data-tooltip="t('editor_tooltips.conflict_custom_radio')"
                  @change="selectResolution(index, 'custom', conflict.customValue)"
                />
                {{ t('conflict.custom_label') }}
              </label>
              <input
                v-if="conflict.resolution === 'custom'"
                :value="conflict.customValue"
                class="conflict-item__custom-input"
                :placeholder="t('conflict.custom_placeholder')"
                :data-tooltip="t('editor_tooltips.conflict_custom_input')"
                @input="onCustomInput(index, ($event.target as HTMLInputElement).value)"
              />
            </div>
          </div>
        </div>

        <div class="conflict-modal__footer">
          <button class="conflict-btn conflict-btn--secondary" type="button" :data-tooltip="t('editor_tooltips.conflict_cancel')" @click="$emit('close')">
            {{ t('common.cancel') }}
          </button>
          <button
            class="conflict-btn conflict-btn--primary"
            type="button"
            :disabled="!allResolved"
            :data-tooltip="t('editor_tooltips.conflict_apply')"
            @click="$emit('apply')"
          >
            {{ t('conflict.apply') }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { useI18n } from '@/composables/useI18n'
import { useModalFocus } from '@/composables/useModalFocus'
import { AlertTriangle } from '@lucide/vue'
import { computed, ref } from 'vue'
import type { ConflictResolution } from '../../types/extraction'

const { t } = useI18n()

const props = defineProps<{
  visible: boolean
  conflicts: ConflictResolution[]
}>()

const emit = defineEmits<{
  resolve: [index: number, resolution: ConflictResolution['resolution'], customValue?: string]
  close: []
  apply: []
}>()

const allResolved = computed(() => props.conflicts.length > 0)
const modalRef = ref<HTMLElement | null>(null)

useModalFocus(() => props.visible, { container: modalRef, onClose: () => emit('close') })

function selectResolution(
  index: number,
  resolution: ConflictResolution['resolution'],
  customValue?: string
) {
  emit('resolve', index, resolution, customValue)
}

function onCustomInput(index: number, value: string) {
  emit('resolve', index, 'custom', value)
}
</script>

<style scoped>
.conflict-overlay {
  position: fixed;
  inset: 0;
  background: color-mix(in srgb, var(--background) 78%, transparent);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: var(--space-4);
  z-index: var(--z-modal);
}

.conflict-modal {
  width: min(640px, calc(100vw - 32px));
  max-height: 85vh;
  background: var(--surface-overlay);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-xl);
  box-shadow: var(--shadow-xl);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  font-family: var(--font-family-sans);
}

.conflict-modal__header {
  padding: var(--space-4) var(--space-6);
  border-bottom: 1px solid var(--border-default);
}

.conflict-modal__title {
  font-family: var(--font-family-heading);
  font-size: var(--font-size-xl);
  font-weight: var(--font-weight-semibold);
  letter-spacing: -0.015em;
  color: var(--text-primary);
  margin: 0 0 var(--space-1);
}

.conflict-modal__desc {
  font-size: var(--font-size-sm);
  color: var(--text-secondary);
  margin: 0;
}

.conflict-modal__list {
  flex: 1;
  overflow-y: auto;
  padding: var(--space-4) var(--space-6);
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.conflict-item {
  border: 1px solid var(--border-default);
  border-radius: var(--radius-lg);
  padding: var(--space-4);
  background: var(--card);
}

.conflict-item__header {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin-bottom: var(--space-3);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  color: var(--warning);
}

.conflict-item__icon { flex-shrink: 0; }

.conflict-item__entity {
  font-family: var(--font-family-mono);
  font-size: var(--font-size-xs);
}

.conflict-item__values {
  display: flex;
  gap: var(--space-3);
}

.conflict-item__value {
  flex: 1;
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background: var(--surface-sunken);
  padding: var(--space-3);
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.conflict-item__file {
  font-size: var(--font-size-xs);
  color: var(--text-muted);
}

.conflict-item__label {
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  color: var(--text-primary);
}

.conflict-item__choose {
  margin-top: var(--space-1);
  min-height: var(--control-height-sm);
  padding: 0 var(--space-3);
  border-radius: var(--radius-md);
  border: 1px solid var(--border-default);
  background: transparent;
  color: var(--text-secondary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  cursor: pointer;
  align-self: flex-start;
  transition:
    border-color var(--transition-fast),
    background-color var(--transition-fast),
    color var(--transition-fast);
}

.conflict-item__choose:hover {
  border-color: var(--primary-border);
  color: var(--primary-text);
}

.conflict-item__choose:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.conflict-item__choose--selected {
  border-color: var(--primary-border);
  background: var(--primary-muted);
  color: var(--primary-text);
}

.conflict-item__custom {
  margin-top: var(--space-3);
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.conflict-item__custom-label {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  font-size: var(--font-size-sm);
  color: var(--text-secondary);
  cursor: pointer;
}

.conflict-item__custom-input {
  min-height: var(--control-height-md);
  padding: 0 var(--space-3);
  font-size: var(--font-size-base);
  font-family: var(--font-family-sans);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background: var(--surface-sunken);
  color: var(--text-primary);
}

.conflict-item__custom-input:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.conflict-modal__footer {
  display: flex;
  justify-content: flex-end;
  gap: var(--space-2);
  padding: var(--space-4) var(--space-6);
  border-top: 1px solid var(--border-default);
}

.conflict-btn {
  min-height: var(--control-height-md);
  padding: 0 var(--space-4);
  border-radius: var(--radius-md);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-base);
  font-weight: var(--font-weight-medium);
  letter-spacing: -0.005em;
  cursor: pointer;
  border: 1px solid transparent;
  transition:
    background-color var(--transition-fast),
    border-color var(--transition-fast);
}

.conflict-btn:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.conflict-btn--primary {
  background: var(--primary);
  border-color: var(--primary-border);
  color: var(--primary-foreground);
}

.conflict-btn--primary:hover:not(:disabled) { background: var(--primary-hover); }

.conflict-btn--primary:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.conflict-btn--secondary {
  background: transparent;
  border-color: var(--border-default);
  color: var(--text-primary);
}

.conflict-btn--secondary:hover { background: var(--surface-hover); }

@media (max-width: 640px) {
  .conflict-item__values { flex-direction: column; }
}
</style>
