<!-- @hlv:artifact code-frontend implements spec-gui-org-001 -->
<!-- @ctx: Projects empty/error state -->
<template>
  <div v-if="tone === 'error'" class="pp-empty pp-error" role="alert">
    <span>{{ t('projects.load_error') }}</span>
    <button class="retry-btn" type="button" @click="$emit('retry')">{{ t('common.retry') }}</button>
  </div>
  <div v-else class="pp-empty">
    <EmptyState
      :title="title || t('projects.no_projects')"
      :description="description || t('projects.empty_hint')"
    />
  </div>
</template>

<script setup lang="ts">
import EmptyState from '@/components/ui-kit/EmptyState.vue'
import { useI18n } from '@/composables/useI18n'

const { t } = useI18n()

withDefaults(
  defineProps<{
    tone?: 'empty' | 'error'
    title?: string
    description?: string
  }>(),
  {
    tone: 'empty'
  }
)

defineEmits<{ retry: [] }>()
</script>

<style scoped>
.pp-empty {
  padding: var(--space-6);
  border: 1px dashed var(--border);
  border-radius: var(--radius-md);
  background: var(--card);
  text-align: center;
}
.pp-error {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-3);
  color: var(--destructive-text);
  font-size: var(--font-size-sm);
}
.retry-btn {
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
}
.retry-btn:hover {
  background: var(--primary-hover);
}
.retry-btn:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}
</style>
