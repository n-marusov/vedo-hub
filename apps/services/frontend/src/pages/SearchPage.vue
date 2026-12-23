<!-- @ctx: Search route — opens the global command palette with the query -->
<template>
  <div class="search-page" data-testid="search-page">
    <h1 class="search-page__title">{{ t('palette.title') }}</h1>
    <p class="search-page__hint">{{ t('palette.search_page_hint') }}</p>
  </div>
</template>

<script setup lang="ts">
import { useCommandPalette } from "@/composables/useCommandPalette";
import { useI18n } from "@/composables/useI18n";
import { onMounted } from "vue";
import { useRoute } from "vue-router";

const { t } = useI18n();
const route = useRoute();
const { openPalette } = useCommandPalette();

onMounted(() => {
	const initial = typeof route.query.q === "string" ? route.query.q : "";
	openPalette(initial);
});
</script>

<style scoped>
.search-page {
  padding: var(--spacing-6);
}

.search-page__title {
  margin: 0 0 var(--spacing-2);
  font-size: var(--font-size-xl);
  font-weight: var(--font-weight-semibold);
}

.search-page__hint {
  margin: 0;
  color: var(--text-muted);
  font-size: var(--font-size-sm);
}
</style>
