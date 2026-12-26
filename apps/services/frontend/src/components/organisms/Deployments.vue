<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: Organism/Deployments — list of deployment cards with show stopped checkbox and delete -->
<!-- @m4 — Wired: accepts deployments as prop from DeploymentsPage -->
<template>
    <div class="deployments" role="region" :aria-label="t('deployments.region_label')">
        <div v-if="filteredDeployments.length === 0" class="dp-empty">
            <p>{{ t('deployments.empty') }}</p>
        </div>

        <div v-else class="dp-list">
            <DeploymentCard
                v-for="dep in filteredDeployments"
                :key="dep.id"
                :name="readableName(dep)"
                :author="readableAuthor(dep.deployedBy)"
                :status="dep.status === 'active' ? t('deployments.status_active') : t('deployments.status_stopped')"
                :url="dep.url"
                :version="formatVersion(dep.version)"
                :commit="dep.commitId ? dep.commitId.slice(0, 7) : ''"
                :created="formatDate(dep.deployedAt)"
                :stopped="dep.status === 'stopped'"
                :failure-reason="dep.failureReason"
                :previous-version="dep.previousVersion"
                :previous-available="dep.previousAvailable"
                @delete="$emit('delete', dep.id)"
            />
        </div>
    </div>
</template>

<script setup lang="ts">
import { useI18n } from '@/composables/useI18n'
import { computed } from 'vue'
import DeploymentCard from './DeploymentCard.vue'

// @m4 — Deployment entry from LIST_DEPLOYMENTS_QUERY
interface DeploymentEntry {
  id: string
  status: string
  url: string
  version: string
  commitId?: string
  ontologyId: string
  ontologyName: string
  deployedAt: string
  deployedBy: string
  stopped?: boolean
  failureReason?: string | null
  previousVersion?: string | null
  previousAvailable?: boolean
}

const { t } = useI18n()

function formatVersion(version: string | null | undefined): string {
  if (!version) return ''
  return version.startsWith('v') ? version : `v${version}`
}

const props = withDefaults(
  defineProps<{
    deployments: DeploymentEntry[]
    includeStopped?: boolean
  }>(),
  { includeStopped: false }
)

defineEmits<{
  delete: [deploymentId: string]
}>()

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function readableName(dep: DeploymentEntry): string {
  const candidate = (dep.ontologyName || '').trim()
  if (!candidate || candidate === dep.ontologyId || UUID_PATTERN.test(candidate)) {
    return t('deployments.unknown_ontology')
  }
  return candidate
}

function readableAuthor(author: string | null | undefined): string {
  const candidate = (author || '').trim()
  if (!candidate || UUID_PATTERN.test(candidate) || /^(?:user|usr)[-_]/i.test(candidate)) {
    return t('deployments.unknown_author')
  }
  return candidate
}

const filteredDeployments = computed(() => {
  if (props.includeStopped) return props.deployments
  return props.deployments.filter((d) => d.status !== 'stopped')
})

function formatDate(dateStr: string): string {
  if (!dateStr) return t('deployments.unknown')
  const date = new Date(dateStr)
  const now = new Date()
  const diffMs = now.getTime() - date.getTime()
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24))
  if (diffDays === 0) return t('deployments.today')
  if (diffDays === 1) return t('deployments.yesterday')
  if (diffDays < 30) return t('deployments.days_ago', { n: String(diffDays) })
  if (diffDays < 365) return t('deployments.months_ago', { n: String(Math.floor(diffDays / 30)) })
  return t('deployments.years_ago', { n: String(Math.floor(diffDays / 365)) })
}
</script>

<style scoped>
.deployments {
    width: 100%;
    display: flex;
    flex-direction: column;
    gap: 0;
}

.dp-list {
    display: flex;
    flex-direction: column;
    gap: 0;
}

/* @m4 Empty state */
.dp-empty {
    padding: var(--space-8);
    text-align: center;
    font-family: var(--font-family-sans);
    font-size: var(--font-size-base);
    color: var(--text-secondary);
}
</style>
