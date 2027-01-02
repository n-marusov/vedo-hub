<!-- @ctx: Search route — opens the global command palette with the query, inline fallback when the palette is unavailable -->
<template>
  <PageShell class="search-page" data-testid="search-page">
    <PageHeader
      :icon="SearchIcon"
      :title="t('palette.title')"
      :subtitle="t('palette.search_page_hint')"
      :breadcrumbs="[
        { label: t('nav.workspace'), to: '/dashboard/home' },
        { label: t('palette.title') }
      ]"
    />

    <ListPagePanel
      v-if="showInline"
      class="search-inline"
      testid="search-inline"
      :aria-label="t('palette.title')"
    >
      <template #toolbar>
        <form class="search-inline__form ui-form-inline" role="search" @submit.prevent="submitInline">
          <input
            v-model="inlineQuery"
            class="search-inline__input ui-input"
            type="search"
            data-testid="search-inline-input"
            :aria-label="t('common.search')"
            :data-tooltip="t('ui_tooltips.search_input')"
            :placeholder="t('palette.placeholder')"
            @input="runInlineSearch"
          />
          <PrimaryButton type="submit" :data-tooltip="t('ui_tooltips.search_submit')">{{ t('common.search') }}</PrimaryButton>
        </form>
      </template>

      <div
        v-if="inlineLoading"
        class="ui-list-state search-inline__state"
        role="status"
        aria-busy="true"
        data-testid="search-inline-loading"
      >
        <span>{{ t('palette.loading') }}</span>
        <Skeleton :lines="2" :height="12" :width="60" />
      </div>
      <div v-else-if="inlineError" class="ui-list-state search-inline__state" data-testid="search-inline-error">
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
        class="ui-list-state search-inline__state"
        data-testid="search-inline-empty"
      >
        <EmptyState :title="t('palette.empty')">
          <template #actions>
            <GhostButton size="sm" :data-tooltip="t('ui_tooltips.search_clear')" @click="clearInlineSearch">
              {{ t('common.clear') }}
            </GhostButton>
          </template>
        </EmptyState>
      </div>
      <ul v-else-if="inlineResults.length > 0" class="ui-list search-inline__list" data-testid="search-inline-results">
        <li v-for="item in inlineResults" :key="`${item.type}:${item.id}`">
          <RouterLink
            v-if="item.route"
            :to="item.route"
            class="ui-list-row search-inline__item"
            :data-testid="`search-inline-result-${item.type}-${item.id}`"
            :data-tooltip="t('ui_tooltips.search_result', { label: item.label })"
          >
            <span class="ui-list-row-icon" aria-hidden="true"><SearchIcon :size="16" /></span>
            <span class="ui-list-row-main">
              <span class="ui-list-row-name search-inline__label">{{ item.label }}</span>
              <span class="ui-list-row-desc search-inline__subtitle">{{ item.subtitle }}</span>
            </span>
          </RouterLink>
          <span v-else class="ui-list-row search-inline__item">
            <span class="ui-list-row-icon" aria-hidden="true"><SearchIcon :size="16" /></span>
            <span class="ui-list-row-main">
              <span class="ui-list-row-name search-inline__label">{{ item.label }}</span>
              <span class="ui-list-row-desc search-inline__subtitle">{{ item.subtitle }}</span>
            </span>
          </span>
        </li>
      </ul>
    </ListPagePanel>
  </PageShell>
</template>

<script setup lang="ts">
import { mapApiError } from '@/api/errors'
import { type SearchResultItem, searchGlobal } from '@/api/search'
import ListPagePanel from '@/components/layout/ListPagePanel.vue'
import PageHeader from '@/components/layout/PageHeader.vue'
import PageShell from '@/components/layout/PageShell.vue'
import EmptyState from '@/components/ui-kit/EmptyState.vue'
import ErrorState from '@/components/ui-kit/ErrorState.vue'
import GhostButton from '@/components/ui-kit/GhostButton.vue'
import PrimaryButton from '@/components/ui-kit/PrimaryButton.vue'
import Skeleton from '@/components/ui-kit/Skeleton.vue'
import { useI18n } from '@/composables/useI18n'
import { logUiEvent } from '@/utils/structured-logger'
import { describeApiError } from '@/utils/user-facing-error'
import { Search as SearchIcon } from '@lucide/vue'
import { onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const showInline = ref(false)
const inlineQuery = ref('')
const inlineResults = ref<SearchResultItem[]>([])
const inlineLoading = ref(false)
const inlineError = ref<string | null>(null)
const inlineSeenQuery = ref(false)
let searchSequence = 0

function routeQueryText(): string {
  return typeof route.query.q === 'string' ? route.query.q : ''
}

async function runInlineSearch(): Promise<void> {
  const text = inlineQuery.value.trim()
  const sequence = ++searchSequence
  if (!text) {
    inlineResults.value = []
    inlineError.value = null
    inlineSeenQuery.value = false
    inlineLoading.value = false
    return
  }
  inlineLoading.value = true
  inlineError.value = null
  try {
    const response = await searchGlobal(text)
    if (sequence !== searchSequence) return
    inlineResults.value = response.items
    inlineSeenQuery.value = true
    logUiEvent('search.submit', { scope: 'all', queryLength: text.length }, 'debug')
  } catch (err: unknown) {
    if (sequence !== searchSequence) return
    const mapped = mapApiError(err)
    inlineError.value =
      mapped.code === 'unavailable' ? t('palette.unavailable') : describeApiError(err, t, 'search')
    inlineResults.value = []
    inlineSeenQuery.value = true
    logUiEvent('search.submit.failed', { scope: 'all', errorCode: mapped.code }, 'debug')
  } finally {
    if (sequence === searchSequence) inlineLoading.value = false
  }
}

function clearInlineSearch(): void {
  searchSequence += 1
  inlineQuery.value = ''
  inlineResults.value = []
  inlineError.value = null
  inlineSeenQuery.value = false
  inlineLoading.value = false
}

function submitInline(): void {
  const text = inlineQuery.value.trim()
  if (routeQueryText() === text) {
    void runInlineSearch()
    return
  }
  // Route watcher runs the search once after the URL update.
  void router.replace({ path: '/search', query: text ? { q: text } : {} })
}

function applyInitialQuery(initial: string): void {
  showInline.value = true
  inlineQuery.value = initial
  if (initial) void runInlineSearch()
}

onMounted(() => {
  applyInitialQuery(routeQueryText())
})

watch(
  () => route.query.q,
  (value) => {
    const initial = typeof value === 'string' ? value : ''
    showInline.value = true
    inlineQuery.value = initial
    if (initial) void runInlineSearch()
    else {
      searchSequence += 1
      inlineResults.value = []
      inlineError.value = null
      inlineLoading.value = false
    }
  }
)
</script>

<style scoped>
.search-inline__form {
  flex: 1;
  padding: 0;
  border: 0;
  background: transparent;
  align-items: center;
}

.search-inline__input {
  flex: 1;
  min-width: 0;
}

.search-inline__state {
  margin: 0;
  color: var(--text-secondary);
  font-size: var(--font-size-sm);
}

.search-inline__list {
  display: flex;
  flex-direction: column;
}
</style>
