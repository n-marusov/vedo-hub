<!-- @ctx: Release list — tag/version/date/author, immutable public link, changelog, diff link -->
<template>
  <Panel class="release-list" flush data-testid="release-list" :aria-label="t('releases.list_label')">
    <div v-if="uniqueReleases.length === 0" class="ui-list-state" data-testid="releases-empty">
      <EmptyState :title="t('releases.empty')" :description="t('releases.empty_hint')">
        <template v-if="$slots.actions" #actions>
          <slot name="actions" />
        </template>
      </EmptyState>
    </div>
    <ul v-else class="ui-list release-list__items">
      <li
        v-for="(release, index) in uniqueReleases"
        :key="release.id"
        class="ui-list-row release-item"
        :data-testid="`release-item-${release.id}`"
      >
        <span class="ui-list-row-icon" aria-hidden="true">
          <Tag :size="16" />
        </span>
        <div class="ui-list-row-main release-item__main">
          <div class="ui-list-row-top">
            <h2 class="ui-list-row-name release-item__title">{{ release.tagName || release.name }}</h2>
            <span class="release-item__meta">
              <template v-if="release.authorName">
                <span>{{ release.authorName }}</span>
                <span> · </span>
              </template>
              <span>{{ formatDate(release.createdAt) }}</span>
            </span>
          </div>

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
            class="ui-link release-item__diff"
            :to="`/project/${projectId}/versioning/compare?from=${encodeURIComponent(previousRelease(releases, index)?.commitId ?? '')}&to=${encodeURIComponent(release.commitId ?? '')}`"
            data-testid="release-diff-link"
          >
            {{ t('releases.diff_link') }}
          </router-link>
        </div>

        <div class="ui-list-row-actions release-item__actions">
          <a
            v-if="release.publicUrl"
            class="ui-link release-item__link"
            :href="release.publicUrl"
            target="_blank"
            rel="noopener noreferrer"
            data-testid="release-public-link"
          >
            {{ t('releases.public_link') }}
          </a>
          <span v-else class="release-item__muted">{{ t('releases.no_public_url') }}</span>
        </div>
      </li>
    </ul>
  </Panel>
</template>

<script setup lang="ts">
import type { ReleaseInfo } from '@/api/releases'
import EmptyState from '@/components/ui-kit/EmptyState.vue'
import Panel from '@/components/ui-kit/Panel.vue'
import { useI18n } from '@/composables/useI18n'
import { formatDateTimeValue } from '@/utils/presentation'
import { Tag } from '@lucide/vue'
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
.release-list__items {
  display: flex;
  flex-direction: column;
}

.release-item {
  align-items: flex-start;
}

.release-item__main {
  gap: var(--space-2);
}

.release-item__title {
  margin: 0;
  white-space: normal;
}

.release-item__meta {
  color: var(--text-muted);
  font-size: var(--font-size-xs);
  white-space: nowrap;
}

.release-item__link,
.release-item__diff {
  display: inline-flex;
  align-items: center;
  min-height: var(--target-min-size);
  white-space: nowrap;
}

.release-item__muted {
  color: var(--text-muted);
  font-size: var(--font-size-xs);
  white-space: nowrap;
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

.release-item__actions {
  flex-direction: column;
  align-items: flex-end;
  gap: var(--space-2);
}

@media (max-width: 768px) {
  .release-item {
    flex-wrap: wrap;
  }

  .release-item__actions {
    flex-direction: row;
    margin-left: auto;
  }
}
</style>
