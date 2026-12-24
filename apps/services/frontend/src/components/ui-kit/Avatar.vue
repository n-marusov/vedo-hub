<!-- @hlv:artifact code-frontend implements spec-gui-dash-001 -->
<!-- @ctx: UI-Kit Avatar component — image or initials fallback with decorative option -->
<template>
  <div
    :class="['avatar', `avatar--${size}`]"
    :style="avatarStyle"
    :role="decorative ? undefined : 'img'"
    :aria-label="decorative ? undefined : t('common.avatar_for', { name: displayName })"
    :aria-hidden="decorative ? 'true' : undefined"
  >
    <img
      v-if="src && !hasError"
      :src="src"
      :alt="decorative ? '' : t('common.avatar_for', { name: displayName })"
      @error="hasError = true"
    />
    <span v-else class="avatar__initials" :aria-hidden="!!src">
      {{ initials }}
    </span>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from '@/composables/useI18n'
import { computed, ref } from 'vue'

const { t } = useI18n()

const props = withDefaults(
  defineProps<{
    src?: string
    displayName: string
    size?: 'sm' | 'md' | 'lg'
    decorative?: boolean
  }>(),
  { size: 'md', decorative: false }
)

const hasError = ref(false)

const initials = computed(() => {
  return props.displayName
    .split(' ')
    .map((n) => n[0])
    .slice(0, 2)
    .join('')
    .toUpperCase()
})

const avatarStyle = computed(() => {
  if (!props.src || hasError.value) {
    return { backgroundColor: stringToColor(props.displayName) }
  }
  return {}
})

function stringToColor(str: string): string {
  let hash = 0
  for (let i = 0; i < str.length; i++) {
    hash = str.charCodeAt(i) + ((hash << 5) - hash)
  }
  const h = Math.abs(hash) % 360
  // Dark enough for white initials to meet WCAG AA (>= 4.5:1) across all hues.
  return `hsl(${h}, 45%, 32%)`
}
</script>

<style scoped>
.avatar {
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--radius-full);
  overflow: hidden;
  flex-shrink: 0;
  border: 1px solid var(--border-default);
}

.avatar--sm { width: 32px; height: 32px; }
.avatar--md { width: 40px; height: 40px; }
.avatar--lg { width: 64px; height: 64px; }

.avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.avatar__initials {
  color: var(--primary-foreground);
  font-family: var(--font-family-sans);
  font-weight: var(--font-weight-semibold);
  font-size: var(--font-size-sm);
}

.avatar--lg .avatar__initials {
  font-size: var(--font-size-xl);
}
</style>
