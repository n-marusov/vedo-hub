<!-- @ctx: Onboarding checklist — real flow links, completion state, skip without blocking -->
<template>
  <Panel
    class="onboarding"
    flush
    data-testid="overview-checklist"
    :aria-label="t('overview.checklist_title')"
  >
    <template #header>
      <div class="onboarding__heading">
        <h2 class="onboarding__title">{{ t('overview.checklist_title') }}</h2>
        <p class="onboarding__progress">
          {{ t('overview.checklist_progress', { done: String(doneCount), total: String(items.length) }) }}
        </p>
      </div>
    </template>
    <template #actions>
      <GhostButton size="sm" data-testid="overview-checklist-skip" @click="$emit('dismiss')">
        {{ t('overview.skip') }}
      </GhostButton>
    </template>

    <ol class="ui-list onboarding__items">
      <li v-for="item in items" :key="item.id">
        <router-link
          class="ui-list-row onboarding__item"
          :class="{ 'onboarding__item--done': item.completed }"
          :to="item.to"
          :data-testid="`overview-checklist-item-${item.id}`"
        >
          <span class="ui-list-row-icon onboarding__icon" aria-hidden="true">
            <component :is="item.completed ? CircleCheck : Circle" :size="16" />
          </span>
          <span class="ui-list-row-main">
            <span class="ui-list-row-name onboarding__label">{{ item.label }}</span>
          </span>
          <Badge
            class="onboarding__state"
            :text="item.completed ? t('overview.completed') : t('overview.pending')"
            :variant="item.completed ? 'success' : 'default'"
          />
        </router-link>
      </li>
    </ol>
  </Panel>
</template>

<script setup lang="ts">
import Badge from '@/components/ui-kit/Badge.vue'
import GhostButton from '@/components/ui-kit/GhostButton.vue'
import Panel from '@/components/ui-kit/Panel.vue'
import { useI18n } from '@/composables/useI18n'
import { Circle, CircleCheck } from '@lucide/vue'
import { computed } from 'vue'

export interface OnboardingItem {
  id: string
  label: string
  to: string
  completed: boolean
}

const props = defineProps<{
  items: OnboardingItem[]
}>()

defineEmits<{
  dismiss: []
}>()

const { t } = useI18n()
const doneCount = computed(() => props.items.filter((item) => item.completed).length)
</script>

<style scoped>
.onboarding__heading {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}

.onboarding__title {
  margin: 0;
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-semibold);
  color: var(--text-primary);
}

.onboarding__progress {
  margin: 0;
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

.onboarding__items {
  display: flex;
  flex-direction: column;
}

.onboarding__item {
  text-decoration: none;
  color: var(--text-primary);
}

.onboarding__item:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: -2px;
}

.onboarding__icon {
  background: var(--surface-sunken);
  color: var(--text-muted);
}

.onboarding__item--done .onboarding__icon {
  background: var(--status-success-bg);
  color: var(--status-success);
}

.onboarding__label {
  white-space: normal;
}
</style>
