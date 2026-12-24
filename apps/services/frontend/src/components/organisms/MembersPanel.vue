<!-- MembersPanel.vue -->
<template>
  <div class="members-panel" role="region" :aria-label="t('members.panel_label')">
    <div class="members-panel__header">
      <h3>{{ t('members.title') }}</h3>
      <Badge :text="String(totalCount)" variant="info" :label="t('members.member_count')" />
    </div>
    <table class="members-panel__table">
      <thead>
        <tr>
          <th scope="col">{{ t('members.col_avatar') }}</th>
          <th scope="col">{{ t('members.col_name') }}</th>
          <th scope="col">{{ t('members.col_role') }}</th>
          <th scope="col">{{ t('members.col_joined') }}</th>
          <th scope="col">{{ t('members.col_actions') }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="member in members" :key="member.user_id">
          <td><Avatar :src="member.avatar_url" :display-name="member.display_name" size="sm" /></td>
          <td>{{ member.display_name }}</td>
          <td>
            <Select
              v-if="member.can_edit"
              :model-value="member.role"
              :options="roleOptions"
              :label="t('members.col_role')"
              @update:model-value="$emit('role-change', member.user_id, $event)"
            />
            <span v-else>{{ roleLabel(member.role) }}</span>
          </td>
          <td>{{ formatDate(member.joined_at) }}</td>
          <td>
            <GhostButton v-if="member.can_edit" @click="$emit('remove', member.user_id)">{{ t('members.remove') }}</GhostButton>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from '@/composables/useI18n'
import { computed } from 'vue'
import Avatar from '../ui-kit/Avatar.vue'
import Badge from '../ui-kit/Badge.vue'
import GhostButton from '../ui-kit/GhostButton.vue'
import Select from '../ui-kit/Select.vue'

const { t } = useI18n()

function roleLabel(role: string): string {
  const key = `members.role_${role.toLowerCase()}`
  const label = t(key)
  return label === key ? role : label
}

defineProps<{
  members: Array<{
    user_id: string
    avatar_url?: string
    display_name: string
    role: string
    joined_at: string
    can_edit: boolean
  }>
  totalCount: number
}>()

defineEmits<{
  'role-change': [userId: string, role: string]
  remove: [userId: string]
}>()

const roleOptions = computed(() => [
  { value: 'Viewer', label: t('members.role_viewer') },
  { value: 'Editor', label: t('members.role_editor') },
  { value: 'Maintainer', label: t('members.role_maintainer') },
  { value: 'Owner', label: t('members.role_owner') }
])

function formatDate(date: string): string {
  return new Date(date).toLocaleDateString()
}
</script>

<style scoped>
.members-panel { padding: var(--space-4); }
.members-panel__header { display: flex; align-items: center; justify-content: space-between; margin-bottom: var(--space-4); }
.members-panel__table { font-size: var(--font-size-sm); }
.members-panel__table th, .members-panel__table td { padding: var(--space-2); border-bottom: 1px solid var(--border-default); text-align: left; vertical-align: middle; }
</style>
