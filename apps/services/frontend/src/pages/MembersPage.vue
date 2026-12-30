<!-- @ctx: Members page per design/gui-tree.yaml MembersPage -->
<template>
  <ProjectPage
    class="members-page"
    :aria-label="t('members.page_label')"
    :icon="Users"
    :title="t('members.title')"
    :hint="t('members.page_hint')"
    :breadcrumbs="breadcrumbs"
  >
    <template #actions>
      <Badge class="members-count" :text="String(members.length)" />
    </template>

    <ProjectContextBar
      v-if="!loading && !error && members.length > 0"
      class="members-context"
      :items="contextItems"
      :hint="t('members.only_owners_note')"
      :hint-icon="Shield"
    />

    <ListPagePanel
      class="members-card"
      testid="members-panel"
      :aria-label="t('members.title')"
    >
      <template #toolbar>
        <div class="members-toolbar ui-toolbar">
          <GhostButton
            type="button"
            class="retry-btn"
            data-testid="page-members-add"
            :aria-expanded="showAddForm"
            :data-tooltip="t('ui_tooltips.members_add_toggle')"
            @click="toggleAddForm"
          >
            <Plus :size="14" aria-hidden="true" />
            {{ t('members.add_member') }}
          </GhostButton>
          <form
            v-if="showAddForm"
            class="members-add-form ui-form-inline"
            data-testid="page-members-add-form"
            @submit.prevent="submitAddMember"
          >
            <label class="members-add-field ui-field">
              <span class="members-add-label ui-label">{{ t('members.add_user_id') }}</span>
              <input
                v-model="newMemberUserId"
                class="members-add-input ui-input"
                type="text"
                autocomplete="off"
                data-testid="page-members-add-user"
                :data-tooltip="t('ui_tooltips.members_user_id')"
                :placeholder="t('members.add_user_placeholder')"
              />
            </label>
            <Select
              v-model="newMemberRole"
              class="members-add-role"
              data-testid="page-members-add-role"
              :label="t('members.select_role')"
              :data-tooltip="t('ui_tooltips.members_role')"
              :options="roleOptions"
            />
            <p v-if="addMemberError" class="members-add-error ui-error-text" role="alert">{{ addMemberError }}</p>
            <div class="members-add-actions ui-form-actions">
              <PrimaryButton
                type="submit"
                data-testid="page-members-add-submit"
                :loading="addMemberBusy"
                :disabled="!newMemberUserId.trim()"
                :data-tooltip="t('ui_tooltips.members_add_submit')"
              >
                {{ addMemberBusy ? t('members.adding') : t('members.add_submit') }}
              </PrimaryButton>
              <GhostButton type="button" :data-tooltip="t('ui_tooltips.members_cancel')" @click="cancelAddMember">
                {{ t('common.cancel') }}
              </GhostButton>
            </div>
          </form>
        </div>
      </template>

      <div v-if="loading" class="ui-list-state members-loading" role="status" aria-busy="true" data-testid="members-loading">
        <span class="sr-only">{{ t('common.loading') }}</span>
        <Skeleton v-for="n in 3" :key="n" :lines="1" :height="16" :width="70" />
      </div>

      <div v-else-if="error" class="ui-list-state members-error" data-testid="members-error-state">
        <ErrorState
          :title="t('members.load_error')"
          :message="error"
          :retry-label="t('common.retry')"
          retry-testid="members-retry"
          @retry="fetchMembers"
        />
      </div>

      <div v-else-if="members.length === 0" class="ui-list-state members-empty" data-testid="members-empty">
        <EmptyState :title="t('members.no_members')" :description="t('members.empty_hint')">
          <template #actions>
            <GhostButton type="button" data-testid="members-refresh" :data-tooltip="t('ui_tooltips.members_refresh')" @click="fetchMembers">
              {{ t('common.refresh') }}
            </GhostButton>
          </template>
        </EmptyState>
      </div>

      <template v-else>
        <div class="table-head">
          <span class="member-col">{{ t('members.col_member') }}</span>
          <span class="role-col">{{ t('members.col_role') }}</span>
          <span class="actions-col">{{ t('members.col_actions') }}</span>
        </div>
        <div v-for="member in members" :key="member.userId || member.name" class="ui-list-row table-row">
          <span class="member-col member-name">
            <span class="ui-list-row-icon member-avatar" aria-hidden="true">{{ member.name.slice(0, 1).toUpperCase() }}</span>
            <span class="member-identity">
              <span class="ui-list-row-name member-display-name">{{ member.name }}</span>
              <span v-if="member.username && member.userId && member.username !== member.userId" class="member-user-id">{{ member.userId }}</span>
            </span>
          </span>
          <span class="role-col">
            <Select
              v-if="editingMemberName === member.userId"
              :model-value="roleForSelect(member.role)"
              class="role-select"
              hide-label
              :label="t('members.select_role')"
              :data-tooltip="t('ui_tooltips.members_role')"
              :options="roleOptions"
              @update:model-value="onRoleChange(member, $event)"
              @blur="onRoleBlur(member)"
            />
            <Badge v-else class="role-pill" :text="roleLabel(member.role, t)" />
          </span>
          <span class="actions-col row-actions">
            <IconButton
              size="sm"
              :label="t('members.edit_member')"
              :data-tooltip="t('ui_tooltips.members_edit')"
              @click="startEdit(member)"
            >
              <Pencil :size="14" />
            </IconButton>
            <IconButton
              class="member-remove"
              size="sm"
              :label="t('members.remove_member')"
              :disabled="isLastOwner(member.userId)"
              :title="isLastOwner(member.userId) ? t('members.cannot_remove_last_owner') : ''"
              :data-tooltip="isLastOwner(member.userId) ? t('members.cannot_remove_last_owner') : t('ui_tooltips.members_remove')"
              @click="confirmRemove(member)"
            >
              <Trash2 :size="14" />
            </IconButton>
          </span>
        </div>
      </template>
    </ListPagePanel>

    <Dialog
      :open="removeDialogOpen"
      :title="t('members.remove_member')"
      size="sm"
      @close="removeDialogOpen = false"
    >
      <p>{{ t('members.confirm_remove', { name: removingMemberName }) }}</p>
      <template #footer>
        <GhostButton type="button" :data-tooltip="t('ui_tooltips.members_remove_cancel')" @click="removeDialogOpen = false">{{ t('common.cancel') }}</GhostButton>
        <PrimaryButton type="button" class="dialog-confirm-btn" :data-tooltip="t('ui_tooltips.members_remove_confirm')" @click="doRemoveMember">{{ t('common.confirm') }}</PrimaryButton>
      </template>
    </Dialog>

    <div v-if="notifyMessage" class="members-notify" role="status">{{ notifyMessage }}</div>
  </ProjectPage>
