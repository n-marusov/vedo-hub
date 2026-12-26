<!-- @ctx: Search route — opens the global command palette with the query, inline fallback when the palette is unavailable -->
<template>
  <PageShell class="search-page" width="narrow" data-testid="search-page">
    <PageHeader
      :icon="SearchIcon"
      :title="t('palette.title')"
      :subtitle="t('palette.search_page_hint')"
      :breadcrumbs="[
        { label: t('nav.workspace'), to: '/dashboard/home' },
        { label: t('palette.title') }
      ]"
    />

    <section v-if="showInline" class="search-inline" data-testid="search-inline">
      <form class="search-inline__form" role="search" @submit.prevent="submitInline">
        <input
          v-model="inlineQuery"
          class="search-inline__input"
          type="search"
          data-testid="search-inline-input"
          :aria-label="t('common.search')"
          :placeholder="t('palette.placeholder')"
          @input="runInlineSearch"
        />
        <PrimaryButton type="submit">{{ t('common.search') }}</PrimaryButton>
      </form>

      <div
        v-if="inlineLoading"
        class="search-inline__state"
        role="status"
        aria-busy="true"
        data-testid="search-inline-loading"
      >
        <span>{{ t('palette.loading') }}</span>
        <Skeleton :lines="2" :height="12" :width="60" />
      </div>
      <div v-else-if="inlineError" class="search-inline__state" data-testid="search-inline-error">
        <ErrorState
          :title="t('common.load_error')"
          :message="inlineError"
          :retry-label="t('common.retry')"
          retry-testid="search-inline-retry"
          @retry="runInlineSearch"
        />
      </div>
      <div
        v-else-if="inlineSeenQuery && inlineResults.length === 0"
        class="search-inline__state"
        data-testid="search-inline-empty"
      >
        <EmptyState :title="t('palette.empty')">
          <template #actions>
            <button type="button" class="search-inline__retry" @click="clearInlineSearch">
              {{ t('common.clear') }}
            </button>
          </template>
        </EmptyState>
      </div>
      <ul v-else-if="inlineResults.length > 0" class="search-inline__list" data-testid="search-inline-results">
        <li v-for="item in inlineResults" :key="`${item.type}:${item.id}`" class="search-inline__item">
          <span class="search-inline__label">{{ item.label }}</span>
          <span class="search-inline__subtitle">{{ item.subtitle }}</span>
        </li>
      </ul>
    </section>
  </PageShell>
</template>

<script setup lang="ts">
import { mapApiError } from '@/api/errors'
import { type SearchResultItem, searchGlobal } from '@/api/search'
import PageHeader from '@/components/layout/PageHeader.vue'
import PageShell from '@/components/layout/PageShell.vue'
import EmptyState from '@/components/ui-kit/EmptyState.vue'
import ErrorState from '@/components/ui-kit/ErrorState.vue'
import PrimaryButton from '@/components/ui-kit/PrimaryButton.vue'
import Skeleton from '@/components/ui-kit/Skeleton.vue'
import { useCommandPalette } from '@/composables/useCommandPalette'
import { useI18n } from '@/composables/useI18n'
import { logUiEvent } from '@/utils/structured-logger'
import { describeApiError } from '@/utils/user-facing-error'
import { Search as SearchIcon } from '@lucide/vue'
import { nextTick, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const palette = useCommandPalette()

const showInline = ref(false)
const paletteAvailable = ref(false)
const inlineQuery = ref('')
const inlineResults = ref<SearchResultItem[]>([])
const inlineLoading = ref(false)
const inlineError = ref<string | null>(null)
const inlineSeenQuery = ref(false)

function routeQueryText(): string {
  return typeof route.query.q === 'string' ? route.query.q : ''
}

function paletteDomMounted(): boolean {
  return (
    typeof document !== 'undefined' &&
    document.querySelector('[data-testid="command-palette"]') !== null
  )
}

async function runInlineSearch(): Promise<void> {
  const text = inlineQuery.value.trim()
  if (!text) {
    inlineResults.value = []
    inlineError.value = null
    inlineSeenQuery.value = false
    return
  }
  inlineLoading.value = true
  inlineError.value = null
  try {
    const response = await searchGlobal(text)
    inlineResults.value = response.items
    inlineSeenQuery.value = true
    logUiEvent('search.submit', { scope: 'all', queryLength: text.length }, 'debug')
  } catch (err: unknown) {
    const mapped = mapApiError(err)
    inlineError.value =
      mapped.code === 'unavailable' ? t('palette.unavailable') : describeApiError(err, t, 'search')
    inlineResults.value = []
    inlineSeenQuery.value = true
    logUiEvent('search.submit.failed', { scope: 'all', errorCode: mapped.code }, 'debug')
  } finally {
    inlineLoading.value = false
  }
}

function clearInlineSearch(): void {
  inlineQuery.value = ''
  inlineResults.value = []
  inlineError.value = null
  inlineSeenQuery.value = false
}

function submitInline(): void {
  const text = inlineQuery.value.trim()
  void router.replace({ path: '/search', query: text ? { q: text } : {} })
  void runInlineSearch()
}

async function applyInitialQuery(initial: string): Promise<void> {
  palette.openPalette(initial)
  await nextTick()
  paletteAvailable.value = paletteDomMounted()
  if (!paletteAvailable.value) {
    showInline.value = true
    inlineQuery.value = initial
    if (initial) void runInlineSearch()
  } else {
    showInline.value = false
  }
}

onMounted(() => {
  void applyInitialQuery(routeQueryText())
})

watch(
  () => route.query.q,
  (value) => {
    const initial = typeof value === 'string' ? value : ''
    if (paletteAvailable.value) {
      if (!palette.isOpen.value) {
        palette.openPalette(initial)
      } else if (palette.query.value !== initial) {
        palette.setQuery(initial)
      }
      return
    }
    showInline.value = true
    inlineQuery.value = initial
    if (initial) void runInlineSearch()
    else {
      inlineResults.value = []
      inlineError.value = null
    }
  }
)
</script>

<style scoped>
.search-inline {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding: var(--space-4);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-lg);
  background: var(--card);
}

.search-inline__form {
  display: flex;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.search-inline__input {
  flex: 1;
  min-width: 0;
  min-height: var(--control-height-md);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background: var(--surface-sunken);
  color: var(--text-primary);
  padding: 0 var(--space-3);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-base);
}

.search-inline__state {
  margin: 0;
  color: var(--text-secondary);
  font-size: var(--font-size-sm);
}

.search-inline__retry {
  margin-left: var(--space-2);
  min-height: var(--target-min-size);
  padding: 0 var(--space-3);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background: var(--card);
  color: var(--text-primary);
  cursor: pointer;
}

.search-inline__list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.search-inline__item {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  background: var(--surface-secondary);
}

.search-inline__label {
  color: var(--text-primary);
  font-weight: var(--font-weight-medium);
}

.search-inline__subtitle {
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}
</style>
