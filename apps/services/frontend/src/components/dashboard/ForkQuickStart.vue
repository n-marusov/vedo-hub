<!-- @hlv:artifact code-frontend implements spec-gui-dash-001 -->
<!-- @ctx: Fork quick-start demo project cards with actionable fork controls -->
<template>
  <section class="dash-fork card">
    <div class="fork-header">
      <GitFork :size="24" class="fork-head-icon" aria-hidden="true" />
      <div>
        <h2 class="fork-title">{{ title }}</h2>
        <p class="fork-desc">{{ description }}</p>
      </div>
    </div>
    <p
      v-if="errorMessage"
      class="fork-error"
      role="alert"
      data-testid="dashboard-fork-quick-start-error"
    >
      {{ errorMessage }}
    </p>
    <div v-if="projects.length > 0" class="fork-cards">
      <article v-for="proj in projects" :key="proj.id || proj.name" class="fork-card">
        <h3 class="fork-card-name">{{ proj.name }}</h3>
        <p class="fork-card-desc">{{ proj.description }}</p>
        <div
          v-if="proj.classCount !== undefined || proj.propertyCount !== undefined"
          class="fork-card-stats"
        >
          <span v-if="proj.classCount !== undefined" class="fork-stat">
            {{ t('fork_dialog.classes', { count: String(proj.classCount) }) }}
          </span>
          <span v-if="proj.propertyCount !== undefined" class="fork-stat">
            {{ t('fork_dialog.properties', { count: String(proj.propertyCount) }) }}
          </span>
        </div>
        <span v-if="proj.domain" class="fork-card-domain">{{ proj.domain }}</span>
        <button
          type="button"
          class="fork-card-action"
          data-testid="dashboard-fork-quick-start-fork"
          :aria-label="t('dashboard.fork_project_aria', { project: proj.name })"
          :disabled="forkingId !== null"
          :aria-busy="forkingId === proj.id"
          @click="handleFork(proj)"
        >
          <GitFork :size="12" aria-hidden="true" />
          {{ forkingId === proj.id ? t('fork_dialog.forking') : t('fork_dialog.fork') }}
        </button>
      </article>
    </div>
  </section>
</template>

<script setup lang="ts">
import { type DemoProject, forkProject } from '@/api/fork'
import { useI18n } from '@/composables/useI18n'
import { logUiEvent } from '@/utils/structured-logger'
import { GitFork } from '@lucide/vue'
import { ref } from 'vue'
import { useRouter } from 'vue-router'

defineProps<{
  title: string
  description: string
  projects: DemoProject[]
}>()

const { t } = useI18n()
const router = useRouter()
const forkingId = ref<string | null>(null)
const errorMessage = ref<string | null>(null)

async function handleFork(project: DemoProject): Promise<void> {
  if (forkingId.value !== null) return
  forkingId.value = project.id
  errorMessage.value = null
  logUiEvent('dashboard.fork.request', { sourceProjectId: project.id }, 'info')
  try {
    const result = await forkProject(project.id)
    const nested = (result as unknown as { data?: { project_id?: string } }).data
    const newProjectId = nested?.project_id ?? result.project_id
    logUiEvent('dashboard.fork.success', { sourceProjectId: project.id, newProjectId }, 'info')
    await router.push({ name: 'ontology-workspace', params: { id: newProjectId } })
  } catch (err) {
    errorMessage.value = t('fork_dialog.error_unexpected')
    logUiEvent(
      'dashboard.fork.failed',
      {
        sourceProjectId: project.id,
        error: err instanceof Error ? err.message : String(err)
      },
      'warn'
    )
  } finally {
    forkingId.value = null
  }
}
</script>

<style scoped>
.card {
  background: var(--card);
  border: 1px solid var(--border-subtle);
  border-radius: 16px;
  box-shadow: var(--shadow-sm);
}
.dash-fork {
  padding: var(--space-4);
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}
.fork-header {
  display: flex;
  align-items: flex-start;
  gap: var(--space-4);
}
.fork-head-icon {
  color: var(--primary-text);
  flex-shrink: 0;
  margin-top: 2px;
}
.fork-title {
  margin: 0;
  font-size: var(--font-size-base);
  font-weight: var(--font-weight-semibold);
  letter-spacing: -0.015em;
}
.fork-desc {
  margin: var(--space-1) 0 0;
  font-size: var(--font-size-sm);
  color: var(--text-secondary);
}
.fork-error {
  margin: 0;
  font-size: var(--font-size-sm);
  color: var(--destructive-text);
}
.fork-cards {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
  gap: var(--space-3);
}
.fork-card {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  padding: var(--space-3);
  border: 1px solid var(--border-subtle);
  border-radius: 12px;
  background: color-mix(in srgb, var(--surface-sunken) 68%, var(--card));
  transition:
    border-color var(--transition-fast),
    box-shadow var(--transition-fast),
    transform var(--transition-fast);
}
.fork-card:hover {
  border-color: var(--border-strong);
  box-shadow: var(--shadow-sm);
  transform: translateY(-1px);
}
.fork-card-name {
  margin: 0;
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-semibold);
}
.fork-card-desc {
  margin: 0;
  font-size: var(--font-size-xs);
  color: var(--text-muted);
}
.fork-card-stats {
  display: flex;
  gap: var(--space-3);
}
.fork-stat {
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  font-variant-numeric: tabular-nums;
  color: var(--text-secondary);
}
.fork-card-domain {
  font-family: var(--font-family-mono);
  font-size: var(--font-size-3xs);
  color: var(--primary-text);
  text-transform: uppercase;
  letter-spacing: 0.05em;
}
.fork-card-action {
  margin-top: var(--space-2);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-1);
  min-height: var(--control-height-sm);
  padding: 0 var(--space-2);
  border: 1px solid var(--primary-border);
  border-radius: var(--radius-md);
  background: var(--primary);
  color: var(--primary-foreground);
  font: inherit;
  font-size: var(--font-size-xs);
  cursor: pointer;
}
.fork-card-action:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}
.fork-card-action:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}
</style>
