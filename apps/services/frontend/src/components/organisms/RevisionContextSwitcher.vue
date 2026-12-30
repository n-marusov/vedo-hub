<!-- @ctx: Revision context switcher — branch/tag/commit picker with read-only snapshot banner -->
<template>
  <div class="revision-context">
    <div class="revision-context__picker">
      <button
        ref="triggerRef"
        class="revision-context__trigger"
        type="button"
        data-testid="revision-context-trigger"
        aria-haspopup="listbox"
        :aria-expanded="open"
        :aria-controls="listboxId"
        :disabled="loading"
        :data-tooltip="t('editor_tooltips.branch_switcher')"
        @click="toggleOpen"
        @keydown.down.prevent="openList"
        @keydown.esc="close"
      >
        <GitBranch :size="14" aria-hidden="true" />
        <span class="revision-context__label">{{ t('revision_context.current_ref') }}</span>
        <span class="revision-context__value" :title="currentRef || ''">{{ currentRefLabel }}</span>
        <span v-if="refType" class="revision-context__type">· {{ refTypeLabel(refType) }}</span>
        <ChevronDown :size="12" aria-hidden="true" />
      </button>

      <span v-if="dirty" class="revision-context__dirty" data-testid="revision-context-dirty">
        {{ t('revision_context.dirty') }}
      </span>

      <div v-if="open" class="revision-context__popover">
        <div class="revision-context__search">
          <Search :size="14" aria-hidden="true" />
          <input
            ref="searchRef"
            v-model="query"
            class="revision-context__search-input"
            type="search"
            data-testid="revision-context-search"
            :placeholder="t('revision_context.search_placeholder')"
            :aria-label="t('revision_context.search_placeholder')"
            :data-tooltip="t('editor_tooltips.revision_search')"
            :aria-controls="listboxId"
            :aria-activedescendant="activeOptionId"
            @keydown.down.prevent="moveActive(1)"
            @keydown.up.prevent="moveActive(-1)"
            @keydown.enter.prevent="selectActive"
            @keydown.esc.prevent="close"
          />
        </div>

        <div
          :id="listboxId"
          ref="listRef"
          class="revision-context__list"
          role="listbox"
          data-testid="revision-context-listbox"
          :aria-label="t('revision_context.list_label')"
        >
          <button
            v-for="(refItem, index) in filteredRefs"
            :id="optionId(refItem, index)"
            :key="`${refItem.type}:${refItem.name}`"
            class="revision-context__option"
            :class="{ 'revision-context__option--active': index === activeIndex }"
            type="button"
            role="option"
            :aria-selected="refItem.name === currentRef"
            :data-testid="`revision-context-option-${refItem.name}`"
            :data-tooltip="t('editor_tooltips.revision_option')"
            @mouseenter="activeIndex = index"
            @click="requestSelect(refItem)"
          >
            <span class="revision-context__option-main">
              <span class="revision-context__option-name">{{ optionLabel(refItem) }}</span>
              <span v-if="commitMeta(refItem)" class="revision-context__option-meta">
                {{ commitMeta(refItem) }}
              </span>
            </span>
            <span class="revision-context__option-type">· {{ refTypeLabel(refItem.type) }}</span>
            <Lock v-if="refItem.isProtected" :size="12" aria-hidden="true" />
          </button>
          <p v-if="filteredRefs.length === 0" class="revision-context__empty">
            {{ t('revision_context.empty') }}
          </p>
        </div>
      </div>

      <div
        v-if="pendingRef"
        class="revision-context__confirm"
        role="alertdialog"
        aria-modal="false"
        data-testid="revision-context-confirm"
        :aria-label="t('revision_context.dirty_confirm_title')"
      >
        <p class="revision-context__confirm-text">
          {{ t('revision_context.dirty_confirm_text', { ref: pendingRef.name }) }}
        </p>
        <div class="revision-context__confirm-actions">
          <button
            class="revision-context__btn"
            type="button"
            data-testid="revision-context-confirm-cancel"
            :data-tooltip="t('editor_tooltips.revision_cancel')"
            @click="cancelPending"
          >
            {{ t('common.cancel') }}
          </button>
          <button
            class="revision-context__btn revision-context__btn--danger"
            type="button"
            data-testid="revision-context-confirm-accept"
            :data-tooltip="t('editor_tooltips.revision_accept')"
            @click="acceptPending"
          >
            {{ t('revision_context.dirty_confirm_action') }}
          </button>
        </div>
      </div>
    </div>

    <p v-if="error" class="revision-context__error" role="alert">{{ error }}</p>

    <div
      v-if="isReadOnly"
      class="revision-context__banner"
      role="status"
      data-testid="revision-context-readonly-banner"
    >
      <Lock :size="14" aria-hidden="true" />
      <span>{{ t('revision_context.readonly_banner', { ref: currentRef || '' }) }}</span>
      <button
        class="revision-context__btn"
        type="button"
        data-testid="revision-context-return"
        :data-tooltip="t('editor_tooltips.return_to_branch')"
        @click="$emit('returnToBranch')"
      >
        {{ t('revision_context.return_to_branch', { branch: workingBranch || 'main' }) }}
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { RefInfo } from '@/api/versioning'
import { useI18n } from '@/composables/useI18n'
import type { RefType } from '@/composables/useVersionContext'
import { formatDateValue } from '@/utils/presentation'
import { ChevronDown, GitBranch, Lock, Search } from '@lucide/vue'
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'

