<!-- @ctx: Organism AiSuggestionPanel — AI-powered class/property/relationship suggestions with accept/reject -->
<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<template>
  <div class="ai-suggestions" role="region" :aria-label="t('ai_suggestions.label')">
    <!-- Header -->
    <div class="ai-suggestions__header">
      <h3 class="ai-suggestions__title">
        <Zap :size="14" class="ai-suggestions__icon" />
        {{ t('ai_suggestions.title') }}
      </h3>
      <span v-if="acceptedCount > 0" class="ai-suggestions__accepted-badge">
        {{ t('ai_suggestions.accepted_count', { count: String(acceptedCount) }) }}
      </span>
    </div>

    <!-- Action buttons (shown when not loading and no suggestions active) -->
    <div v-if="!loading && suggestions.length === 0 && !errorMsg" class="ai-suggestions__actions">
      <button
        class="ai-suggestions__action-btn"
        type="button"
        data-testid="suggest-subclasses"
        :disabled="isRequesting"
        :data-tooltip="t('editor_tooltips.suggest_subclasses')"
        @click="fetchSuggestions('class')"
      >
        {{ t('ai_suggestions.suggest_subclasses') }}
      </button>
      <button
        class="ai-suggestions__action-btn"
        type="button"
        data-testid="suggest-properties"
        :disabled="isRequesting"
        :data-tooltip="t('editor_tooltips.suggest_properties')"
        @click="fetchSuggestions('property')"
      >
        {{ t('ai_suggestions.suggest_properties') }}
      </button>
      <button
        class="ai-suggestions__action-btn"
        type="button"
        data-testid="suggest-relationships"
        :disabled="isRequesting"
        :data-tooltip="t('editor_tooltips.suggest_relationships')"
        @click="fetchSuggestions('relationship')"
      >
        {{ t('ai_suggestions.suggest_relationships') }}
      </button>
    </div>

    <!-- Loading state -->
    <div v-if="loading" class="ai-suggestions__loading">
      <span class="ai-suggestions__spinner"></span>
      <span class="ai-suggestions__loading-text">{{ t('ai_suggestions.generating') }}</span>
    </div>

    <!-- Error state -->
    <div v-if="errorMsg" class="ai-suggestions__error">
      <span class="ai-suggestions__error-icon">!</span>
      <span class="ai-suggestions__error-text">{{ errorMsg }}</span>
      <button class="ai-suggestions__retry-btn" type="button" :data-tooltip="t('editor_tooltips.suggestion_retry')" @click="retry">{{ t('ai_suggestions.retry') }}</button>
    </div>

    <!-- Empty state -->
    <div v-if="!loading && !errorMsg && suggestions.length === 0 && !isRequesting" class="ai-suggestions__empty">
      <p class="ai-suggestions__empty-text">{{ t('ai_suggestions.empty') }}</p>
    </div>

    <!-- Suggestions list -->
    <div v-if="suggestions.length > 0 && !loading" class="ai-suggestions__list">
      <div
        v-for="suggestion in suggestions"
        :key="suggestion.id"
        class="ai-suggestion-item"
        :class="{ 'ai-suggestion-item--accepted': acceptedIds.has(suggestion.id) }"
        data-testid="ai-suggestion-item"
      >
        <div class="ai-suggestion-item__header">
          <span class="ai-suggestion-item__type-badge" :class="`ai-suggestion-item__type-badge--${suggestion.type}`">
            {{ typeLabel(suggestion.type) }}
          </span>
          <span class="ai-suggestion-item__confidence" :title="t('ai_suggestions.confidence', { value: String(Math.round(suggestion.confidence * 100)) })">
            {{ Math.round(suggestion.confidence * 100) }}%
          </span>
        </div>

        <div class="ai-suggestion-item__label">{{ suggestion.label }}</div>
        <div v-if="suggestion.description" class="ai-suggestion-item__desc">{{ suggestion.description }}</div>
        <div v-if="suggestion.parentLabel" class="ai-suggestion-item__parent">
          {{ t('ai_suggestions.parent', { label: '' }) }}<code>{{ suggestion.parentLabel }}</code>
        </div>
        <div class="ai-suggestion-item__rationale">{{ suggestion.rationale }}</div>

        <div class="ai-suggestion-item__actions">
          <button
            v-if="!acceptedIds.has(suggestion.id)"
            class="ai-suggestion-item__accept-btn"
            type="button"
            :disabled="acceptingId === suggestion.id"
            :data-tooltip="t('editor_tooltips.suggestion_accept')"
            @click="acceptSuggestion(suggestion)"
          >
            <span v-if="acceptingId === suggestion.id" class="ai-suggestions__spinner"></span>
            {{ acceptingId === suggestion.id ? t('ai_suggestions.applying') : t('ai_suggestions.accept') }}
          </button>
          <button
            v-else
            class="ai-suggestion-item__accepted-btn"
            type="button"
            disabled
            :data-tooltip="t('editor_tooltips.suggestion_accept')"
          >
            ✓ {{ t('ai_suggestions.accepted') }}
          </button>
          <button
            class="ai-suggestion-item__reject-btn"
            type="button"
            :disabled="acceptingId === suggestion.id"
            :data-tooltip="t('editor_tooltips.suggestion_dismiss')"
            @click="rejectSuggestion(suggestion.id)"
          >
            {{ t('ai_suggestions.dismiss') }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from '@/composables/useI18n'
import { Zap } from '@lucide/vue'
import { computed, ref } from 'vue'
import { suggestClasses, suggestProperties, suggestRelationships } from '../../api/ai'
import type { AiSuggestionResult } from '../../api/ai'
import { useErrorPresentation } from '../../composables/useErrorPresentation'
import type { AiSuggestion } from '../../types/extraction'

const props = defineProps<{
  ontologyId: string
  classId: string | null
  disabled?: boolean
}>()

const emit = defineEmits<{
  'suggestion-accepted': [suggestion: AiSuggestion]
  'suggestion-rejected': [suggestionId: string]
}>()

const { addError } = useErrorPresentation()
const { t } = useI18n()

// ── State ──────────────────────────────────────────────────────────────────

const loading = ref(false)
const isRequesting = ref(false)
const errorMsg = ref<string | null>(null)
const suggestions = ref<AiSuggestion[]>([])
const acceptedIds = ref(new Set<string>())
const acceptingId = ref<string | null>(null)
const currentType = ref<'class' | 'property' | 'relationship' | null>(null)

// ── Computed ───────────────────────────────────────────────────────────────

const acceptedCount = computed(() => acceptedIds.value.size)

function typeLabel(type: string): string {
  switch (type) {
    case 'class':
      return t('sequence_preview.op_class')
    case 'property':
      return t('sequence_preview.op_property')
    case 'relationship':
      return t('ai_suggestions.relationship')
    default:
      return type
  }
}

// ── Fetch suggestions ────────────────────────────────────────────────────

async function fetchSuggestions(type: 'class' | 'property' | 'relationship'): Promise<void> {
  if (!props.classId || isRequesting.value) return

  isRequesting.value = true
  loading.value = true
  errorMsg.value = null
  suggestions.value = []
  currentType.value = type

  console.info('[AiSuggestionPanel] fetching suggestions', {
    ontologyId: props.ontologyId,
    classId: props.classId,
    type
  })

  try {
    let result: AiSuggestionResult | undefined
    switch (type) {
      case 'class':
        result = await suggestClasses({
          ontologyId: props.ontologyId,
          classId: props.classId
        })
        break
      case 'property':
        result = await suggestProperties({
          ontologyId: props.ontologyId,
          classId: props.classId
        })
        break
      case 'relationship':
        result = await suggestRelationships({
          ontologyId: props.ontologyId,
          classId: props.classId
        })
        break
    }

    suggestions.value = result?.suggestions ?? []

    console.info('[AiSuggestionPanel] suggestions received', {
      count: result?.suggestions.length ?? 0,
      type
    })
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    errorMsg.value = msg
    addError('AI-SUGGEST-FAILED', msg)
    console.error('[AiSuggestionPanel] failed to fetch suggestions', {
      error: msg
    })
  } finally {
    loading.value = false
    isRequesting.value = false
  }
}

// ── Accept suggestion ─────────────────────────────────────────────────────

async function acceptSuggestion(suggestion: AiSuggestion): Promise<void> {
  acceptingId.value = suggestion.id

  console.info('[AiSuggestionPanel] accepting suggestion', {
    id: suggestion.id,
    label: suggestion.label,
    type: suggestion.type
  })

  try {
    // Emit for the parent to handle the actual CRUD operation
    emit('suggestion-accepted', suggestion)
    acceptedIds.value.add(suggestion.id)

    console.info('[AiSuggestionPanel] suggestion accepted', {
      id: suggestion.id
    })
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    addError('AI-ACCEPT-FAILED', msg)
    console.error('[AiSuggestionPanel] accept failed', {
      error: msg
    })
  } finally {
    acceptingId.value = null
  }
}

// ── Reject / dismiss suggestion ───────────────────────────────────────────

function rejectSuggestion(suggestionId: string): void {
  console.info('[AiSuggestionPanel] dismissing suggestion', {
    id: suggestionId
  })
  suggestions.value = suggestions.value.filter((s) => s.id !== suggestionId)
  emit('suggestion-rejected', suggestionId)
}

// ── Retry after error ─────────────────────────────────────────────────────

function retry(): void {
  if (isRequesting.value) return
  if (currentType.value) {
    fetchSuggestions(currentType.value)
  } else {
    errorMsg.value = null
    suggestions.value = []
  }
}
</script>

<style scoped>
.ai-suggestions {
  display: flex;
  flex-direction: column;
  gap: var(--space-3, 12px);
  padding: var(--space-3, 12px);
  border-top: 1px solid var(--border-subtle);
}

.ai-suggestions__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.ai-suggestions__title {
  display: flex;
  align-items: center;
  gap: var(--space-2, 6px);
  font-size: var(--font-size-sm, 13px);
  font-weight: var(--font-weight-semibold, 600);
  color: var(--text-primary);
  margin: 0;
}

.ai-suggestions__icon {
  color: var(--primary);
}

.ai-suggestions__accepted-badge {
  font-size: var(--font-size-xs);
  font-weight: var(--font-weight-medium);
  color: var(--primary-text);
  background: var(--primary-muted);
  padding: 2px var(--space-2);
  border-radius: var(--radius-full);
}

.ai-suggestions__actions {
  display: flex;
  flex-direction: column;
  gap: var(--space-2, 6px);
}

.ai-suggestions__action-btn {
  padding: var(--space-2, 8px) var(--space-3, 12px);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md, 8px);
  background: var(--surface-secondary);
  color: var(--text-primary);
  font-size: var(--font-size-sm, 13px);
  font-family: var(--font-family-sans);
  cursor: pointer;
  text-align: left;
  transition: border-color var(--transition-fast, 0.15s);
}

