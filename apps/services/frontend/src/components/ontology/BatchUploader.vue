<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: Organism BatchUploader — multi-file upload with per-file progress and conflict resolution -->
<template>
  <div class="batch-uploader" role="region" :aria-label="t('batch_uploader.label')">
    <!-- File drop zone -->
    <div
      :class="['batch-uploader__dropzone', { 'batch-uploader__dropzone--active': isDragOver, 'batch-uploader__dropzone--disabled': isProcessing }]"
      @dragenter.prevent="onDragEnter"
      @dragover.prevent="onDragOver"
      @dragleave.prevent="onDragLeave"
      @drop.prevent="onDrop"
    >
      <Upload :size="28" class="batch-uploader__drop-icon" />
      <p class="batch-uploader__drop-text">
        {{ t('batch_uploader.drop_before') }} <button type="button" class="batch-uploader__browse-link" :data-tooltip="t('editor_tooltips.upload_browse')" @click="onBrowseClick" :disabled="isProcessing">{{ t('batch_uploader.browse') }}</button>
      </p>
      <p class="batch-uploader__drop-hint">
        {{ t('batch_uploader.hint', { max: '10', formats: ALLOWED_FORMATS.join(', ') }) }}
      </p>
      <input
        ref="fileInputRef"
        type="file"
        multiple
        :accept="ALLOWED_FORMATS.join(',')"
        class="batch-uploader__input"
        @change="onFileSelected"
      />
    </div>

    <!-- File list -->
    <div v-if="files.length > 0" class="batch-uploader__files">
      <div
        v-for="fileState in files"
        :key="fileState.fileName"
        :class="['batch-uploader__file', `batch-uploader__file--${fileState.status}`]"
      >
        <FileText :size="16" class="batch-uploader__file-icon" />
        <span class="batch-uploader__file-name">{{ fileState.fileName }}</span>

        <!-- Progress bar (uploading) -->
        <div v-if="fileState.status === 'uploading'" class="batch-uploader__file-progress">
          <div class="batch-uploader__file-progress-track">
            <div class="batch-uploader__file-progress-fill" :style="{ width: `${fileState.progress}%` }"></div>
          </div>
          <span class="batch-uploader__file-progress-text">{{ fileState.progress }}%</span>
        </div>

        <!-- Status indicators -->
        <span v-if="fileState.status === 'pending'" class="batch-uploader__file-status batch-uploader__file-status--pending">{{ t('batch_uploader.pending') }}</span>
        <span v-if="fileState.status === 'success'" class="batch-uploader__file-status batch-uploader__file-status--success">
          {{ t('batch_uploader.steps', { count: String(fileState.preview?.steps.length ?? 0) }) }}
        </span>
        <span v-if="fileState.status === 'error'" class="batch-uploader__file-status batch-uploader__file-status--error" :title="fileState.error">
          {{ t('batch_uploader.failed') }}
        </span>

        <!-- Remove button -->
        <button
          v-if="fileState.status === 'pending' || fileState.status === 'error'"
          class="batch-uploader__file-remove"
          type="button"
          :aria-label="t('batch_uploader.remove', { name: fileState.fileName })"
          :data-tooltip="t('editor_tooltips.batch_remove_file', { name: fileState.fileName })"
          @click="removeFile(fileState.fileName)"
        >
          <X :size="14" />
        </button>
      </div>
    </div>

    <!-- Upload controls -->
    <div v-if="files.length > 0 && !allDone" class="batch-uploader__actions">
      <span class="batch-uploader__action-count">
        {{ t('batch_uploader.counts', { pending: String(pendingCount), success: String(successCount), failed: String(failedCount) }) }}
      </span>
      <div class="batch-uploader__action-buttons">
        <button
          v-if="isProcessing"
          class="batch-uploader__cancel-btn"
          type="button"
          :data-tooltip="t('editor_tooltips.batch_cancel')"
          @click="cancelUpload"
        >
          {{ t('common.cancel') }}
        </button>
        <button
          v-else
          class="batch-uploader__upload-btn"
          type="button"
          :disabled="pendingCount === 0 && failedCount === 0"
          :data-tooltip="t('editor_tooltips.batch_upload')"
          @click="startUpload"
        >
          {{ t('batch_uploader.upload') }} {{ pendingCount > 0 ? `(${pendingCount})` : '' }}
        </button>
      </div>
    </div>

    <!-- Retry failed -->
    <div v-if="hasFailedFiles && !isProcessing" class="batch-uploader__retry">
      <button class="batch-uploader__retry-btn" type="button" :data-tooltip="t('editor_tooltips.batch_retry_failed')" @click="retryFailed">
        {{ t('batch_uploader.retry_failed', { count: String(failedCount) }) }}
      </button>
    </div>



    <!-- Conflict resolver modal -->
    <ConflictResolver
      :visible="showConflicts"
      :conflicts="conflicts"
      @resolve="onResolveConflict"
      @close="showConflicts = false"
      @apply="onConflictsApplied"
    />
  </div>
