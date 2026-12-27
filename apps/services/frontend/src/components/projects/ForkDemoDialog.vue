<!-- @m8 — ForkDemoDialog: fork demo project dialog -->
<!-- Validates: REQ-USR.UI.gui-implementation -->
<!-- @ctx: Modal dialog that lists 5 demo projects from VEDO Demos group -->
<template>
	<Teleport to="body">
		<div
			v-if="modelValue"
			class="fork-dialog-overlay"
			role="dialog"
			:aria-label="t('fork_dialog.label')"
			@click.self="close"
		>
			<div ref="modalRef" class="fork-dialog-box" tabindex="-1">
				<div class="fork-dialog-header">
					<h2 class="fork-dialog-title">{{ t('fork_dialog.title') }}</h2>
					<p class="fork-dialog-desc">
						{{ t('fork_dialog.description') }}
					</p>
					<button
						class="fork-dialog-close"
						type="button"
						:aria-label="t('common.close_dialog')"
						@click="close"
					>
						<X :size="16" />
					</button>
				</div>

				<div class="fork-dialog-search">
					<Search :size="14" class="fork-search-icon" />
					<input
						v-model="searchQuery"
						class="fork-search-input"
						type="text"
						:placeholder="t('fork_dialog.search_placeholder')"
						:aria-label="t('fork_dialog.search_placeholder')"
					/>
				</div>

				<div v-if="loading" class="fork-dialog-loading">
					<span>{{ t('fork_dialog.loading') }}</span>
				</div>

				<div v-else-if="error" class="fork-dialog-error">
					<p class="fork-error-text">{{ error }}</p>
					<button class="fork-retry-btn" type="button" @click="loadProjects">
						{{ t('common.retry') }}
					</button>
				</div>

				<div
					v-else-if="filteredProjects.length === 0"
					class="fork-dialog-empty"
				>
					<Inbox :size="32" class="fork-empty-icon" />
					<p>{{ t('fork_dialog.empty') }}</p>
				</div>

				<div v-else class="fork-dialog-grid">
					<div
						v-for="(row, ri) in projectRows"
						:key="ri"
						class="fork-dialog-row"
					>
						<div
							v-for="project in row"
							:key="project.id"
							class="fork-demo-card"
						>
							<Folder :size="18" class="fork-card-icon" />
							<h3 class="fork-card-name">{{ project.name }}</h3>
							<p class="fork-card-desc">{{ project.description }}</p>
							<div
								v-if="
									project.classCount !== undefined ||
									project.propertyCount !== undefined ||
									project.domain
								"
								class="fork-card-meta"
							>
								<span v-if="project.classCount !== undefined" class="fork-card-badge">
									<Box :size="10" />{{ t('fork_dialog.classes', { count: String(project.classCount) }) }}
								</span>
								<span v-if="project.propertyCount !== undefined" class="fork-card-badge">
									<Pencil :size="10" />{{ t('fork_dialog.properties', { count: String(project.propertyCount) }) }}
								</span>
								<span v-if="project.domain" class="fork-card-badge">
									<Tag :size="10" />{{ project.domain }}
								</span>
							</div>
							<div class="fork-card-sep"></div>
							<button
								:data-testid="`fork-${project.id}`"
								class="fork-card-btn"
								type="button"
								:disabled="forking === project.id"
								@click="handleFork(project)"
							>
								<GitFork v-if="forking !== project.id" :size="12" />
								<Loader v-else :size="12" class="fork-spin" />
								{{ forking === project.id ? t('fork_dialog.forking') : t('fork_dialog.fork') }}
							</button>
						</div>
					</div>
				</div>

				<div class="fork-dialog-actions">
					<button
						class="fork-cancel-btn"
						type="button"
						data-testid="cancel-button"
						@click="close"
					>
						{{ t('common.cancel') }}
					</button>
				</div>
			</div>
		</div>
	</Teleport>
</template>

<script setup lang="ts">
import { fetchDemoProjects, forkProject } from '@/api/fork'
import type { DemoProject } from '@/api/fork'
import { useI18n } from '@/composables/useI18n'
import { useModalFocus } from '@/composables/useModalFocus'
import { Box, Folder, GitFork, Inbox, Loader, Pencil, Search, Tag, X } from '@lucide/vue'
import { computed, ref, watch } from 'vue'