</template>

<script setup lang="ts">
import { type MemberInfo, addMember, listMembers, removeMember, updateMemberRole } from '@/api/org'
import ListPagePanel from '@/components/layout/ListPagePanel.vue'
import ProjectContextBar, { type ContextBarItem } from '@/components/layout/ProjectContextBar.vue'
import ProjectPage from '@/components/layout/ProjectPage.vue'
import Badge from '@/components/ui-kit/Badge.vue'
import Dialog from '@/components/ui-kit/Dialog.vue'
import EmptyState from '@/components/ui-kit/EmptyState.vue'
import ErrorState from '@/components/ui-kit/ErrorState.vue'
import GhostButton from '@/components/ui-kit/GhostButton.vue'
import IconButton from '@/components/ui-kit/IconButton.vue'
import PrimaryButton from '@/components/ui-kit/PrimaryButton.vue'
import Select from '@/components/ui-kit/Select.vue'
import Skeleton from '@/components/ui-kit/Skeleton.vue'
import { useI18n } from '@/composables/useI18n'
import { useProjectBreadcrumbs } from '@/composables/useProjectBreadcrumbs'
import { roleLabel } from '@/utils/presentation'
import { logUiEvent } from '@/utils/structured-logger'
import { describeApiError, errorCodeOf } from '@/utils/user-facing-error'
import { Folder, Pencil, Plus, Shield, Trash2, Users } from '@lucide/vue'
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'