</template>

<script setup lang="ts">
import { useI18n } from '@/composables/useI18n'
import { FileText, Upload, X } from '@lucide/vue'
import { ref } from 'vue'
import { ALLOWED_FORMATS } from '../../api/extraction'
import { useBatchUpload } from '../../composables/useBatchUpload'
import type { ConflictResolution, SequenceStep } from '../../types/extraction'
import ConflictResolver from './ConflictResolver.vue'

const { t } = useI18n()

const props = defineProps<{
  ontologyId: string
}>()

const emit = defineEmits<{
  'batch-complete': [result: { steps: SequenceStep[] }]
  'batch-error': [error: string]
  reset: []
}>()

// ── Batch composable ────────────────────────────────────────────────────────

const {
  files,
  mergedSteps,
  conflicts,
  isProcessing,
  hasConflicts,
  allDone,
  pendingCount,
  successCount,
  failedCount,
  hasFailedFiles,
  addFiles,
  removeFile,
  uploadAll,
  cancelUpload: cancelBatchUpload,
  resolveConflict
} = useBatchUpload()

// ── Component state ─────────────────────────────────────────────────────────

const isDragOver = ref(false)
const showConflicts = ref(false)
const fileInputRef = ref<HTMLInputElement | null>(null)
let dragCounter = 0

// ── Drag & drop ─────────────────────────────────────────────────────────────

function onDragEnter() {
  if (isProcessing.value) return
  dragCounter++
  isDragOver.value = true
}

function onDragOver() {
  if (isProcessing.value) return
  isDragOver.value = true
}

function onDragLeave() {
  dragCounter--
  if (dragCounter <= 0) {
    dragCounter = 0
    isDragOver.value = false
  }
}

function onDrop(event: DragEvent) {
  dragCounter = 0
  isDragOver.value = false
  if (isProcessing.value) return

  const droppedFiles = event.dataTransfer?.files
  if (!droppedFiles || droppedFiles.length === 0) return

  handleFiles(Array.from(droppedFiles))
}

// ── Browse ──────────────────────────────────────────────────────────────────

function onBrowseClick() {
  if (isProcessing.value) return
  fileInputRef.value?.click()
}

function onFileSelected(event: Event) {
  const input = event.target as HTMLInputElement
  const selectedFiles = input.files
  if (selectedFiles) {
    handleFiles(Array.from(selectedFiles))
  }
  input.value = ''
}

// ── File handling ───────────────────────────────────────────────────────────

function handleFiles(newFiles: File[]) {
  // Validate total count
  const totalAfterAdd = files.value.length + newFiles.length
  if (totalAfterAdd > 10) {
    console.warn('[BatchUploader] too many files, max 10')
    return
  }

  addFiles(newFiles)
}

async function startUpload() {
  console.info('[BatchUploader] starting upload', {
    pendingCount: pendingCount.value
  })

  await uploadAll(props.ontologyId)

  if (hasConflicts.value) {
    showConflicts.value = true
  } else if (allDone.value && mergedSteps.value.length > 0) {
    console.info('[BatchUploader] all files processed', {
      totalSteps: mergedSteps.value.length
    })
    emit('batch-complete', { steps: mergedSteps.value })
  }
}

function cancelUpload() {
  cancelBatchUpload()
}

function retryFailed() {
  startUpload()
}

// ── Conflict resolution ─────────────────────────────────────────────────────

function onResolveConflict(
  index: number,
  resolution: ConflictResolution['resolution'],
  customValue?: string
) {
  resolveConflict(index, resolution, customValue)
}

function onConflictsApplied() {
  showConflicts.value = false

  console.info('[BatchUploader] conflicts resolved, emitting merged steps', {
    totalSteps: mergedSteps.value.length
  })

  emit('batch-complete', { steps: mergedSteps.value })
}
</script>

<style scoped>
.batch-uploader {
  display: flex;
  flex-direction: column;
  gap: var(--space-4, 16px);
}

.batch-uploader__dropzone {
  border: 2px dashed var(--border-default);
  border-radius: var(--radius-lg);
  padding: var(--space-6);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-2);
  cursor: pointer;
  transition:
    border-color var(--transition-fast),
    background-color var(--transition-fast);
  background: var(--surface-sunken);
}

.batch-uploader__dropzone:hover,
.batch-uploader__dropzone--active {
  border-color: var(--primary-border);
  background: var(--primary-muted);
}