const props = defineProps<{
  refs: RefInfo[]
  currentRef: string | null
  refType?: RefType
  workingBranch: string | null
  dirty?: boolean
  isReadOnly?: boolean
  loading?: boolean
  error?: string | null
}>()

const emit = defineEmits<{
  select: [payload: { ref: RefInfo; force: boolean }]
  returnToBranch: []
}>()

const { t, locale } = useI18n()

const open = ref(false)
const query = ref('')
const activeIndex = ref(0)
const pendingRef = ref<RefInfo | null>(null)
const triggerRef = ref<HTMLButtonElement | null>(null)
const searchRef = ref<HTMLInputElement | null>(null)
const listRef = ref<HTMLElement | null>(null)
const listboxId = 'revision-context-listbox'

const filteredRefs = computed(() => {
  const term = query.value.trim().toLowerCase()
  if (!term) return props.refs
  return props.refs.filter((item) =>
    `${item.name} ${item.type} ${item.message ?? ''} ${item.authorName ?? ''}`
      .toLowerCase()
      .includes(term)
  )
})

const currentRefLabel = computed(() => {
  const selected = props.refs.find((item) => item.name === props.currentRef)
  if (selected?.type === 'commit' && selected.message) return selected.message
  if (selected?.type === 'commit') return props.currentRef?.slice(0, 7) || '—'
  return props.currentRef || '—'
})

function optionLabel(item: RefInfo): string {
  if (item.type === 'commit') {
    if (item.message) return item.message
    return item.name.slice(0, 7)
  }
  return item.name
}

function commitMeta(item: RefInfo): string {
  if (item.type !== 'commit') return ''
  const parts: string[] = []
  if (item.authorName) parts.push(item.authorName)
  if (item.createdAt) parts.push(formatDateValue(item.createdAt, locale.value))
  if (!parts.length && item.message) parts.push(item.name.slice(0, 7))
  return parts.join(' · ')
}

function scrollActiveIntoView(): void {
  if (!open.value) return
  void nextTick(() => {
    const container = listRef.value
    if (!container) return
    const id = activeOptionId.value
    const target = id ? (container.querySelector<HTMLElement>(`[id="${id}"]`) ?? null) : null
    if (target && typeof target.scrollIntoView === 'function') {
      target.scrollIntoView({ block: 'nearest' })
    }
  })
}

const activeOptionId = computed(() => {
  const item = filteredRefs.value[activeIndex.value]
  return item ? optionId(item, activeIndex.value) : undefined
})

watch(filteredRefs, (list) => {
  if (activeIndex.value >= list.length) activeIndex.value = Math.max(0, list.length - 1)
})

function optionId(item: RefInfo, index: number): string {
  return `revision-context-option-${item.type}-${item.name}-${index}`
}

function refTypeLabel(type: RefType): string {
  if (type === 'tag') return t('revision_context.type_tag')
  if (type === 'commit') return t('revision_context.type_commit')
  return t('revision_context.type_branch')
}

function toggleOpen(): void {
  if (open.value) close()
  else openList()
}

function openList(): void {
  open.value = true
  query.value = ''
  activeIndex.value = Math.max(
    0,
    props.refs.findIndex((item) => item.name === props.currentRef)
  )
  void nextTick(() => searchRef.value?.focus())
  scrollActiveIntoView()
}

watch(activeIndex, () => {
  scrollActiveIntoView()
})

function close(): void {
  open.value = false
  void nextTick(() => triggerRef.value?.focus())
}

function moveActive(delta: number): void {
  const total = filteredRefs.value.length
  if (total === 0) return
  activeIndex.value = (activeIndex.value + delta + total) % total
  scrollActiveIntoView()
}

