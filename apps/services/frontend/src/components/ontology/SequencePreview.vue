<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: Organism SequencePreview — interactive table for reviewing and editing extracted ontology steps -->
<template>
  <div class="preview" role="region" :aria-label="t('sequence_preview.label')">
    <!-- Header with summary -->
    <div class="preview__header">
      <h3 class="preview__title">{{ t('sequence_preview.title') }}</h3>
      <span class="preview__counter">
        {{ t('sequence_preview.included', { included: String(includedCount), total: String(steps.length) }) }}
      </span>
    </div>

    <!-- Empty state -->
    <div v-if="steps.length === 0" class="preview__empty">
      <p class="preview__empty-text">{{ t('sequence_preview.empty') }}</p>
    </div>

    <template v-else>
      <!-- Group by source file (batch mode) -->
      <template v-if="sourceFiles && sourceFiles.length > 1">
        <div
          v-for="group in groupedSteps"
          :key="group.sourceFile"
          class="preview__group"
        >
          <button
            class="preview__group-header"
            type="button"
            :aria-expanded="group.expanded"
            :data-tooltip="t('editor_tooltips.preview_group_toggle')"
            @click="toggleGroup(group.sourceFile)"
          >
            <ChevronRight :size="14" :class="['preview__group-chevron', { 'preview__group-chevron--open': group.expanded }]" />
            <FileText :size="14" />
            <span class="preview__group-title">{{ group.sourceFile }}</span>
            <span class="preview__group-count">{{ t('sequence_preview.steps', { count: String(group.steps.length) }) }}</span>
          </button>

          <div v-if="group.expanded" class="preview__group-body">
            <!-- Column headers -->
            <div class="preview__column-headers">
              <span class="preview__col-checkbox"></span>
              <span class="preview__col-operation">{{ t('sequence_preview.col_operation') }}</span>
              <span class="preview__col-entity">{{ t('sequence_preview.col_entity') }}</span>
              <span class="preview__col-label">{{ t('sequence_preview.col_label') }}</span>
              <span class="preview__col-context">{{ t('sequence_preview.col_context') }}</span>
              <span class="preview__col-duplicate"></span>
            </div>

            <!-- Rows -->
            <SequencePreviewRow
              v-for="step in group.steps"
              :key="step.id"
              :step="step"
              :show-source="sourceFiles && sourceFiles.length > 1"
              @toggle-include="onToggleInclude"
              @update-label="onUpdateLabel"
            />
          </div>
        </div>
      </template>

      <!-- Flat list (single file mode) -->
      <template v-else>
        <!-- Column headers -->
        <div class="preview__column-headers">
          <span class="preview__col-checkbox"></span>
          <span class="preview__col-operation">{{ t('sequence_preview.col_operation') }}</span>
          <span class="preview__col-entity">{{ t('sequence_preview.col_entity') }}</span>
          <span class="preview__col-label">{{ t('sequence_preview.col_label') }}</span>
          <span class="preview__col-context">{{ t('sequence_preview.col_context') }}</span>
          <span class="preview__col-duplicate"></span>
        </div>

        <SequencePreviewRow
          v-for="step in localSteps"
          :key="step.id"
          :step="step"
          @toggle-include="onToggleInclude"
          @update-label="onUpdateLabel"
        />
      </template>

      <!-- Footer actions -->
      <div class="preview__footer">
        <div class="preview__footer-actions">
          <button class="preview__select-all-btn" type="button" :data-tooltip="t('editor_tooltips.preview_select_all')" @click="selectAll">
            {{ t('sequence_preview.select_all') }}
          </button>
          <button class="preview__deselect-all-btn" type="button" :data-tooltip="t('editor_tooltips.preview_deselect_all')" @click="deselectAll">
            {{ t('sequence_preview.deselect_all') }}
          </button>
          <span class="preview__separator">|</span>
          <span class="preview__duplicates-info" v-if="duplicateCount > 0">
            {{ t('sequence_preview.duplicates', { count: String(duplicateCount) }) }}
          </span>
        </div>

        <div class="preview__footer-apply">
          <button
            class="preview__apply-btn"
            type="button"
            :disabled="includedCount === 0"
            :data-tooltip="t('editor_tooltips.preview_apply')"
            @click="$emit('apply', filteredIncluded)"
          >
            {{ t('sequence_preview.apply', { count: String(includedCount) }) }}
          </button>
          <button
            class="preview__cancel-btn"
            type="button"
            :data-tooltip="t('editor_tooltips.preview_cancel')"
            @click="$emit('cancel')"
          >
            {{ t('common.cancel') }}
          </button>
        </div>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from '@/composables/useI18n'
import { ChevronRight, FileText } from '@lucide/vue'
import { computed, ref, watch } from 'vue'
import type { SequenceStep } from '../../types/extraction'
import SequencePreviewRow from './SequencePreviewRow.vue'

const { t } = useI18n()

const props = defineProps<{
  steps: SequenceStep[]
  ontologyId: string
  sourceFiles?: string[]
}>()

defineEmits<{
  apply: [steps: SequenceStep[]]
  cancel: []
}>()

// ── Reactive state for local step modifications ─────────────────────────────

const localSteps = ref<SequenceStep[]>(props.steps.map((s) => ({ ...s })))

watch(
  () => props.steps,
  (steps) => {
    localSteps.value = steps.map((s) => ({ ...s }))
  },
  { deep: true }
)

// ── Computed ────────────────────────────────────────────────────────────────