const props = defineProps<{
  modelValue: boolean
}>()

const { t } = useI18n()

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
}>()

const demoProjects = ref<DemoProject[]>([])
const loading = ref(false)
const error = ref<string | null>(null)
const searchQuery = ref('')
const forking = ref<string | null>(null)

const filteredProjects = computed(() => {
  if (!searchQuery.value) return demoProjects.value
  const query = searchQuery.value.toLowerCase()
  return demoProjects.value.filter((p) => p.name.toLowerCase().includes(query))
})

/** Split projects into rows of 2 for the card grid layout. */
const projectRows = computed(() => {
  const rows: DemoProject[][] = []
  for (let i = 0; i < filteredProjects.value.length; i += 2) {
    rows.push(filteredProjects.value.slice(i, i + 2))
  }
  return rows
})

async function loadProjects() {
  loading.value = true
  error.value = null
  try {
    demoProjects.value = await fetchDemoProjects()
  } catch (e) {
    error.value = t('fork_dialog.load_error')
    console.info('[fork]', 'load failed', e)
  } finally {
    loading.value = false
  }
}

async function handleFork(project: DemoProject) {
  forking.value = project.id
  error.value = null
  try {
    const result = await forkProject(project.id)
    console.info(
      JSON.stringify({
        level: 'info',
        msg: '[fork]',
        sourceProjectId: project.id,
        newProjectId: result.project_id,
        ts: new Date().toISOString()
      })
    )
    window.location.href = `/projects/${result.project_id}/workspace`
  } catch (e) {
    const axiosError = e as {
      response?: { status?: number; data?: { error?: string } }
    }
    const serverMsg = axiosError.response?.data?.error
    if (axiosError.response?.status === 403) {
      error.value = serverMsg || t('fork_dialog.error_access')
    } else if (axiosError.response?.status === 503) {
      error.value = serverMsg || t('fork_dialog.error_unavailable')
    } else {
      error.value = serverMsg || t('fork_dialog.error_unexpected')
    }
    console.info(
      JSON.stringify({
        level: 'warn',
        msg: '[fork] failed',
        sourceProjectId: project.id,
        error: String(e),
        ts: new Date().toISOString()
      })
    )
  } finally {
    forking.value = null
  }
}

function close() {
  emit('update:modelValue', false)
}

const modalRef = ref<HTMLElement | null>(null)

useModalFocus(() => props.modelValue, { container: modalRef, onClose: close })

watch(
  () => props.modelValue,
  (open) => {
    if (open) {
      loadProjects()
    }
  },
  { immediate: true }
)
</script>

<style scoped>
.fork-dialog-overlay {
  position: fixed;
  inset: 0;
  z-index: var(--z-modal);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: var(--space-4);
  background: color-mix(in srgb, var(--background) 78%, transparent);
  backdrop-filter: blur(4px);
}

.fork-dialog-box {
  width: min(760px, calc(100vw - 32px));
  max-height: 85vh;
  overflow-y: auto;
  background: var(--surface-overlay);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-xl);
  box-shadow: var(--shadow-xl);
  padding: var(--space-6);
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  font-family: var(--font-family-sans);
}

.fork-dialog-header {
  position: relative;
  padding-right: var(--space-8);
}

.fork-dialog-title {
  margin: 0;
  font-family: var(--font-family-heading);
  font-size: var(--font-size-xl);
  font-weight: var(--font-weight-semibold);
  letter-spacing: -0.015em;
  color: var(--text-primary);
}

.fork-dialog-desc {
  margin: var(--space-1) 0 0;
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  color: var(--text-secondary);
}

.fork-dialog-close {
  position: absolute;
  top: 0;
  right: 0;
  width: var(--control-height-md);
  height: var(--control-height-md);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: none;
  border: none;
  border-radius: var(--radius-md);
  cursor: pointer;
  color: var(--text-muted);
  transition:
    background-color var(--transition-fast),
    color var(--transition-fast);
}

.fork-dialog-close:hover {
  background: var(--surface-hover);
  color: var(--text-primary);
}

