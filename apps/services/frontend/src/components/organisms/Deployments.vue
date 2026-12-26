<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: Organism/Deployments — list of deployment cards with show stopped checkbox and delete -->
<!-- @m4 — Wired: accepts deployments as prop from DeploymentsPage -->
<template>
    <div class="deployments" role="region" :aria-label="t('deployments.region_label')">
        <label class="dp-show-stopped">
            <input type="checkbox" v-model="showStopped" class="dp-checkbox" />
            <span class="dp-show-stopped-text">{{ t('deployments.show_stopped') }}</span>
        </label>

        <div v-if="filteredDeployments.length === 0" class="dp-empty">
            <p>{{ t('deployments.empty') }}</p>
        </div>

        <div v-else class="dp-list">
            <DeploymentCard
                v-for="dep in filteredDeployments"
                :key="dep.id"
                :status="dep.status === 'active' ? t('deployments.status_active') : t('deployments.status_stopped')"
                :url="dep.url"
                :classes="t('deployments.ontology', { name: dep.ontologyName })"
                :individuals="formatVersion(dep.version)"
                :created="t('deployments.deployed', { date: formatDate(dep.deployedAt) })"
                :updated="t('deployments.by', { name: dep.deployedBy || t('deployments.unknown') })"
                :expiry="dep.status === 'stopped' ? t('deployments.expired') : t('deployments.status_active')"
                :stopped="dep.status === 'stopped'"
                @delete="$emit('delete', dep.id)"
            />
        </div>
    </div>
</template>

<script setup lang="ts">
import { useI18n } from '@/composables/useI18n'
import { computed, ref } from 'vue'
import DeploymentCard from './DeploymentCard.vue'

// @m4 — Deployment entry from LIST_DEPLOYMENTS_QUERY
interface DeploymentEntry {
  id: string
  status: string
  url: string
  version: string
  ontologyId: string
  ontologyName: string
  deployedAt: string
  deployedBy: string
  stopped?: boolean
}

const { t } = useI18n()

function formatVersion(version: string | null | undefined): string {
  if (!version) return '—'
  return version.startsWith('v') ? version : `v${version}`
}

const props = defineProps<{
  deployments: DeploymentEntry[]
}>()

defineEmits<{
  delete: [deploymentId: string]
}>()

const showStopped = ref(true)

const filteredDeployments = computed(() => {
  if (showStopped.value) return props.deployments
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

.dp-show-stopped {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: var(--target-min-size);
    padding: 8px 0;
    cursor: pointer;
}

.dp-checkbox {
    width: var(--target-min-size);
    height: var(--target-min-size);
    accent-color: var(--primary);
}

.dp-show-stopped-text {
    font-family: var(--font-family-sans);
    font-size: var(--font-size-sm);
    color: var(--text-secondary);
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
