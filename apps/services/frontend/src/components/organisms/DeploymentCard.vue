<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: Molecule/DeploymentCard — individual deployment entry with readable name, author, single status and metadata -->
<!-- Matches design/manifest.json DeploymentCard (Molecule/DeploymentCard) -->
<template>
  <div
    :class="['deployment-card', 'ui-list-row', { stopped }]"
    role="listitem"
    :aria-label="t('deployments.card_label', { url })"
  >
    <span class="ui-list-row-icon" aria-hidden="true">
      <Cloud :size="16" />
    </span>

    <div class="ui-list-row-main">
      <div class="ui-list-row-top">
        <span class="ui-list-row-name dc-name" data-testid="deployments-row-name">{{ name }}</span>
        <Badge
          :text="status"
          :variant="stopped ? 'default' : 'success'"
          data-testid="deployments-row-status"
        />
        <span class="dc-url">{{ url }}</span>
      </div>

      <p v-if="failureReason" class="dc-failure" role="alert">{{ failureReason }}</p>

      <p class="ui-list-row-desc dc-meta-row">
        <span v-if="version" class="dc-meta">{{ version }}</span>
        <span v-if="version && commit" class="dc-meta-dot">·</span>
        <span v-if="commit" class="dc-meta">{{ commit }}</span>
        <span v-if="(version || commit) && author" class="dc-meta-dot">·</span>
        <span v-if="author" class="dc-meta" data-testid="deployments-row-author">{{ author }}</span>
        <span v-if="created" class="dc-meta-dot">·</span>
        <span v-if="created" class="dc-meta">{{ created }}</span>
        <template v-if="previousAvailable">
          <span class="dc-meta-dot">·</span>
          <span class="dc-meta">{{ previousVersion ? t('deployments.previous_version', { version: previousVersion }) : t('deployments.previous_available') }}</span>
        </template>
      </p>
    </div>

    <div class="ui-list-row-actions">
      <IconButton
        class="dc-delete-btn"
        size="sm"
        :label="t('deployments.delete_label', { url })"
        @click="$emit('delete')"
      >
        <Trash2 :size="15" aria-hidden="true" />
      </IconButton>
    </div>
  </div>
</template>

<script setup lang="ts">
import Badge from '@/components/ui-kit/Badge.vue'
import IconButton from '@/components/ui-kit/IconButton.vue'
import { useI18n } from '@/composables/useI18n'
import { Cloud, Trash2 } from '@lucide/vue'

const { t } = useI18n()

withDefaults(
  defineProps<{
    name: string
    author: string
    status: string
    url: string
    version?: string
    commit?: string
    created: string
    stopped?: boolean
    failureReason?: string | null
    previousVersion?: string | null
    previousAvailable?: boolean
  }>(),
  {
    version: '',
    commit: '',
    stopped: false,
    failureReason: null,
    previousVersion: null,
    previousAvailable: false
  }
)

defineEmits<{
  delete: []
}>()
</script>

<style scoped>
.dc-url {
  font-family: var(--font-family-mono);
  font-size: var(--font-size-xs);
  color: var(--primary-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.dc-failure {
  margin: 0;
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  color: var(--destructive-text);
}

.dc-meta-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-1);
}

.dc-meta {
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  color: var(--text-secondary);
}

.dc-meta-dot {
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  color: var(--text-muted);
}

.dc-delete-btn {
  color: var(--text-muted);
}

.dc-delete-btn:hover:not(:disabled) {
  color: var(--destructive-text);
}

@media (max-width: 720px) {
  .deployment-card {
    align-items: flex-start;
    flex-wrap: wrap;
  }

  .deployment-card .ui-list-row-main {
    flex-basis: calc(100% - 48px);
  }

  .deployment-card .ui-list-row-actions {
    margin-left: auto;
  }
}
</style>
