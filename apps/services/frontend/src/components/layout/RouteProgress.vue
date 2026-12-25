<!-- @ctx: Shell-level route loading indicator (top progress bar + screen-reader status) -->
<template>
  <div
    class="route-progress"
    :class="{ 'route-progress--busy': busy }"
    data-testid="layout-route-progress"
    role="status"
    aria-live="polite"
    :aria-busy="busy"
  >
    <div class="route-progress__bar" aria-hidden="true"></div>
    <span class="route-progress__sr">{{ busy ? t('route.loading') : '' }}</span>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from '@/composables/useI18n'
import { useRouteProgress } from '@/router/progress'

const { t } = useI18n()
const { busy } = useRouteProgress()
</script>

<style scoped>
.route-progress {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  height: 3px;
  z-index: var(--z-topbar);
  pointer-events: none;
}

.route-progress__bar {
  height: 100%;
  width: 0;
  background: var(--primary);
  opacity: 0;
  transition: opacity var(--transition-fast);
}

.route-progress--busy .route-progress__bar {
  width: 100%;
  opacity: 1;
  animation: route-progress-pulse 1.2s ease-in-out infinite;
}

.route-progress__sr {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  padding: 0;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
  border: 0;
}

@keyframes route-progress-pulse {
  0%,
  100% {
    opacity: 0.45;
  }
  50% {
    opacity: 1;
  }
}

@media (prefers-reduced-motion: reduce) {
  .route-progress--busy .route-progress__bar {
    animation: none;
    opacity: 1;
  }
}
</style>
