<!-- @ctx: Release list — tag/version/date/author, immutable public link, changelog, diff link -->
<template>
  <section class="release-list" data-testid="release-list" :aria-label="t('releases.list_label')">
    <div v-if="uniqueReleases.length === 0" class="release-list__state" data-testid="releases-empty">
      <EmptyState :title="t('releases.empty')" :description="t('releases.empty_hint')">
        <template v-if="$slots.actions" #actions>
          <slot name="actions" />
        </template>
      </EmptyState>
    </div>
    <ul v-else class="release-list__items">
      <li
        v-for="(release, index) in uniqueReleases"
        :key="release.id"
        class="release-item"
        :data-testid="`release-item-${release.id}`"
      >
        <header class="release-item__header">
          <div>
            <h2 class="release-item__title">{{ release.tagName || release.name }}</h2>
            <p class="release-item__meta">
              <template v-if="release.authorName">
                <span>{{ release.authorName }}</span>
                <span> · </span>
              </template>
              <span>{{ formatDate(release.createdAt) }}</span>
            </p>
          </div>
          <a
            v-if="release.publicUrl"
            class="release-item__link"
            :href="release.publicUrl"
            target="_blank"
            rel="noopener noreferrer"
            data-testid="release-public-link"
          >
            {{ t('releases.public_link') }}
          </a>
          <span v-else class="release-item__muted">{{ t('releases.no_public_url') }}</span>
        </header>

        <p v-if="displayDescription(release.description)" class="release-item__description">
          {{ displayDescription(release.description) }}
        </p>

        <ul v-if="release.changelog.length" class="release-item__changelog">
          <li v-for="(entry, changelogIndex) in release.changelog" :key="changelogIndex">
            {{ entry }}
          </li>
        </ul>

        <router-link
          v-if="previousRelease(releases, index)"
          class="release-item__diff"
          :to="`/project/${projectId}/versioning/compare?from=${encodeURIComponent(previousRelease(releases, index)?.commitId ?? '')}&to=${encodeURIComponent(release.commitId ?? '')}`"
          data-testid="release-diff-link"
        >
          {{ t('releases.diff_link') }}
        </router-link>
      </li>
    </ul>
  </section>
</template>

<script setup lang="ts">
import type { ReleaseInfo } from '@/api/releases'
import EmptyState from '@/components/ui-kit/EmptyState.vue'
import { useI18n } from '@/composables/useI18n'
import { formatDateTimeValue } from '@/utils/presentation'
import { computed } from 'vue'

const props = withDefaults(
  defineProps<{
    releases?: ReleaseInfo[]
    projectId?: string
  }>(),
  { releases: () => [], projectId: '' }
)

const { t, locale } = useI18n()

const uniqueReleases = computed<ReleaseInfo[]>(() => {
  const seen = new Set<string>()
  const result: ReleaseInfo[] = []
  for (const release of props.releases ?? []) {
    const key = release.id || `${release.tagName}:${release.commitId ?? ''}:${release.createdAt}`
    if (seen.has(key)) continue
    seen.add(key)
    result.push(release)
  }
  return result
})

function previousRelease(releases: ReleaseInfo[], index: number): ReleaseInfo | null {
  return releases[index + 1] ?? null
}

function displayDescription(description: string | null | undefined): string {
  const value = (description ?? '').trim()
  if (!value) return ''
  // Legacy seeded releases carry an unexplained "Initial seeded ontology" marker.
  if (/^initial seeded ontology$/i.test(value)) return ''
  return value
}

function formatDate(value: string): string {
  if (!value) return '—'
  return formatDateTimeValue(value, locale.value)
}
</script>

<style scoped>
.release-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.release-list__state {
  margin: 0;
  padding: var(--space-4);
  text-align: center;
  color: var(--text-muted);
  font-size: var(--font-size-sm);
}

.release-list__items {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.release-item {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: var(--space-4);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-lg);
  background: var(--card);
}

.release-item__header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
}

.release-item__title {
  margin: 0;
  font-size: var(--font-size-lg);
  font-weight: var(--font-weight-semibold);
  font-family: var(--font-family-heading);
  letter-spacing: -0.01em;
}

.release-item__meta {
  margin: var(--space-1) 0 0;
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

.release-item__link,
.release-item__diff {
  display: inline-flex;
  align-items: center;
  min-height: var(--target-min-size);
  color: var(--primary-text);
  font-size: var(--font-size-xs);
  text-decoration: underline;
}

.release-item__muted {
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

.release-item__description {
  margin: 0;
  color: var(--text-secondary);
  font-size: var(--font-size-sm);
}

.release-item__changelog {
  margin: 0;
  padding-left: var(--space-4);
  color: var(--text-secondary);
  font-size: var(--font-size-sm);
}
</style>
