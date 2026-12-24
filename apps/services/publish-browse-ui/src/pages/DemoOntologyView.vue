<!--
  @hlv:artifact code-publish-browse-ui implements spec-landing-f11
  @ctx: Demo ontology view — renders a demo's class structure as a graph/tree.
  No auth required.
-->
<template>
  <div class="demo-view" role="main" aria-label="Demo ontology">
    <div class="demo-view__topbar">
      <button class="demo-view__back" type="button" @click="$emit('back')">
        ← All demos
      </button>
      <span class="demo-view__title">{{ demo?.name }}</span>
    </div>

    <div v-if="demo" class="demo-view__body">
      <p class="demo-view__desc">{{ demo.description }}</p>
      <div class="demo-graph" aria-label="Class graph">
        <div class="demo-graph__root">
          <span class="demo-node demo-node--root">owl:Thing</span>
        </div>
        <div class="demo-graph__children">
          <div
            v-for="cls in demo.classTree"
            :key="cls.id"
            class="demo-graph__child"
          >
            <span class="demo-node">{{ cls.label }}</span>
          </div>
        </div>
      </div>
    </div>
    <div v-else class="demo-view__missing" data-testid="demo-unavailable">
      <p class="demo-view__unavailable">
        Демо-проект временно недоступен. Пожалуйста, попробуйте позже.
      </p>
      <div class="demo-view__fallback-actions">
        <button class="demo-view__signup" type="button" data-testid="demo-signup" @click="onSignup">
          Создать аккаунт
        </button>
        <button class="demo-view__back" type="button" @click="$emit('back')">
          ← All demos
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { DemoOntology } from "../data/demos";
import { redirectToKeycloak } from "../utils/keycloak";

defineProps<{
	demo: DemoOntology | null;
}>();

defineEmits<{
	back: [];
}>();

function onSignup(): void {
	redirectToKeycloak("register");
}
</script>

<style scoped>
.demo-view {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  background: var(--background);
  color: var(--foreground);
  font-family: var(--font-family-sans);
}

.demo-view__topbar {
  display: flex;
  align-items: center;
  gap: var(--space-4);
  min-height: var(--header-height);
  padding: 0 var(--space-6);
  border-bottom: 1px solid var(--border);
  background: var(--card);
}

.demo-view__back {
  min-height: 36px;
  padding: 0 var(--space-3);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--text-secondary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  cursor: pointer;
  transition: color var(--transition-fast), border-color var(--transition-fast);
}

.demo-view__back:hover {
  color: var(--foreground);
  border-color: var(--primary-border);
}

.demo-view__back:focus-visible,
.demo-view__signup:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.demo-view__title {
  font-size: var(--font-size-lg);
  font-weight: var(--font-weight-semibold);
}

.demo-view__body {
  max-width: 760px;
  margin: 0 auto;
  padding: var(--space-8) var(--space-6);
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: var(--space-6);
}

.demo-view__desc {
  font-size: var(--font-size-base);
  color: var(--text-secondary);
  margin: 0;
}

.demo-graph {
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  padding: var(--space-8) var(--space-6);
  background: var(--card);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-6);
}

.demo-graph__root { text-align: center; }

.demo-graph__children {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-3);
  justify-content: center;
}

.demo-node {
  display: inline-block;
  padding: var(--space-2) var(--space-4);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  background: var(--surface-sunken);
  font-size: var(--font-size-sm);
}

.demo-node--root {
  border-color: var(--primary-border);
  color: var(--primary-text);
}

.demo-view__missing {
  padding: var(--space-12) var(--space-6);
  color: var(--text-secondary);
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  align-items: center;
  text-align: center;
}

.demo-view__unavailable {
  margin: 0;
  font-size: var(--font-size-base);
}

.demo-view__fallback-actions {
  display: flex;
  gap: var(--space-3);
  align-items: center;
  flex-wrap: wrap;
}

.demo-view__signup {
  min-height: var(--touch-target);
  padding: 0 var(--space-4);
  border: 1px solid var(--primary-border);
  border-radius: var(--radius-md);
  background: var(--primary);
  color: var(--primary-foreground);
  font-family: var(--font-family-sans);
  font-weight: var(--font-weight-semibold);
  cursor: pointer;
}

.demo-view__signup:hover { background: var(--primary-hover); }
</style>
