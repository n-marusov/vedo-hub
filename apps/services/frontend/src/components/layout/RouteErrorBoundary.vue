<!-- @ctx: Route-level render error boundary — contains page errors without blanking the shell -->
<template>
  <div
    v-if="renderError || chunkError"
    class="route-error-boundary"
    data-testid="layout-route-error-boundary"
    data-state="error"
    :data-error-kind="chunkError ? 'chunk' : 'render'"
  >
    <ErrorState
      :title="t('route.error_title')"
      :message="chunkError ? t('route.chunk_error') : t('route.error_message')"
      :retry-label="t('common.retry')"
      @retry="retry"
    />
  </div>
  <slot v-else :key="renderKey" />
</template>

<script setup lang="ts">
import ErrorState from '@/components/ui-kit/ErrorState.vue'
import { useI18n } from '@/composables/useI18n'
import { clearRouteLoadError, useRouteProgress } from '@/router/progress'
import { logUiEvent } from '@/utils/structured-logger'
import { computed, onErrorCaptured, ref, watch } from 'vue'
import { useRoute } from 'vue-router'

const { t } = useI18n()
const route = useRoute()
const { error: routeLoadError } = useRouteProgress()

const renderError = ref(false)
const renderKey = ref(0)

const chunkError = computed(() => routeLoadError.value !== null)

function errorCodeOf(err: unknown): string {
  if (err instanceof Error) return err.name || 'Error'
  return 'UnknownError'
}

onErrorCaptured((err) => {
  renderError.value = true
  logUiEvent(
    'ui.route.error',
    { routeName: String(route.name ?? 'unknown'), errorCode: errorCodeOf(err) },
    'error'
  )
  return false
})

watch(
  () => route.fullPath,
  () => {
    renderError.value = false
    clearRouteLoadError()
  }
)

function retry(): void {
  if (chunkError.value) {
    window.location.reload()
    return
  }
  renderError.value = false
  renderKey.value += 1
}
</script>

<style scoped>
.route-error-boundary {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 240px;
  padding: var(--space-6);
}
</style>
