<!-- @ctx: HelpPage — unified help landing with guides, shortcuts and consistent Lattice surfaces -->
<template>
  <PageShell class="help-page" width="narrow">
    <PageHeader
      title-id="help-title"
      :icon="CircleHelp"
      :title="t('help.title')"
      :subtitle="t('help.subtitle')"
      :breadcrumbs="[
        { label: t('nav.workspace'), to: '/dashboard/home' },
        { label: t('help.title') }
      ]"
    />

    <div class="help-grid">
      <article class="help-card">
        <header class="help-card__header">
          <span class="help-card__icon" aria-hidden="true">
            <BookOpen :size="18" />
          </span>
          <h2 class="help-card-title">{{ t('help.guides_title') }}</h2>
        </header>
        <ul class="help-list">
          <li>
            <a
              class="help-link"
              :href="userGuideUrl"
              target="_blank"
              rel="noopener noreferrer"
            >
              <span>{{ t('help.user_guide') }}</span>
              <ExternalLink :size="14" aria-hidden="true" />
            </a>
          </li>
          <li>
            <a
              class="help-link"
              :href="developerGuideUrl"
              target="_blank"
              rel="noopener noreferrer"
            >
              <span>{{ t('help.developer_guide') }}</span>
              <ExternalLink :size="14" aria-hidden="true" />
            </a>
          </li>
        </ul>
      </article>

      <article class="help-card">
        <header class="help-card__header">
          <span class="help-card__icon" aria-hidden="true">
            <Keyboard :size="18" />
          </span>
          <h2 class="help-card-title">{{ t('help.shortcuts_title') }}</h2>
        </header>
        <dl class="help-shortcuts">
          <div class="help-shortcut">
            <dt><kbd>/</kbd> <kbd>Ctrl</kbd>+<kbd>K</kbd></dt>
            <dd>{{ t('help.shortcut_palette') }}</dd>
          </div>
          <div class="help-shortcut">
            <dt><kbd>Ctrl</kbd>+<kbd>B</kbd></dt>
            <dd>{{ t('help.shortcut_sidebar') }}</dd>
          </div>
          <div class="help-shortcut">
            <dt><kbd>Esc</kbd></dt>
            <dd>{{ t('help.shortcut_close') }}</dd>
          </div>
        </dl>
      </article>
    </div>
  </PageShell>
</template>

<script setup lang="ts">
import PageHeader from '@/components/layout/PageHeader.vue'
import PageShell from '@/components/layout/PageShell.vue'
import { useI18n } from '@/composables/useI18n'
import { BookOpen, CircleHelp, ExternalLink, Keyboard } from '@lucide/vue'
import { computed } from 'vue'

const { t } = useI18n()

// Antora documentation is proxied through API Gateway at /api/v1/documentation/
// (same-origin via the frontend nginx /api/v1/ proxy). VEDO_DOCS_URL can point
// the help links at an external docs host without rebuilding the SPA.
const docsBaseUrl = computed(() => {
  const configured = window.__VEDO_CONFIG__?.DOCS_URL?.trim()
  return (configured || '/api/v1/documentation').replace(/\/+$/, '')
})
const userGuideUrl = computed(() => `${docsBaseUrl.value}/user-guide/`)
const developerGuideUrl = computed(() => `${docsBaseUrl.value}/developer-guide/`)
</script>

<style scoped>
.help-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
  gap: var(--space-4);
  align-items: start;
}

.help-card {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  padding: var(--space-6);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-lg);
  background: var(--card);
  box-shadow: var(--shadow-sm);
}

.help-card__header {
  display: flex;
  align-items: center;
  gap: var(--space-3);
}

.help-card__icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border-radius: var(--radius-md);
  background: var(--primary-muted);
  color: var(--primary-text);
  flex-shrink: 0;
}

.help-card-title {
  margin: 0;
  font-family: var(--font-family-heading);
  font-size: var(--font-size-base);
  font-weight: var(--font-weight-semibold);
  color: var(--text-primary);
}

.help-list {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.help-link {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  min-height: var(--control-height-md);
  padding: 0 var(--space-3);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background: var(--surface-sunken);
  color: var(--text-primary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  text-decoration: none;
  transition:
    background-color var(--transition-fast),
    border-color var(--transition-fast),
    color var(--transition-fast);
}

.help-link:hover {
  border-color: var(--primary-border);
  background: var(--surface-hover);
  color: var(--primary-text);
  text-decoration: none;
}

.help-link:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.help-link svg {
  flex-shrink: 0;
  color: var(--text-muted);
}

.help-link:hover svg {
  color: var(--primary-text);
}

.help-shortcuts {
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.help-shortcut {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  min-height: var(--control-height-md);
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  background: var(--surface-sunken);
}

.help-shortcut dt {
  margin: 0;
  display: inline-flex;
  align-items: center;
  gap: 2px;
  flex-shrink: 0;
}

.help-shortcut dd {
  margin: 0;
  color: var(--text-secondary);
  text-align: right;
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  line-height: var(--line-height-normal);
}

kbd {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 24px;
  min-height: 24px;
  padding: 0 6px;
  border: 1px solid var(--border-default);
  border-radius: var(--radius-sm);
  background: var(--card);
  color: var(--text-primary);
  font-family: var(--font-family-mono);
  font-size: var(--font-size-3xs);
  font-weight: var(--font-weight-medium);
  line-height: 1;
}

@media (max-width: 640px) {
  .help-card {
    padding: var(--space-4);
  }

  .help-shortcut {
    flex-direction: column;
    align-items: flex-start;
    gap: var(--space-1);
  }

  .help-shortcut dd {
    text-align: left;
  }
}
</style>
