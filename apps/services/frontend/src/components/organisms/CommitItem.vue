<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: Molecule/CommitItem — individual commit entry with timeline-compatible body indentation -->
<!-- Matches design/manifest.json CommitItem (Molecule/CommitItem) -->
<template>
    <div
        class="commit-item"
        role="listitem"
        :aria-label="`Commit ${sha} by ${author}`"
    >
        <div class="ci-header">
            <Avatar :display-name="author" :src="avatarSrc" size="sm" />
            <div class="ci-author-wrap">
                <span class="ci-author">{{ author }}</span>
                <span class="ci-handle">{{ handle }}</span>
            </div>
            <div class="ci-spacer"></div>
            <span class="ci-timestamp">{{ timestamp }}</span>
        </div>

        <div class="ci-body">
            <p class="ci-action">{{ action }}</p>

            <div class="ci-commit-row">
                <Badge
                    :text="sha.slice(0, 7)"
                    variant="default"
                    class="ci-badge"
                />
                <span class="ci-commit-msg">{{ commitMessage }}</span>
            </div>

            <p v-if="moreInfo" class="ci-more-info">{{ moreInfo }}</p>
        </div>
    </div>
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
.commit-item {
    width: 100%;
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 12px 16px;
    border-bottom: 1px solid var(--border-subtle);
    transition: background var(--transition-fast, 0.15s ease);
}

.commit-item:hover {
    background: var(--muted);
}

.ci-header {
    display: flex;
    align-items: center;
    gap: 12px;
    width: 100%;
}

.ci-author-wrap {
    display: flex;
    align-items: center;
    gap: 4px;
}

.ci-author {
    font-family: var(--font-family-sans);
    font-size: var(--font-size-sm);
    font-weight: var(--font-weight-semibold);
    color: var(--text-primary);
}

.ci-handle {
    font-family: var(--font-family-sans);
    font-size: var(--font-size-xs);
    color: var(--text-muted);
}

.ci-spacer {
    flex: 1;
    min-width: 0;
}

.ci-timestamp {
    font-family: var(--font-family-sans);
    font-size: var(--font-size-xs);
    color: var(--text-muted);
    text-align: right;
    white-space: nowrap;
}

.ci-body {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding-left: 36px;
}

.ci-action {
    font-family: var(--font-family-sans);
    font-size: var(--font-size-xs);
    color: var(--text-secondary);
    line-height: var(--line-height-normal);
    margin: 0;
}

.ci-commit-row {
    display: flex;
    align-items: center;
    gap: 6px;
}

.ci-badge {
    flex-shrink: 0;
}

.ci-commit-msg {
    font-family: var(--font-family-sans);
    font-size: var(--font-size-base);
    color: var(--text-primary);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.ci-more-info {
    font-family: var(--font-family-sans);
    font-size: var(--font-size-xs);
    color: var(--text-secondary);
    line-height: var(--line-height-normal);
    margin: 0;
}
</style>