const { t } = useI18n()
const route = useRoute()
const projectId = computed(() => String(route.params.id || ''))
const { projectLabel, projectBreadcrumbs } = useProjectBreadcrumbs(projectId)
const breadcrumbs = computed(() => [...projectBreadcrumbs.value, { label: t('members.title') }])
const contextItems = computed<ContextBarItem[]>(() => [
  { icon: Folder, text: t('members.managing_access_for') },
  { badge: projectLabel.value, primary: true, testid: 'members-project-name' }
])

interface MemberRow {
  userId: string
  name: string
  username: string | null
  avatarUrl: string | null
  role: string
  addedAt: string | null
}

const loading = ref(false)
const error = ref<string | null>(null)
const rawMembers = ref<MemberInfo[]>([])

const showAddForm = ref(false)
const newMemberUserId = ref('')
const newMemberRole = ref('Developer')
const addMemberBusy = ref(false)
const addMemberError = ref<string | null>(null)

function toggleAddForm(): void {
  showAddForm.value = !showAddForm.value
  addMemberError.value = null
  if (!showAddForm.value) {
    newMemberUserId.value = ''
    newMemberRole.value = 'Developer'
  }
}

function cancelAddMember(): void {
  showAddForm.value = false
  newMemberUserId.value = ''
  newMemberRole.value = 'Developer'
  addMemberError.value = null
}

async function submitAddMember(): Promise<void> {
  const userId = newMemberUserId.value.trim()
  if (!userId) {
    addMemberError.value = t('members.add_user_required')
    return
  }
  addMemberBusy.value = true
  addMemberError.value = null
  try {
    const member = await addMember(projectId.value, userId, newMemberRole.value)
    rawMembers.value = [...rawMembers.value, member]
    cancelAddMember()
    showNotice(t('members.add_success'))
    logUiEvent('members.add.success', { projectId: projectId.value, userId }, 'info')
  } catch (e: unknown) {
    addMemberError.value = describeApiError(e, t, 'members')
    logUiEvent('members.add.failed', { errorCode: errorCodeOf(e) }, 'debug')
  } finally {
    addMemberBusy.value = false
  }
}

const roleOptions = computed(() => [
  { value: 'Owner', label: t('members.role_owner') },
  { value: 'Maintainer', label: t('members.role_maintainer') },
  { value: 'Developer', label: t('members.role_developer') },
  { value: 'Reporter', label: t('members.role_reporter') },
  { value: 'Guest', label: t('members.role_guest') }
])

function roleForSelect(role: string): string {
  const normalized = (role || '').toLowerCase()
  if (normalized === 'editor') return 'Developer'
  if (normalized === 'viewer') return 'Guest'
  if (normalized === 'admin') return 'Maintainer'
  if (normalized === 'owner') return 'Owner'
  if (normalized === 'maintainer') return 'Maintainer'
  if (normalized === 'developer') return 'Developer'
  if (normalized === 'reporter') return 'Reporter'
  if (normalized === 'guest') return 'Guest'
  return role || 'Guest'
}

function mapMember(m: MemberInfo): MemberRow {
  const username = m.username?.trim() || null
  return {
    userId: String(m.userId || ''),
    name: username || String(m.userId || '—'),
    username,
    avatarUrl: m.avatarUrl,
    role: String(m.role || 'Viewer'),
    addedAt: m.addedAt
  }
}

const members = computed<MemberRow[]>(() => rawMembers.value.map(mapMember))

async function fetchMembers() {
  if (!projectId.value) return
  loading.value = true
  error.value = null
  try {
    rawMembers.value = await listMembers(projectId.value)
  } catch (e: unknown) {
    error.value = describeApiError(e, t, 'members')
    logUiEvent('members.load.failed', { errorCode: errorCodeOf(e) }, 'debug')
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  fetchMembers()
})

watch(projectId, () => {
  fetchMembers()
})

// ── @m4 Inline Edit State ─────────────────────────────────────────────────────

const editingMemberName = ref<string | null>(null)
const notifyMessage = ref<string | null>(null)

function startEdit(member: MemberRow): void {
  editingMemberName.value = member.userId
  notifyMessage.value = null
}

function showNotice(message: string): void {
  notifyMessage.value = message
  setTimeout(() => {
    if (notifyMessage.value === message) notifyMessage.value = null
  }, 3000)
}