.ai-suggestions__action-btn:hover:not(:disabled) {
  border-color: var(--primary);
}

.ai-suggestions__action-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.ai-suggestions__loading {
  display: flex;
  align-items: center;
  gap: var(--space-2, 8px);
  padding: var(--space-3, 12px);
  color: var(--text-muted);
  font-size: var(--font-size-sm, 13px);
}

.ai-suggestions__loading-text {
  font-style: italic;
}

.ai-suggestions__error {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-3) var(--space-4);
  border: 1px solid var(--border-error);
  border-radius: var(--radius-md);
  background: var(--status-error-bg);
  color: var(--destructive-text);
  font-size: var(--font-size-sm);
}

.ai-suggestions__error-icon {
  width: 20px;
  height: 20px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--radius-full);
  background: var(--status-error-bg);
  border: 1px solid var(--border-error);
  color: var(--destructive-text);
  font-weight: var(--font-weight-semibold);
  font-size: var(--font-size-xs);
  flex-shrink: 0;
}

.ai-suggestions__error-text {
  flex: 1;
}

.ai-suggestions__retry-btn {
  min-height: var(--control-height-sm);
  padding: 0 var(--space-3);
  border-radius: var(--radius-md);
  border: 1px solid var(--border-default);
  background: transparent;
  color: var(--text-primary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  cursor: pointer;
}

.ai-suggestions__retry-btn:hover {
  background: var(--surface-hover);
}

.ai-suggestions__retry-btn:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.ai-suggestions__empty {
  padding: var(--space-3, 12px);
}

.ai-suggestions__empty-text {
  margin: 0;
  font-size: var(--font-size-sm, 13px);
  color: var(--text-muted);
  font-style: italic;
}

/* ── Suggestion items ─────────────────────────────────── */

.ai-suggestions__list {
  display: flex;
  flex-direction: column;
  gap: var(--space-2, 8px);
}

.ai-suggestion-item {
  display: flex;
  flex-direction: column;
  gap: var(--space-1, 4px);
  padding: var(--space-2, 8px) var(--space-3, 12px);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md, 8px);
  background: var(--surface-secondary);
  transition: border-color var(--transition-fast, 0.15s);
}