.batch-uploader__dropzone--disabled {
  opacity: 0.5;
  pointer-events: none;
}

.batch-uploader__drop-icon {
  color: var(--text-muted);
}

.batch-uploader__dropzone--active .batch-uploader__drop-icon {
  color: var(--primary);
}

.batch-uploader__drop-text {
  font-size: var(--font-size-base, 14px);
  color: var(--text-primary);
  margin: 0;
}

.batch-uploader__browse-link {
  background: none;
  border: none;
  color: var(--primary-text);
  cursor: pointer;
  text-decoration: underline;
  font-size: inherit;
  font-weight: var(--font-weight-medium);
  padding: 0;
}

.batch-uploader__browse-link:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.batch-uploader__drop-hint {
  font-size: var(--font-size-xs, 12px);
  color: var(--text-muted);
  margin: 0;
}

.batch-uploader__input {
  display: none;
}

.batch-uploader__files {
  display: flex;
  flex-direction: column;
  gap: var(--space-1, 4px);
}

.batch-uploader__file {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  font-size: var(--font-size-sm);
}

.batch-uploader__file--success {
  border-color: var(--status-success);
}

.batch-uploader__file--error {
  border-color: var(--border-error);
  background: var(--status-error-bg);
}

.batch-uploader__file-icon {
  color: var(--text-muted);
  flex-shrink: 0;
}

.batch-uploader__file-name {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text-primary);
}

.batch-uploader__file-progress {
  display: flex;
  align-items: center;
  gap: var(--space-1, 4px);
  width: 140px;
}

.batch-uploader__file-progress-track {
  flex: 1;
  height: 6px;
  background: var(--surface-tertiary);
  border-radius: var(--radius-full, 999px);
  overflow: hidden;
}

.batch-uploader__file-progress-fill {
  height: 100%;
  background: var(--primary);
  border-radius: var(--radius-full, 999px);
  transition: width 0.3s ease;
}

.batch-uploader__file-progress-text {
  font-size: var(--font-size-xs, 12px);
  color: var(--text-muted);
  width: 36px;
  text-align: right;
}

.batch-uploader__file-status {
  font-size: var(--font-size-xs, 12px);
  font-weight: var(--font-weight-medium, 500);
}

.batch-uploader__file-status--pending {
  color: var(--text-muted);
}

.batch-uploader__file-status--success {
  color: var(--success);
}

.batch-uploader__file-status--error {
  color: var(--status-error);
}

.batch-uploader__file-remove {
  width: var(--control-height-sm);
  height: var(--control-height-sm);
  display: flex;
  align-items: center;
  justify-content: center;
  border: none;
  background: transparent;
  color: var(--text-muted);
  cursor: pointer;
  border-radius: var(--radius-sm);
  flex-shrink: 0;
}

.batch-uploader__file-remove:hover {
  background: var(--surface-hover);
  color: var(--destructive-text);
}

.batch-uploader__file-remove:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.batch-uploader__actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.batch-uploader__action-count {
  font-size: var(--font-size-xs, 12px);
  color: var(--text-muted);
}

.batch-uploader__action-buttons {
  display: flex;
  gap: var(--space-2, 8px);
}

.batch-uploader__upload-btn,
.batch-uploader__cancel-btn {
  min-height: var(--control-height-md);
  padding: 0 var(--space-4);
  border-radius: var(--radius-md);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-base);
  font-weight: var(--font-weight-medium);
  cursor: pointer;
  border: 1px solid transparent;
}

.batch-uploader__upload-btn {
  background: var(--primary);
  border-color: var(--primary-border);
  color: var(--primary-foreground);
}

.batch-uploader__upload-btn:hover:not(:disabled) {
  background: var(--primary-hover);
}

.batch-uploader__upload-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.batch-uploader__cancel-btn {
  background: transparent;
  border-color: var(--border-default);
  color: var(--text-primary);
}

.batch-uploader__cancel-btn:hover {
  background: var(--surface-hover);
}

.batch-uploader__upload-btn:focus-visible,
.batch-uploader__cancel-btn:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.batch-uploader__retry {
  display: flex;
  justify-content: center;
}

.batch-uploader__retry-btn {
  min-height: var(--control-height-sm);
  padding: 0 var(--space-3);
  border-radius: var(--radius-md);
  border: 1px solid var(--status-warning);
  background: transparent;
  color: var(--warning);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  cursor: pointer;
}

.batch-uploader__retry-btn:hover {
  background: var(--status-warning-bg);
}

.batch-uploader__retry-btn:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.batch-uploader__preview {
  border-top: 1px solid var(--border-subtle);
  padding-top: var(--space-4, 16px);
}
</style>