async function onRoleChange(member: MemberRow, newRole: string): Promise<void> {
  const previousRole = member.role
  const raw = rawMembers.value.find((m) => m.userId === member.userId)
  const previousRawRole = raw?.role ?? previousRole
  editingMemberName.value = null
  if (raw) raw.role = newRole
  try {
    await updateMemberRole(projectId.value, member.userId, newRole)
    showNotice(t('members.role_updated'))
  } catch {
    if (raw) raw.role = previousRawRole
    showNotice(t('members.role_update_failed'))
  }
}

function onRoleBlur(_member: MemberRow): void {
  editingMemberName.value = null
}

// ── @m4 Remove Member ─────────────────────────────────────────────────────────

const removeDialogOpen = ref(false)
const removingMemberName = ref('')

function isLastOwner(userId: string): boolean {
  const owners = members.value.filter((m) => m.role.toLowerCase() === 'owner')
  return owners.length <= 1 && owners.some((m) => m.userId === userId)
}

function confirmRemove(member: MemberRow): void {
  if (isLastOwner(member.userId)) {
    showNotice(t('members.cannot_remove_last_owner'))
    return
  }
  removingMemberName.value = member.userId
  removeDialogOpen.value = true
}

async function doRemoveMember(): Promise<void> {
  const userId = removingMemberName.value
  try {
    await removeMember(projectId.value, userId)
    const idx = rawMembers.value.findIndex((m: MemberInfo) => m.userId === userId)
    if (idx !== -1) {
      rawMembers.value.splice(idx, 1)
    }
    removeDialogOpen.value = false
    removingMemberName.value = ''
    notifyMessage.value = null
  } catch {
    removeDialogOpen.value = false
    showNotice(t('members.remove_failed'))
  }
}

// ── Logging ─────────────────────────────────────────────────────────────────

watch(members, (val) => {
  console.debug(
    JSON.stringify({
      level: 'debug',
      msg: 'members.list.loaded',
      count: val.length,
      ts: new Date().toISOString()
    })
  )
})

watch(error, (err) => {
  if (err) {
    logUiEvent('members.query.error', { page: 'members' }, 'debug')
  }
})
</script>

<style scoped>
.members-count {
  min-width: 28px;
  justify-content: center;
  font-variant-numeric: tabular-nums;
}

.members-toolbar {
  width: 100%;
  align-items: flex-start;
}

.members-add {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--space-2);
}

.members-add-form {
  flex: 1;
  min-width: 0;
  padding: 0;
  border: 0;
  background: transparent;
  align-items: flex-end;
}

.members-add-field {
  flex: 1 1 200px;
}

.members-add-error {
  width: 100%;
}

.table-head {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-2) var(--space-4);
  background: color-mix(in srgb, var(--surface-sunken) 42%, var(--card));
  color: var(--text-muted);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  font-weight: var(--font-weight-medium);
  letter-spacing: 0.02em;
  border-bottom: 1px solid var(--border-subtle);
}

.table-row {
  padding: var(--space-3) var(--space-4);
  font-family: var(--font-family-sans);
  color: var(--text-primary);
}

.member-col { flex: 1.2; min-width: 0; }
.role-col { width: 180px; }
.actions-col { width: 120px; }

.member-name {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
}

.member-identity {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.member-user-id {
  color: var(--text-muted);
  font-size: var(--font-size-xs);
  overflow: hidden;
  text-overflow: ellipsis;
}

.row-actions {
  display: flex;
  align-items: center;
  gap: var(--space-1);
}

.member-remove {
  color: var(--destructive-text);
}

.role-select {
  min-height: var(--control-height-sm);
}

.members-loading {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.members-error,
.members-empty {
  text-align: center;
  color: var(--text-secondary);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-3);
}

.members-notify {
  position: fixed;
  bottom: var(--space-6);
  right: var(--space-6);
  background: var(--surface-overlay);
  color: var(--text-primary);
  border: 1px solid var(--border-default);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  padding: var(--space-3) var(--space-4);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-lg);
  z-index: var(--z-toast);
}

@media (max-width: 1024px) {
  .table-head { display: none; }
  .table-row {
    display: grid;
    grid-template-columns: 1fr;
    gap: var(--space-2);
  }
  .member-col,
  .role-col,
  .actions-col { width: 100%; }
}
</style>