.ai-suggestion-item--accepted {
  border-color: var(--primary-border);
  background: var(--primary-muted);
}

.ai-suggestion-item__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.ai-suggestion-item__type-badge {
  font-size: var(--font-size-xs, 12px);
  font-weight: var(--font-weight-medium, 500);
  padding: 1px 6px;
  border-radius: var(--radius-sm, 6px);
}

.ai-suggestion-item__type-badge--class {
  background: var(--status-info-bg);
  color: var(--info);
}

.ai-suggestion-item__type-badge--property {
  background: var(--primary-muted);
  color: var(--agent);
}

.ai-suggestion-item__type-badge--relationship {
  background: var(--status-warning-bg);
  color: var(--warning);
}

.ai-suggestion-item__confidence {
  font-size: var(--font-size-xs, 12px);
  color: var(--text-muted);
  font-weight: var(--font-weight-medium, 500);
}

.ai-suggestion-item__label {
  font-size: var(--font-size-sm, 13px);
  font-weight: var(--font-weight-semibold, 600);
  color: var(--text-primary);
}

.ai-suggestion-item__desc {
  font-size: var(--font-size-xs, 12px);
  color: var(--text-secondary);
}

.ai-suggestion-item__parent {
  font-size: var(--font-size-xs, 12px);
  color: var(--text-muted);
}