function selectActive(): void {
  const item = filteredRefs.value[activeIndex.value]
  if (item) requestSelect(item)
}

function requestSelect(item: RefInfo): void {
  if (props.dirty && item.name !== props.currentRef) {
    pendingRef.value = item
    close()
    return
  }
  emit('select', { ref: item, force: false })
  close()
}

function cancelPending(): void {
  pendingRef.value = null
  void nextTick(() => triggerRef.value?.focus())
}

function acceptPending(): void {
  const target = pendingRef.value
  pendingRef.value = null
  if (target) emit('select', { ref: target, force: true })
  close()
}

function onDocumentPointerDown(event: MouseEvent): void {
  const target = event.target as Node | null
  if (!open.value || !target) return
  const root = triggerRef.value?.closest('.revision-context')
  if (root && !root.contains(target)) open.value = false
}

document.addEventListener('mousedown', onDocumentPointerDown)
onBeforeUnmount(() => document.removeEventListener('mousedown', onDocumentPointerDown))
</script>

<style scoped>
.revision-context {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.revision-context__picker {
  position: relative;
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.revision-context__trigger {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  min-height: var(--control-height-sm);
  padding: 0 var(--space-3);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background: var(--card);
  color: var(--text-primary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  cursor: pointer;
}

.revision-context__trigger:focus-visible,
.revision-context__btn:focus-visible,
.revision-context__option:focus-visible {
  outline: 2px solid var(--ring);
  outline-offset: 2px;
}

.revision-context__label {
  color: var(--text-muted);
}

.revision-context__value {
  color: var(--foreground);
  font-weight: var(--font-weight-semibold);
}

.revision-context__type {
  color: var(--text-muted);
}

.revision-context__dirty {
  padding: 2px 8px;
  border-radius: var(--radius-full);
  background: var(--status-warning-bg);
  color: var(--status-warning);
  font-size: var(--font-size-xs);
}

.revision-context__popover {
  position: absolute;
  top: calc(100% + var(--space-1));
  left: 0;
  z-index: var(--z-dropdown);
  width: min(360px, 90vw);
  background: var(--card);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-lg);
  padding: var(--space-2);
}

.revision-context__search {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  padding: var(--space-1) var(--space-2);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  margin-bottom: var(--space-2);
}

.revision-context__search-input {
  flex: 1;
  border: 0;
  background: transparent;
  color: var(--foreground);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  outline: none;
}

.revision-context__list {
  display: flex;
  flex-direction: column;
  max-height: min(420px, 60vh);
  overflow-y: auto;
  overscroll-behavior: contain;
}

.revision-context__option {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  width: 100%;
  padding: var(--space-2);
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--foreground);
  text-align: left;
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  cursor: pointer;
}

.revision-context__option-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.revision-context__option-meta {
  color: var(--text-muted);
  font-size: var(--font-size-3xs);
}

.revision-context__option--active,
.revision-context__option:hover {
  background: var(--surface-hover);
}

.revision-context__option-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.revision-context__option-type {
  color: var(--text-muted);
}

.revision-context__empty {
  margin: var(--space-2);
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

.revision-context__confirm {
  position: absolute;
  top: calc(100% + var(--space-1));
  left: 0;
  z-index: var(--z-dropdown);
  width: min(340px, 90vw);
  padding: var(--space-3);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-lg);
  background: var(--card);
  box-shadow: var(--shadow-lg);
}

.revision-context__confirm-text {
  margin: 0 0 var(--space-2);
  font-size: var(--font-size-sm);
}

.revision-context__confirm-actions {
  display: flex;
  justify-content: flex-end;
  gap: var(--space-2);
}

.revision-context__btn {
  min-height: var(--control-height-sm);
  padding: 0 var(--space-3);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background: var(--surface-secondary);
  color: var(--foreground);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  cursor: pointer;
}

.revision-context__btn--danger {
  border-color: var(--border-error);
  color: var(--destructive-text);
}

.revision-context__error {
  margin: 0;
  color: var(--status-error);
  font-size: var(--font-size-xs);
}

.revision-context__banner {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  width: 100%;
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--status-warning);
  border-radius: var(--radius-md);
  background: var(--status-warning-bg);
  color: var(--foreground);
  font-size: var(--font-size-xs);
}

.revision-context__banner .revision-context__btn {
  margin-left: auto;
}

@media (max-width: 640px) {
  .revision-context__popover,
  .revision-context__confirm {
    position: fixed;
    left: var(--space-2);
    right: var(--space-2);
    width: auto;
  }
}
</style>
