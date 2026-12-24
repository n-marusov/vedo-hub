<!-- @ctx: HelpPage — localized in-app entry point to Antora guides and shell shortcuts -->
<template>
  <section class="help-page" aria-labelledby="help-title">
    <header class="help-header">
      <CircleHelp :size="24" aria-hidden="true" />
      <div>
        <h1 id="help-title" class="help-title">{{ t('help.title') }}</h1>
        <p class="help-subtitle">{{ t('help.subtitle') }}</p>
      </div>
    </header>

    <div class="help-grid">
      <article class="help-card">
        <h2 class="help-card-title">{{ t('help.guides_title') }}</h2>
        <ul class="help-list">
          <li>
            <a class="help-link" :href="userGuideUrl" target="_blank" rel="noopener noreferrer">
              {{ t('help.user_guide') }}
            </a>
          </li>
          <li>
            <a class="help-link" :href="developerGuideUrl" target="_blank" rel="noopener noreferrer">
              {{ t('help.developer_guide') }}
            </a>
          </li>
        </ul>
      </article>

      <article class="help-card">
        <h2 class="help-card-title">{{ t('help.shortcuts_title') }}</h2>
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
  </section>
</template>

<script setup lang="ts">
import { useI18n } from '@/composables/useI18n'
import { CircleHelp } from '@lucide/vue'
import { computed } from 'vue'

const { t } = useI18n()

// Antora documentation services from deploy/docker-compose.docs.yaml.
const userGuideUrl = computed(() => 'http://localhost:5000')
const developerGuideUrl = computed(() => 'http://localhost:5001')
</script>

<style scoped>
.help-page {
  max-width: 900px;
  margin: 0 auto;
  padding: var(--space-6);
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  color: var(--foreground);
}
.help-header {
  display: flex;
  align-items: flex-start;
  gap: var(--space-3);
}
.help-title {
  margin: 0;
  font-size: var(--font-size-xl);
  font-weight: var(--font-weight-semibold);
}
.help-subtitle {
  margin: var(--space-1) 0 0;
  color: var(--muted-foreground);
  font-size: var(--font-size-sm);
}
.help-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  gap: var(--space-4);
}
.help-card {
  background: var(--card);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-lg);
  padding: var(--space-4);
}
.help-card-title {
  margin: 0 0 var(--space-3);
  font-size: var(--font-size-base);
  font-weight: var(--font-weight-semibold);
}
.help-list {
  margin: 0;
  padding-left: var(--space-4);
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}
.help-link {
  color: var(--primary-text);
  text-decoration: underline;
}
.help-link:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}
.help-shortcuts {
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}
.help-shortcut {
  display: flex;
  justify-content: space-between;
  gap: var(--space-3);
  align-items: baseline;
}
.help-shortcut dt,
.help-shortcut dd {
  margin: 0;
  font-size: var(--font-size-sm);
}
.help-shortcut dd {
  color: var(--text-secondary);
  text-align: right;
  font-family: var(--font-family-sans);
}
kbd {
  font-family: var(--font-family-mono);
  font-size: var(--font-size-xs);
  background: var(--muted);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  padding: 1px 5px;
}
</style>
