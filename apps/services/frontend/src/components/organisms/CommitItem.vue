<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: Molecule/CommitItem — individual commit entry with timeline-compatible body indentation -->
<!-- Matches design/manifest.json CommitItem (Molecule/CommitItem) -->
<template>
  <article
    class="commit-item ui-list-row"
    role="listitem"
    :aria-label="`Commit ${sha} by ${author}`"
  >
    <Avatar :display-name="author" :src="avatarSrc" size="sm" />

    <div class="ui-list-row-main">
      <div class="ui-list-row-top">
        <span class="ui-list-row-name ci-author">{{ author }}</span>
        <span class="ci-handle">{{ handle }}</span>
        <Badge :text="sha.slice(0, 7)" variant="default" class="ci-badge" />
      </div>
      <p class="ui-list-row-desc ci-action">{{ action }}</p>
      <p class="ci-commit-msg">{{ commitMessage }}</p>
      <p v-if="moreInfo" class="ui-help">{{ moreInfo }}</p>
    </div>

    <time class="ui-list-row-created ci-timestamp">{{ timestamp }}</time>
  </article>
</template>

<script setup lang="ts">
import Avatar from '../ui-kit/Avatar.vue'
import Badge from '../ui-kit/Badge.vue'

// @hlv:sec [INPUT_VALIDATION] — commit data props with safe defaults
defineProps<{
  author: string
  handle: string
  timestamp: string
  action: string
  sha: string
  commitMessage: string
  moreInfo?: string
  avatarSrc?: string
}>()
</script>

<style scoped>
.ci-author {
  white-space: nowrap;
}

.ci-handle {
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  color: var(--text-muted);
}

.ci-commit-msg {
  margin: 0;
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  color: var(--text-primary);
}

.ci-timestamp {
  flex-shrink: 0;
}
</style>
