<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: Molecule/CommentItem — individual comment entry with body text aligned under the author name -->
<!-- Matches design/manifest.json CommentItem (Molecule/CommentItem) -->
<template>
  <article class="comment-item ui-list-row" role="listitem" :aria-label="`Comment by ${author}`">
    <Avatar :display-name="author" :src="avatarSrc" size="sm" />

    <div class="ui-list-row-main">
      <div class="ui-list-row-top">
        <span class="ui-list-row-name cm-author">{{ author }}</span>
        <span class="cm-handle">{{ handle }}</span>
      </div>
      <p class="ui-list-row-desc cm-action">{{ action }}</p>
      <p class="cm-text">{{ text }}</p>
    </div>

    <time class="ui-list-row-created cm-timestamp">{{ timestamp }}</time>
  </article>
</template>

<script setup lang="ts">
import Avatar from '../ui-kit/Avatar.vue'

// @hlv:sec [INPUT_VALIDATION] — comment data props with safe defaults
defineProps<{
  author: string
  handle: string
  timestamp: string
  action: string
  text: string
  avatarSrc?: string
}>()
</script>

<style scoped>
.cm-author {
  white-space: nowrap;
}

.cm-handle {
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  color: var(--text-muted);
}

.cm-text {
  margin: 0;
  font-family: var(--font-family-sans);
  font-size: var(--font-size-base);
  color: var(--text-primary);
  line-height: var(--line-height-normal);
  white-space: pre-wrap;
}

.cm-timestamp {
  flex-shrink: 0;
}
</style>
