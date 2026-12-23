<!-- @ctx: Onboarding checklist — real flow links, completion state, skip without blocking -->
<template>
  <section class="onboarding" data-testid="overview-checklist" :aria-label="t('overview.checklist_title')">
    <header class="onboarding__header">
      <div>
        <h2 class="onboarding__title">{{ t('overview.checklist_title') }}</h2>
        <p class="onboarding__progress">
          {{ t('overview.checklist_progress', { done: String(doneCount), total: String(items.length) }) }}
        </p>
      </div>
      <button class="onboarding__skip" type="button" data-testid="overview-checklist-skip" @click="$emit('dismiss')">
        {{ t('overview.skip') }}
      </button>
    </header>

    <ol class="onboarding__items">
      <li v-for="item in items" :key="item.id">
        <router-link
          class="onboarding__item"
          :class="{ 'onboarding__item--done': item.completed }"
          :to="item.to"
          :data-testid="`overview-checklist-item-${item.id}`"
        >
          <component
            :is="item.completed ? CircleCheck : Circle"
            :size="16"
            aria-hidden="true"
          />
          <span class="onboarding__label">{{ item.label }}</span>
          <span class="onboarding__state">
            {{ item.completed ? t('overview.completed') : t('overview.pending') }}
          </span>
        </router-link>
      </li>
    </ol>
  </section>
</template>

<script setup lang="ts">
import { useI18n } from "@/composables/useI18n";
import { Circle, CircleCheck } from "@lucide/vue";
import { computed } from "vue";

export interface OnboardingItem {
	id: string;
	label: string;
	to: string;
	completed: boolean;
}

const props = defineProps<{
	items: OnboardingItem[];
}>();

defineEmits<{
	dismiss: [];
}>();

const { t } = useI18n();
const doneCount = computed(
	() => props.items.filter((item) => item.completed).length,
);
</script>

<style scoped>
.onboarding {
  display: flex;
  flex-direction: column;
  gap: var(--spacing-3);
  padding: var(--spacing-4);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-lg);
  background: var(--card);
}

.onboarding__header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--spacing-3);
}

.onboarding__title {
  margin: 0;
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-semibold);
}

.onboarding__progress {
  margin: var(--spacing-1) 0 0;
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

.onboarding__skip {
  min-height: 30px;
  padding: 0 var(--spacing-3);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--text-secondary);
  font-family: var(--font-family-mono);
  font-size: var(--font-size-xs);
  cursor: pointer;
}

.onboarding__skip:focus-visible,
.onboarding__item:focus-visible {
  outline: 2px solid var(--ring);
  outline-offset: 2px;
}

.onboarding__items {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: var(--spacing-1);
}

.onboarding__item {
  display: flex;
  align-items: center;
  gap: var(--spacing-2);
  padding: var(--spacing-2);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  color: var(--foreground);
  text-decoration: none;
  font-size: var(--font-size-sm);
}

 .onboarding__item--done {
   border-color: var(--status-success);
   background: var(--status-success-bg);
 }

.onboarding__item--done .onboarding__state {
   color: var(--success-foreground);
 }

.onboarding__label {
  flex: 1;
}

.onboarding__state {
  color: var(--text-muted);
  font-family: var(--font-family-mono);
  font-size: var(--font-size-xs);
}
</style>
