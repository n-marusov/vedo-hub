<!-- @ctx: Project issues page — issue list and creation with templates (US-social.issues.create-issue) -->
<template>
  <PageShell class="issues-page" width="narrow" :aria-label="t('social.issues_page_label')">
    <PageHeader
      :icon="CircleDot"
      :title="t('social.issues_title')"
      :hint="t('social.issues_page_hint')"
      :breadcrumbs="[
        { label: t('nav.workspace'), to: '/dashboard/home' },
        { label: t('nav.projects'), to: '/dashboard/projects' },
        { label: projectLabel, to: `/project/${projectId}/overview` },
        { label: t('social.issues_title') }
      ]"
    >
      <template #actions>
        <button
          v-if="!showForm"
          type="button"
          class="issues-page__create"
          data-testid="issues-new-button"
          :disabled="loading"
          @click="showForm = true"
        >
          {{ t("social.issue_create") }}
        </button>
      </template>
    </PageHeader>

    <section v-if="showForm" class="issues-page__form-card" data-testid="issue-form-card">
      <h2 class="issues-page__form-title">{{ t('social.issue_create') }}</h2>
      <IssueForm
        :templates="templates"
        :submitting="submitting"
        :error="submitError"
        @submit="onCreateIssue"
        @cancel="showForm = false"
      />
    </section>

    <IssueList
      :issues="issues"
      :loading="loading"
      :error="error"
      @create="showForm = true"
      @select="onSelectIssue"
      @retry="fetchIssues"
    />

    <section v-if="selectedIssue" class="issues-page__detail" data-testid="issue-detail">
      <h2 class="issues-page__detail-title">{{ selectedIssue.title }}</h2>
      <p class="issues-page__detail-body">{{ selectedIssue.body }}</p>
    </section>
  </PageShell>
</template>

<script setup lang="ts">
import { type IssueTemplate, createIssue, listIssueTemplates, listIssues } from '@/api/social'
import PageHeader from '@/components/layout/PageHeader.vue'
import PageShell from '@/components/layout/PageShell.vue'
import IssueForm from '@/components/organisms/IssueForm.vue'
import IssueList, { type IssueSummary } from '@/components/organisms/IssueList.vue'
import { useI18n } from '@/composables/useI18n'
import { useProjectContext } from '@/composables/useProjectContext'
import { logUiEvent } from '@/utils/structured-logger'
import { describeApiError, errorCodeOf } from '@/utils/user-facing-error'
import { CircleDot } from '@lucide/vue'
import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'

const route = useRoute()
const { t } = useI18n()
const projectId = computed(() => String(route.params.id ?? ''))
const { label: projectLabel } = useProjectContext(projectId)

const issues = ref<IssueSummary[]>([])
const templates = ref<IssueTemplate[]>([])
const loading = ref(false)
const submitting = ref(false)
const error = ref<string | null>(null)
const submitError = ref<string | null>(null)
const showForm = ref(false)
const selectedIssue = ref<IssueSummary | null>(null)

async function fetchIssues(): Promise<void> {
  if (!projectId.value) return
  loading.value = true
  error.value = null
  try {
    const [loadedIssues, loadedTemplates] = await Promise.all([
      listIssues(projectId.value),
      listIssueTemplates(projectId.value).catch(() => [])
    ])
    issues.value = loadedIssues
    templates.value = loadedTemplates
  } catch (err) {
    error.value = describeApiError(err, t, 'issues')
    logUiEvent('issues.load.failed', { errorCode: errorCodeOf(err) }, 'debug')
  } finally {
    loading.value = false
  }
}

async function onCreateIssue(payload: {
  title: string
  body: string
  templateId: string
}): Promise<void> {
  submitting.value = true
  submitError.value = null
  try {
    const created = await createIssue(projectId.value, {
      title: payload.title,
      body: payload.body,
      template_id: payload.templateId
    })
    issues.value = [created, ...issues.value]
    showForm.value = false
  } catch (err) {
    submitError.value = err instanceof Error ? err.message : String(err)
  } finally {
    submitting.value = false
  }
}

function onSelectIssue(issue: IssueSummary): void {
  selectedIssue.value = issue
}

onMounted(fetchIssues)
</script>

<style scoped>
.issues-page__form-card {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding: var(--space-4);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-lg);
  background: var(--card);
}

.issues-page__form-title {
  margin: 0;
  font-family: var(--font-family-heading);
  font-size: var(--font-size-lg);
  font-weight: var(--font-weight-semibold);
  color: var(--text-primary);
}
.issues-page__create {
  min-height: var(--control-height-md);
  padding: 0 var(--space-4);
  border: 1px solid var(--primary-border);
  border-radius: var(--radius-md);
  background: var(--primary);
  color: var(--primary-foreground);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-base);
  font-weight: var(--font-weight-medium);
  cursor: pointer;
  transition: background-color var(--transition-fast);
}

.issues-page__create:hover {
  background: var(--primary-hover);
}

.issues-page__create:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.issues-page__detail {
  padding: var(--space-4);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-lg);
  background: var(--card);
  box-shadow: var(--shadow-sm);
}

.issues-page__detail-title {
  margin: 0 0 var(--space-2);
  font-size: var(--font-size-base);
  font-weight: var(--font-weight-semibold);
}

.issues-page__detail-body {
  margin: 0;
  font-size: var(--font-size-sm);
  line-height: var(--line-height-normal);
  color: var(--text-secondary);
  white-space: pre-wrap;
}

</style>
