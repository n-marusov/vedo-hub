<!-- @ctx: Agent sandbox list — sandboxes, branch namespace, create/open actions -->
<template>
  <Panel
    class="agent-sandbox-panel"
    flush
    data-testid="agent-sandbox-panel"
    :aria-label="t('agent.sandbox_label')"
    :title="t('agent.sandbox_panel_title')"
  >
    <template #actions>
      <PrimaryButton
        size="sm"
        data-testid="agent-sandbox-create"
        :loading="creating"
        :disabled="disabled || creating"
        @click="$emit('create')"
      >
        {{ creating ? t("agent.sandbox_creating") : t("agent.sandbox_create") }}
      </PrimaryButton>
    </template>

    <div v-if="loading" class="ui-list-state agent-sandbox-panel__state" role="status" aria-busy="true">
      <span>{{ t("agent.sandbox_loading") }}</span>
      <Skeleton :lines="3" :height="12" :width="65" />
    </div>
    <div v-else-if="error" class="ui-list-state agent-sandbox-panel__state agent-sandbox-panel__state--error" data-testid="agent-sandbox-error">
      <ErrorState
        :title="t('common.load_error')"
        :message="error"
        :retry-label="t('common.retry')"
        retry-testid="agent-sandbox-retry"
        @retry="$emit('retry')"
      />
    </div>
    <div v-else-if="sandboxes.length === 0" class="ui-list-state agent-sandbox-panel__state" data-testid="agent-sandbox-empty">
      <EmptyState :title="t('agent.sandbox_empty')">
        <template #actions>
          <PrimaryButton size="sm" data-testid="agent-sandbox-empty-create" @click="$emit('create')">
            {{ t('agent.sandbox_create') }}
          </PrimaryButton>
        </template>
      </EmptyState>
    </div>
    <ul v-else class="ui-list agent-sandbox-panel__items">
      <li
        v-for="sandbox in sandboxes"
        :key="sandbox.id"
        class="ui-list-row agent-sandbox-panel__item"
        :data-testid="`agent-sandbox-${sandbox.id}`"
      >
        <button type="button" class="agent-sandbox-panel__open" @click="$emit('open', sandbox.id)">
          <span class="ui-list-row-icon" aria-hidden="true"><Bot :size="16" /></span>
          <span class="ui-list-row-main">
            <span class="ui-list-row-name agent-sandbox-panel__name">{{ sandbox.name }}</span>
            <span class="ui-list-row-desc agent-sandbox-panel__meta">
              {{ sandbox.branch }} · {{ sandboxStatusLabel(sandbox.status, t) }} · {{ formatDateValue(sandbox.updatedAt, locale) }}
            </span>
          </span>
        </button>
      </li>
    </ul>
  </Panel>
</template>

<script setup lang="ts">
import EmptyState from '@/components/ui-kit/EmptyState.vue'
import ErrorState from '@/components/ui-kit/ErrorState.vue'
import Panel from '@/components/ui-kit/Panel.vue'
import PrimaryButton from '@/components/ui-kit/PrimaryButton.vue'
import Skeleton from '@/components/ui-kit/Skeleton.vue'
import { useI18n } from '@/composables/useI18n'
import { formatDateValue, sandboxStatusLabel } from '@/utils/presentation'
import { Bot } from '@lucide/vue'

export interface SandboxSummary {
  id: string
  name: string
  branch: string
  status: string
  updatedAt?: string
}

withDefaults(
  defineProps<{
    sandboxes?: SandboxSummary[]
    loading?: boolean
    error?: string | null
    disabled?: boolean
    creating?: boolean
  }>(),
  {
    sandboxes: () => [],
    loading: false,
    error: null,
    disabled: false,
    creating: false
  }
)

defineEmits<{
  open: [id: string]
  create: []
  retry: []
}>()

const { t, locale } = useI18n()
</script>

<style scoped>
.agent-sandbox-panel__state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-2);
  color: var(--text-muted);
  font-size: var(--font-size-sm);
}

.agent-sandbox-panel__state--error {
  color: var(--status-error);
}

.agent-sandbox-panel__items {
  display: flex;
  flex-direction: column;
}

.agent-sandbox-panel__open {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  text-align: left;
  cursor: pointer;
}

.agent-sandbox-panel__open:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
  border-radius: var(--radius-sm);
}
</style>