.ai-suggestion-item__parent code {
  color: var(--text-secondary);
}

.ai-suggestion-item__rationale {
  font-size: var(--font-size-xs, 12px);
  color: var(--text-muted);
  font-style: italic;
  line-height: 1.4;
}

.ai-suggestion-item__actions {
  display: flex;
  gap: var(--space-2, 8px);
  margin-top: var(--space-1, 4px);
}

.ai-suggestion-item__accept-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-1);
  min-height: var(--control-height-sm);
  padding: 0 var(--space-3);
  border: 1px solid var(--primary-border);
  border-radius: var(--radius-md);
  background: var(--primary);
  color: var(--primary-foreground);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  cursor: pointer;
}

.ai-suggestion-item__accept-btn:hover:not(:disabled) {
  background: var(--primary-hover);
}

.ai-suggestion-item__accept-btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.ai-suggestion-item__accepted-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: var(--control-height-sm);
  padding: 0 var(--space-3);
  border: 1px solid var(--primary-border);
  border-radius: var(--radius-md);
  background: var(--primary-muted);
  color: var(--primary-text);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  cursor: default;
}

.ai-suggestion-item__reject-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: var(--control-height-sm);
  padding: 0 var(--space-3);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--text-secondary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  cursor: pointer;
}

.ai-suggestion-item__reject-btn:hover:not(:disabled) {
  border-color: var(--destructive);
  color: var(--destructive-text);
}

.ai-suggestion-item__reject-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.ai-suggestions__spinner {
  display: inline-block;
  width: 12px;
  height: 12px;
  border: 2px solid currentColor;
  border-right-color: transparent;
  border-radius: 50%;
  animation: spin 0.6s linear infinite;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
