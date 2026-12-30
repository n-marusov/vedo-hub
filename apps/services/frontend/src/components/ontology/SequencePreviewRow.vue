<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: Organism SequencePreviewRow — single step row with include/exclude toggle, inline edit, source info -->
<template>
  <div
    :class="['preview-row', {
      'preview-row--excluded': !step.included,
      'preview-row--duplicate': step.isDuplicate
    }]"
    role="row"
    :aria-label="t('sequence_preview.row_label', { label: step.label })"
  >
    <!-- Include/Exclude checkbox -->
    <div class="preview-row__checkbox" role="gridcell">
      <label class="preview-row__toggle" :for="checkboxId">
        <input
          :id="checkboxId"
          type="checkbox"
          :checked="step.included"
          :data-tooltip="t('editor_tooltips.preview_include')"
          class="preview-row__toggle-input"
          @change="toggleInclude"
        />
        <span class="preview-row__toggle-box" aria-hidden="true"></span>
      </label>
    </div>

    <!-- Operation icon -->
    <div class="preview-row__operation" role="gridcell" :title="step.operation">
      <span :class="['preview-row__op-badge', `preview-row__op-badge--${operationColor}`]">
        {{ operationLabel }}
      </span>
    </div>

    <!-- Entity ID -->
    <div class="preview-row__entity-id" role="gridcell" :title="step.entityId">
      <code class="preview-row__id-text">{{ step.entityId }}</code>
    </div>

    <!-- Label (editable inline) -->
    <div class="preview-row__label" role="gridcell">
      <div v-if="editing" class="preview-row__edit">
        <input
          ref="editInputRef"
          :value="editValue"
          :data-tooltip="t('editor_tooltips.preview_edit_input')"
          class="preview-row__edit-input"
          @input="editValue = ($event.target as HTMLInputElement).value"
          @keyup.enter="saveEdit"
          @keyup.escape="cancelEdit"
          @blur="saveEdit"
        />
      </div>
      <button
        v-else
        class="preview-row__label-text"
        type="button"
        :title="t('sequence_preview.edit_label')"
        :data-tooltip="t('editor_tooltips.preview_edit_label')"
        @click="startEdit"
      >
        {{ step.label || step.entityId }}
        <Pencil :size="12" class="preview-row__edit-icon" />
      </button>
    </div>

    <!-- Parent / Domain / Range -->
    <div class="preview-row__context" role="gridcell">
      <span v-if="step.parentLabel" class="preview-row__context-tag" :title="t('sequence_preview.parent', { label: step.parentLabel })">
        {{ step.parentLabel }}
      </span>
      <span v-else-if="step.domain" class="preview-row__context-tag" :title="t('sequence_preview.domain', { label: step.domain })">
        {{ step.domain }}
      </span>
      <span v-else class="preview-row__context-empty">—</span>
    </div>

    <!-- Duplicate warning badge -->
    <div v-if="step.isDuplicate" class="preview-row__duplicate" role="gridcell">
      <Badge
        :text="`⚠ ${t('sequence_preview.duplicate')}`"
        variant="warning"
        :title="t('sequence_preview.duplicate_title', { label: step.label }) + (step.duplicateOf ? ` (${step.duplicateOf})` : '')"
      />
    </div>

    <!-- Source file (batch mode) -->
    <div v-if="showSource" class="preview-row__source" role="gridcell">
      <span class="preview-row__source-badge">{{ step.sourceFile }}</span>
    </div>
  </div>
</template>

<script setup lang="ts">
import Badge from '@/components/ui-kit/Badge.vue'
import { useI18n } from '@/composables/useI18n'
import { Pencil } from '@lucide/vue'
import { computed, nextTick, ref } from 'vue'
import type { OperationType, SequenceStep } from '../../types/extraction'

const { t } = useI18n()

const props = defineProps<{
  step: SequenceStep
  showSource?: boolean
}>()

const emit = defineEmits<{
  'toggle-include': [stepId: string]
  'update-label': [stepId: string, label: string]
}>()

// ── Inline editing ─────────────────────────────────────────────────────────

const editing = ref(false)
const editValue = ref('')
const editInputRef = ref<HTMLInputElement | null>(null)
const checkboxId = computed(() => `step-toggle-${props.step.id}`)

function startEdit() {
  if (!props.step.included) return
  editValue.value = props.step.label
  editing.value = true
  nextTick(() => {
    editInputRef.value?.focus()
    editInputRef.value?.select()
  })
}

function saveEdit() {
  if (!editing.value) return
  editing.value = false
  const trimmed = editValue.value.trim()
  if (trimmed && trimmed !== props.step.label) {
    console.debug('[SequencePreviewRow] label updated', {
      stepId: props.step.id,
      oldLabel: props.step.label,
      newLabel: trimmed
    })
    emit('update-label', props.step.id, trimmed)
  }
}

function cancelEdit() {
  editing.value = false
  editValue.value = ''
}

function toggleInclude() {
  console.debug('[SequencePreviewRow] toggle include', {
    stepId: props.step.id,
    included: !props.step.included
  })
  emit('toggle-include', props.step.id)
}

// ── Display helpers ─────────────────────────────────────────────────────────