const includedCount = computed(() => localSteps.value.filter((s) => s.included).length)
const duplicateCount = computed(() => localSteps.value.filter((s) => s.isDuplicate).length)
const filteredIncluded = computed(() => localSteps.value.filter((s) => s.included))

// Group by source file for batch mode
interface StepGroup {
  sourceFile: string
  steps: SequenceStep[]
  expanded: boolean
}

const expandedGroups = ref<Set<string>>(new Set())

const groupedSteps = computed<StepGroup[]>(() => {
  const groups = new Map<string, SequenceStep[]>()
  for (const step of localSteps.value) {
    const key = step.sourceFile || 'unknown'
    if (!groups.has(key)) {
      groups.set(key, [])
    }
    groups.get(key)?.push(step)
  }

  return Array.from(groups.entries()).map(([sourceFile, steps]) => ({
    sourceFile,
    steps,
    expanded: expandedGroups.value.size === 0 || expandedGroups.value.has(sourceFile)
  }))
})

// ── Handlers ────────────────────────────────────────────────────────────────

function onToggleInclude(stepId: string) {
  const step = localSteps.value.find((s) => s.id === stepId)
  if (step) {
    step.included = !step.included
  }
}

function onUpdateLabel(stepId: string, label: string) {
  const step = localSteps.value.find((s) => s.id === stepId)
  if (step) {
    step.label = label
  }
}

function toggleGroup(sourceFile: string) {
  if (expandedGroups.value.has(sourceFile)) {
    expandedGroups.value.delete(sourceFile)
  } else {
    expandedGroups.value.add(sourceFile)
  }
}

function selectAll() {
  console.debug('[SequencePreview] select all steps')
  for (const step of localSteps.value) {
    step.included = true
  }
}

function deselectAll() {
  console.debug('[SequencePreview] deselect all steps')
  for (const step of localSteps.value) {
    step.included = false
  }
}
</script>

<style scoped>
.preview {
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-lg);
  background: var(--card);
  color: var(--card-foreground);
  overflow: hidden;
}

.preview__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: var(--space-3) var(--space-4);
  border-bottom: 1px solid var(--border-subtle);
  background: var(--surface-secondary);
}

.preview__title {
  font-size: var(--font-size-base);
  font-weight: var(--font-weight-semibold);
  margin: 0;
  color: var(--text-primary);
}

.preview__counter {
  font-size: var(--font-size-sm);
  color: var(--text-muted);
}

.preview__counter strong {
  color: var(--text-primary);
}

.preview__empty {
  padding: var(--space-8);
  text-align: center;
}

.preview__empty-text {
  color: var(--text-muted);
  font-size: var(--font-size-sm);
  margin: 0;
}

.preview__group {
  border-bottom: 1px solid var(--border-subtle);
}

.preview__group:last-child {
  border-bottom: none;
}

.preview__group-header {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  width: 100%;
  padding: var(--space-2) var(--space-4);
  background: var(--surface-secondary);
  border: none;
  cursor: pointer;
  color: var(--text-primary);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  text-align: left;
}

.preview__group-header:hover {
  background: var(--surface-tertiary);
}

.preview__group-chevron {
  transition: transform 0.2s;
  color: var(--text-muted);
}

.preview__group-chevron--open {
  transform: rotate(90deg);
}

.preview__group-title {
  flex: 1;
}

.preview__group-count {
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

.preview__group-body {
  /* Nested inside group - rows render here */
}

.preview__column-headers {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-3);
  background: var(--surface-secondary);
  border-bottom: 2px solid var(--border);
  font-size: var(--font-size-xs);
  font-weight: var(--font-weight-semibold);
  color: var(--text-muted);
  text-transform: uppercase;
  letter-spacing: 0.05em;
}

.preview__col-checkbox {
  width: 36px;
  flex-shrink: 0;
}

.preview__col-operation {
  width: 80px;
  flex-shrink: 0;
}

.preview__col-entity {
  width: 180px;
  flex-shrink: 0;
}

.preview__col-label {
  flex: 1;
}

.preview__col-context {
  width: 120px;
  flex-shrink: 0;
}

.preview__col-duplicate {
  width: 90px;
  flex-shrink: 0;
}

.preview__footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: var(--space-3) var(--space-4);
  border-top: 1px solid var(--border-subtle);
  background: var(--surface-secondary);
}

.preview__footer-actions {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  font-size: var(--font-size-sm);
}

.preview__select-all-btn,
.preview__deselect-all-btn {
  background: none;
  border: none;
  color: var(--primary);
  cursor: pointer;
  font-size: var(--font-size-sm);
  padding: 0;
}

.preview__select-all-btn:hover,
.preview__deselect-all-btn:hover {
  text-decoration: underline;
}

.preview__separator {
  color: var(--border);
}

.preview__duplicates-info {
  color: var(--warning);
  font-size: var(--font-size-xs);
}

.preview__footer-apply {
  display: flex;
  gap: var(--space-2);
}

.preview__apply-btn {
  padding: var(--space-2) var(--space-4);
  border-radius: var(--radius-md);
  border: 1px solid var(--primary);
  background: var(--primary);
  color: var(--text-inverse);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  cursor: pointer;
  transition: background var(--transition-fast);
}

.preview__apply-btn:hover:not(:disabled) {
  background: var(--primary-hover);
}

.preview__apply-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.preview__cancel-btn {
  padding: var(--space-2) var(--space-4);
  border-radius: var(--radius-md);
  border: 1px solid var(--border-subtle);
  background: transparent;
  color: var(--text-secondary);
  font-size: var(--font-size-sm);
  cursor: pointer;
}

.preview__cancel-btn:hover {
  background: var(--surface-secondary);
}
</style>
