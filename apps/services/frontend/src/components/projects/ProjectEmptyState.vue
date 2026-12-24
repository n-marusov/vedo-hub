<!-- @hlv:artifact code-frontend implements spec-gui-org-001 -->
<!-- @ctx: Projects empty/error state -->
<template>
  <div v-if="tone === 'error'" class="pp-empty pp-error page-state-card">
    <ErrorState
      :title="title || t('projects.load_error')"
      :message="description"
      :retry-label="t('common.retry')"
      @retry="$emit('retry')"
    />
  </div>
  <div v-else class="pp-empty page-state-card">
    <EmptyState
      :title="title || t('projects.no_projects')"
      :description="description || t('projects.empty_hint')"
    />
  </div>
</template>

<script setup lang="ts">
import EmptyState from '@/components/ui-kit/EmptyState.vue'
import ErrorState from '@/components/ui-kit/ErrorState.vue'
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
</style>