const operationLabels = computed<Record<OperationType, string>>(() => ({
  CREATE_CLASS: t('sequence_preview.op_class'),
  CREATE_PROPERTY: t('sequence_preview.op_property'),
  CREATE_INDIVIDUAL: t('sequence_preview.op_individual'),
  UPDATE_LABEL: t('sequence_preview.op_update'),
  UPDATE_COMMENT: t('sequence_preview.op_comment'),
  DELETE: t('sequence_preview.op_delete')
}))

const operationColors: Record<OperationType, string> = {
  CREATE_CLASS: 'class',
  CREATE_PROPERTY: 'property',
  CREATE_INDIVIDUAL: 'individual',
  UPDATE_LABEL: 'update',
  UPDATE_COMMENT: 'update',
  DELETE: 'delete'
}

const operationLabel = computed(
  () => operationLabels.value[props.step.operation] || props.step.operation
)
const operationColor = computed(() => operationColors[props.step.operation] || 'default')
</script>

<style scoped>
.preview-row {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-3);
  border-bottom: 1px solid var(--border-default);
  font-size: var(--font-size-sm);
  transition: background-color var(--transition-fast);
}

.preview-row:hover { background: var(--surface-hover); }

.preview-row--excluded {
  opacity: 0.5;
  text-decoration: line-through;
}

.preview-row--duplicate { background: var(--status-warning-bg); }

.preview-row__checkbox {
  width: 36px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
}

.preview-row__toggle {
  cursor: pointer;
  display: flex;
  align-items: center;
}

.preview-row__toggle-input {
  position: absolute;
  opacity: 0;
  width: 0;
  height: 0;
}

.preview-row__toggle-box {
  width: 18px;
  height: 18px;
  border: 1px solid var(--border-default);
  border-radius: var(--radius-sm);
  background: var(--surface-sunken);
  display: flex;
  align-items: center;
  justify-content: center;
  transition:
    background-color var(--transition-fast),
    border-color var(--transition-fast);
}

.preview-row__toggle-input:focus-visible + .preview-row__toggle-box {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.preview-row__toggle-input:checked + .preview-row__toggle-box {
  background-color: var(--primary);
  border-color: var(--primary);
}

.preview-row__toggle-input:checked + .preview-row__toggle-box::after {
  content: "";
  width: 5px;
  height: 9px;
  border-right: 2px solid var(--primary-foreground);
  border-bottom: 2px solid var(--primary-foreground);
  transform: rotate(45deg) translate(-1px, -1px);
}

.preview-row__operation {
  width: 84px;
  flex-shrink: 0;
}

.preview-row__op-badge {
  display: inline-block;
  padding: 2px var(--space-2);
  border-radius: var(--radius-full);
  font-size: var(--font-size-xs);
  font-weight: var(--font-weight-medium);
  text-transform: uppercase;
  letter-spacing: 0.03em;
}

.preview-row__op-badge--class { background: var(--status-info-bg); color: var(--info); }
.preview-row__op-badge--property { background: var(--primary-muted); color: var(--agent); }
.preview-row__op-badge--individual { background: var(--status-info-bg); color: var(--tool); }
.preview-row__op-badge--update { background: var(--status-warning-bg); color: var(--warning); }
.preview-row__op-badge--delete { background: var(--status-error-bg); color: var(--status-error); }

.preview-row__entity-id {
  width: 180px;
  flex-shrink: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.preview-row__id-text {
  font-family: var(--font-family-mono);
  font-size: var(--font-size-xs);
  color: var(--text-muted);
}

.preview-row__label {
  flex: 1;
  min-width: 0;
}

.preview-row__label-text {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  background: none;
  border: none;
  color: var(--text-primary);
  cursor: pointer;
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  padding: 2px var(--space-1);
  border-radius: var(--radius-sm);
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.preview-row__label-text:hover { background: var(--surface-hover); }

.preview-row__label-text:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.preview-row__edit-icon {
  opacity: 0;
  color: var(--text-muted);
  flex-shrink: 0;
}

.preview-row__label-text:hover .preview-row__edit-icon { opacity: 1; }

.preview-row__edit { width: 100%; }

.preview-row__edit-input {
  width: 100%;
  min-height: var(--control-height-sm);
  padding: 0 var(--space-2);
  font-size: var(--font-size-sm);
  font-family: var(--font-family-sans);
  border: 1px solid var(--border-focus);
  border-radius: var(--radius-sm);
  background: var(--surface-sunken);
  color: var(--text-primary);
  outline: none;
}

.preview-row__edit-input:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.preview-row__context {
  width: 120px;
  flex-shrink: 0;
}

.preview-row__context-tag {
  display: inline-block;
  padding: 1px var(--space-2);
  border-radius: var(--radius-full);
  background: var(--muted);
  color: var(--text-secondary);
  font-size: var(--font-size-xs);
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.preview-row__context-empty {
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

.preview-row__duplicate { width: 90px; flex-shrink: 0; }

.preview-row__source { width: 100px; flex-shrink: 0; }

.preview-row__source-badge {
  display: inline-block;
  padding: 1px var(--space-2);
  border-radius: var(--radius-full);
  background: var(--muted);
  color: var(--text-muted);
  font-size: var(--font-size-xs);
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