.fork-dialog-close:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.fork-dialog-search {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-height: var(--control-height-md);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  padding: 0 var(--space-3);
  background: var(--surface-sunken);
  transition: border-color var(--transition-fast);
}

.fork-dialog-search:focus-within {
  border-color: var(--border-focus);
  box-shadow: 0 0 0 3px var(--primary-muted);
}

.fork-search-icon {
  color: var(--text-muted);
  flex-shrink: 0;
}

.fork-search-input {
  flex: 1;
  min-width: 0;
  border: none;
  background: transparent;
  font-family: var(--font-family-sans);
  font-size: var(--font-size-base);
  color: var(--text-primary);
  outline: none;
  padding: 0;
}

.fork-search-input::placeholder {
  color: var(--text-muted);
}

.fork-dialog-loading,
.fork-dialog-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: var(--space-8) var(--space-4);
  gap: var(--space-2);
  color: var(--text-secondary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
}

.fork-empty-icon {
  opacity: 0.5;
}

.fork-dialog-error {
  background: var(--surface-secondary);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  padding: var(--space-3);
  display: flex;
  align-items: center;
  gap: var(--space-3);
}

.fork-error-text {
  flex: 1;
  margin: 0;
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  color: var(--destructive-text);
}

.fork-retry-btn {
  min-height: var(--control-height-sm);
  border: 1px solid var(--border-default);
  background: var(--card);
  border-radius: var(--radius-md);
  padding: 0 var(--space-3);
  cursor: pointer;
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  color: var(--text-primary);
  transition: background-color var(--transition-fast);
}

.fork-retry-btn:hover {
  background: var(--surface-hover);
}

.fork-retry-btn:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.fork-dialog-grid {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.fork-dialog-row {
  display: flex;
  gap: var(--space-3);
}

.fork-demo-card {
  flex: 1;
  background: var(--card);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-lg);
  padding: var(--space-4);
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  transition:
    border-color var(--transition-fast),
    background-color var(--transition-fast);
}

.fork-demo-card:hover {
  border-color: var(--primary-border);
  background: var(--surface-hover);
}

.fork-card-icon {
  color: var(--primary-text);
}

.fork-card-name {
  margin: 0;
  font-family: var(--font-family-sans);
  font-size: var(--font-size-base);
  font-weight: var(--font-weight-semibold);
  color: var(--text-primary);
}

.fork-card-desc {
  margin: 0;
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  line-height: var(--line-height-normal);
  color: var(--text-secondary);
}

.fork-card-meta {
  display: flex;
  gap: var(--space-2);
  align-items: center;
  padding-bottom: var(--space-2);
  flex-wrap: wrap;
}

.fork-card-badge {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  background: var(--muted);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-full);
  padding: 2px var(--space-2);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  font-weight: var(--font-weight-medium);
  color: var(--text-secondary);
}

.fork-card-sep {
  height: 1px;
  background: var(--border-default);
  width: 100%;
}

.fork-card-btn {
  width: 100%;
  min-height: var(--control-height-sm);
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  background: var(--primary);
  border: 1px solid var(--primary-border);
  color: var(--primary-foreground);
  border-radius: var(--radius-md);
  padding: 0 var(--space-3);
  cursor: pointer;
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  transition: background-color var(--transition-fast);
}

.fork-card-btn:hover:not(:disabled) {
  background: var(--primary-hover);
}

.fork-card-btn:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.fork-card-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.fork-spin {
  animation: spin 1s linear infinite;
}

@keyframes spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}

.fork-dialog-actions {
  display: flex;
  justify-content: flex-end;
  gap: var(--space-2);
}

.fork-cancel-btn {
  min-height: var(--control-height-md);
  border: 1px solid var(--border-default);
  background: transparent;
  border-radius: var(--radius-md);
  padding: 0 var(--space-4);
  cursor: pointer;
  font-family: var(--font-family-sans);
  font-size: var(--font-size-base);
  font-weight: var(--font-weight-medium);
  color: var(--text-primary);
  transition: background-color var(--transition-fast);
}

.fork-cancel-btn:hover {
  background: var(--surface-hover);
}

.fork-cancel-btn:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

@media (prefers-reduced-motion: reduce) {
  .fork-spin { animation: none; }
}
</style>
