<!-- @ctx: Search route — opens the global command palette with the query -->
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
  </PageShell>
</template>

<script setup lang="ts">
import PageHeader from '@/components/layout/PageHeader.vue'
import PageShell from '@/components/layout/PageShell.vue'
import { useCommandPalette } from '@/composables/useCommandPalette'
import { useI18n } from '@/composables/useI18n'
import { Search as SearchIcon } from '@lucide/vue'
import { onMounted } from 'vue'
import { useRoute } from 'vue-router'

const { t } = useI18n()
const route = useRoute()
const { openPalette } = useCommandPalette()

onMounted(() => {
  const initial = typeof route.query.q === 'string' ? route.query.q : ''
  openPalette(initial)
})
</script>

<style scoped>
</style>
