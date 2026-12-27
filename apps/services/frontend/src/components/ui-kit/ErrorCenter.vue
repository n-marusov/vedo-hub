<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: Global ErrorCenter — renders useErrorPresentation entries once in AppShell -->
<template>
  <Teleport to="body">
    <section
      v-if="hasErrors"
    class="error-center"
    role="region"
    :aria-label="t('error_center.label')"
    data-testid="ui-kit-error-center"
  >
    <div class="error-center__header">
      <span class="error-center__title">{{ t('error_center.title') }}</span>
      <button
        type="button"
        class="error-center__clear"
        data-testid="ui-kit-error-center-clear"
        @click="clearErrors"
      >
        {{ t('error_center.clear') }}
      </button>
    </div>
    <ul class="error-center__list">
      <li
        v-for="entry in activeErrors"
        :key="entry.id"
        :class="['error-center__item', `error-center__item--${entry.severity}`]"
        :role="entry.severity === 'error' ? 'alert' : 'status'"
        data-testid="ui-kit-error-center-item"
      >
        <span class="error-center__code">{{ entry.code }}</span>
        <span class="error-center__message">{{ entry.message }}</span>
        <button
          type="button"
          class="error-center__dismiss"
          data-testid="ui-kit-error-center-dismiss"
          :aria-label="t('error_center.dismiss')"
          @click="dismiss(entry.id)"
        >
          ×
        </button>
      </li>
      </ul>
    </section>
  </Teleport>
</template>

<script setup lang="ts">
import { useErrorPresentation } from '@/composables/useErrorPresentation'
import { useI18n } from '@/composables/useI18n'
import { logUiEvent } from '@/utils/structured-logger'

const { t } = useI18n()
const { activeErrors, hasErrors, dismissError, clearAll } = useErrorPresentation()

function dismiss(id: string): void {
  logUiEvent('ui.error_center.dismiss', { errorId: id }, 'debug')
  dismissError(id)
}

function clearErrors(): void {
  logUiEvent('ui.error_center.clear', { count: activeErrors.value.length }, 'debug')
  clearAll()
}
</script>

<style scoped>
.error-center {
  position: fixed;
  right: var(--space-4);
  bottom: var(--space-4);
  z-index: var(--z-toast);
  width: min(420px, calc(100vw - var(--space-8)));
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: var(--space-3);
  border: 1px solid var(--border-error);
  border-radius: var(--radius-lg);
  background: var(--card);
  box-shadow: var(--shadow-md);
}

.error-center__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}

.error-center__title {
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-semibold);
  color: var(--text-primary);
}

.error-center__clear,
.error-center__dismiss {
  border: none;
  background: transparent;
  color: var(--text-secondary);
  cursor: pointer;
  font: inherit;
}

.error-center__clear {
  font-size: var(--font-size-xs);
  text-decoration: underline;
}

.error-center__list {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  max-height: 40vh;
  overflow-y: auto;
}

.error-center__item {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
  padding: var(--space-2);
  border-radius: var(--radius-md);
  background: var(--status-error-bg);
}

.error-center__item--warning,
.error-center__item--info {
  background: var(--surface-secondary);
}

.error-center__code {
  font-family: var(--font-family-mono);
  font-size: var(--font-size-3xs);
  color: var(--destructive-text);
  flex-shrink: 0;
}

.error-center__message {
  flex: 1;
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  color: var(--text-primary);
}

.error-center__dismiss {
  min-width: var(--target-min-size);
  min-height: var(--target-min-size);
  font-size: var(--font-size-base);
  line-height: 1;
}
</style>
