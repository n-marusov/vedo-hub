<!-- @ctx: Members page per design/gui-tree.yaml MembersPage -->
<template>
  <PageShell class="members-page" :aria-label="t('members.page_label')">
    <PageHeader
      :icon="Users"
      :title="t('members.title')"
      :hint="t('members.page_hint')"
      :breadcrumbs="[
        { label: t('nav.workspace'), to: '/dashboard/home' },
        { label: t('nav.projects'), to: '/dashboard/projects' },
        { label: projectLabel, to: { name: 'ontology-workspace', params: { id: projectId } } },
        { label: t('members.title') }
      ]"
    >
      <template #actions>
        <span class="members-count">{{ members.length }}</span>
      </template>
    </PageHeader>

    <section class="members-add">
      <button
        type="button"
        class="retry-btn"
        data-testid="page-members-add"
        :aria-expanded="showAddForm"
        @click="toggleAddForm"
      >
        <Plus :size="14" aria-hidden="true" />
        {{ t('members.add_member') }}
      </button>
      <form
        v-if="showAddForm"
        class="members-add-form"
        data-testid="page-members-add-form"
        @submit.prevent="submitAddMember"
      >
        <label class="members-add-field">
          <span class="members-add-label">{{ t('members.add_user_id') }}</span>
          <input
            v-model="newMemberUserId"
            class="members-add-input"
            type="text"
            autocomplete="off"
            data-testid="page-members-add-user"
            :placeholder="t('members.add_user_placeholder')"
          />
        </label>
        <Select
          v-model="newMemberRole"
          class="members-add-role"
          data-testid="page-members-add-role"
          :label="t('members.select_role')"
          :options="roleOptions"
        />
        <p v-if="addMemberError" class="members-add-error" role="alert">{{ addMemberError }}</p>
        <div class="members-add-actions">
          <button
            type="submit"
            class="dialog-confirm-btn"
            data-testid="page-members-add-submit"
            :disabled="addMemberBusy || !newMemberUserId.trim()"
          >
            {{ addMemberBusy ? t('members.adding') : t('members.add_submit') }}
          </button>
          <button type="button" class="dialog-cancel-btn" @click="cancelAddMember">
            {{ t('common.cancel') }}
          </button>
        </div>
      </form>
    </section>

    <!-- Loading state -->
    <div v-if="loading" class="members-loading" role="status" aria-busy="true" data-testid="members-loading">
      <span class="sr-only">{{ t('common.loading') }}</span>
      <Skeleton v-for="n in 3" :key="n" :lines="1" :height="16" :width="70" />
    </div>

    <!-- Error state -->
    <div v-else-if="error" class="members-error" data-testid="members-error-state">
      <ErrorState
        :title="t('members.load_error')"
        :message="error"
        :retry-label="t('common.retry')"
        retry-testid="members-retry"
        @retry="fetchMembers"
      />
    </div>

    <!-- Empty state -->
    <div v-else-if="members.length === 0" class="members-empty" data-testid="members-empty">
      <EmptyState :title="t('members.no_members')" :description="t('members.empty_hint')">
        <template #actions>
          <button type="button" class="retry-btn" data-testid="members-refresh" @click="fetchMembers">
            {{ t('common.refresh') }}
          </button>
        </template>
      </EmptyState>
    </div>

    <!-- Data state -->
    <template v-else>
      <section class="members-context">
        <Folder :size="14" class="muted" />
        <span class="context-label">{{ t('members.managing_access_for') }}</span>
        <span class="context-badge context-badge--primary" data-testid="members-project-name">{{ projectLabel }}</span>
        <Shield :size="14" class="muted" />
        <span class="context-note">{{ t('members.only_owners_note') }}</span>
      </section>

      <section class="members-card">
        <div class="table-head">
          <span class="member-col">{{ t('members.col_member') }}</span>
          <span class="role-col">{{ t('members.col_role') }}</span>
          <span class="actions-col">{{ t('members.col_actions') }}</span>
        </div>
        <div class="sep"></div>
        <div v-for="member in members" :key="member.userId || member.name" class="table-row">
          <span class="member-col member-name">
            <span class="member-avatar" aria-hidden="true">{{ member.name.slice(0, 1).toUpperCase() }}</span>
            <span class="member-identity">
              <span class="member-display-name">{{ member.name }}</span>
              <span v-if="member.username && member.userId && member.username !== member.userId" class="member-user-id">{{ member.userId }}</span>
            </span>
          </span>
          <span class="role-col">
            <!-- @m4 Inline role edit: select when editing, pill when not -->
            <Select
              v-if="editingMemberName === member.userId"
              :model-value="roleForSelect(member.role)"
              class="role-select"
              hide-label
              :label="t('members.select_role')"
              :options="roleOptions"
              @update:model-value="onRoleChange(member, $event)"
              @blur="onRoleBlur(member)"
            />
            <span v-else class="role-pill">{{ roleLabel(member.role, t) }}</span>
          </span>
          <span class="actions-col row-actions">
            <button
              class="icon-btn"
              type="button"
              :aria-label="t('members.edit_member')"
              @click="startEdit(member)"
            ><Pencil :size="14" /></button>
            <button
              class="icon-btn danger"
              type="button"
              :aria-label="t('members.remove_member')"
              :disabled="isLastOwner(member.userId)"
              :title="isLastOwner(member.userId) ? t('members.cannot_remove_last_owner') : ''"
              @click="confirmRemove(member)"
            ><Trash2 :size="14" /></button>
          </span>
        </div>
      </section>
    </template>

    <!-- @m4 Remove confirmation dialog -->
    <Dialog
      :open="removeDialogOpen"
      :title="t('members.remove_member')"
      size="sm"
      @close="removeDialogOpen = false"
    >
      <p>{{ t('members.confirm_remove', { name: removingMemberName }) }}</p>
      <template #footer>
        <button class="dialog-cancel-btn" type="button" @click="removeDialogOpen = false">{{ t('common.cancel') }}</button>
        <button class="dialog-confirm-btn" type="button" @click="doRemoveMember">{{ t('common.confirm') }}</button>
      </template>
    </Dialog>

    <!-- @m4 Notification toast -->
    <div v-if="notifyMessage" class="members-notify" role="status">{{ notifyMessage }}</div>
  </PageShell>
</template>

<script setup lang="ts">
import { type MemberInfo, addMember, listMembers, removeMember, updateMemberRole } from '@/api/org'
import PageHeader from '@/components/layout/PageHeader.vue'
import PageShell from '@/components/layout/PageShell.vue'
import Dialog from '@/components/ui-kit/Dialog.vue'
import EmptyState from '@/components/ui-kit/EmptyState.vue'
import ErrorState from '@/components/ui-kit/ErrorState.vue'
import Select from '@/components/ui-kit/Select.vue'
import Skeleton from '@/components/ui-kit/Skeleton.vue'
import { useI18n } from '@/composables/useI18n'
import { useProjectContext } from '@/composables/useProjectContext'
import { roleLabel } from '@/utils/presentation'
import { logUiEvent } from '@/utils/structured-logger'
import { describeApiError, errorCodeOf } from '@/utils/user-facing-error'
import { Folder, Pencil, Plus, Shield, Trash2, Users } from '@lucide/vue'
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'

const { t } = useI18n()
const route = useRoute()
const projectId = computed(() => String(route.params.id || ''))
const { label: projectLabel } = useProjectContext(projectId)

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
  height: 24px;
  border-radius: var(--radius-full);
  border: 1px solid var(--border-default);
  background: var(--muted);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0 var(--space-2);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  font-weight: var(--font-weight-medium);
  font-variant-numeric: tabular-nums;
  color: var(--text-secondary);
}

.members-context {
  border-radius: var(--radius-md);
  border: 1px solid var(--border-default);
  background: var(--surface-secondary);
  padding: var(--space-3) var(--space-4);
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.context-label,
.context-note {
  color: var(--text-secondary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
}

.context-note {
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

.context-badge {
  border-radius: var(--radius-full);
  border: 1px solid var(--border-default);
  background: var(--surface-sunken);
  padding: 2px var(--space-2);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  font-weight: var(--font-weight-medium);
  color: var(--text-primary);
}

.context-badge--primary {
  border-color: var(--primary-border);
  color: var(--primary-text);
}

.members-card {
  border: 1px solid var(--border-default);
  border-radius: var(--radius-lg);
  background: var(--card);
  padding: var(--space-4);
  box-shadow: var(--shadow-sm);
}

.table-head,
.table-row {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-3);
  font-family: var(--font-family-sans);
}

.table-head {
  color: var(--text-muted);
  font-size: var(--font-size-xs);
  font-weight: var(--font-weight-medium);
  letter-spacing: 0.02em;
  background: var(--surface-secondary);
  border-radius: var(--radius-sm);
}

.table-row {
  border-bottom: 1px solid var(--border-default);
  font-size: var(--font-size-base);
  color: var(--text-primary);
  transition: background-color var(--transition-fast);
}

.table-row:last-child {
  border-bottom: 0;
}

.table-row:hover {
  background: var(--surface-hover);
}

.member-col { flex: 1.2; }
.role-col { width: 180px; }
.mail-col { flex: 1; }
.actions-col { width: 120px; }

.member-name {
  color: var(--text-primary);
  font-weight: var(--font-weight-medium);
}

.role-pill {
  display: inline-flex;
  align-items: center;
  border-radius: var(--radius-full);
  border: 1px solid var(--border-default);
  background: var(--muted);
  padding: 2px var(--space-3);
  font-size: var(--font-size-xs);
  font-weight: var(--font-weight-medium);
  color: var(--text-secondary);
}

.row-actions {
  display: flex;
  align-items: center;
  gap: var(--space-1);
}

.icon-btn {
  width: var(--control-height-sm);
  height: var(--control-height-sm);
  border-radius: var(--radius-md);
  color: var(--text-muted);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  transition:
    background-color var(--transition-fast),
    color var(--transition-fast);
}

.icon-btn:hover:not(:disabled) {
  background: var(--surface-hover);
  color: var(--text-primary);
}

.icon-btn.danger {
  color: var(--destructive-text);
}

.icon-btn:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.icon-btn {
  min-width: var(--target-min-size);
  min-height: var(--target-min-size);
}
.icon-btn:disabled {
  background-color: var(--disabled-bg);
  color: var(--disabled-fg);
  border-color: var(--disabled-border);
  opacity: 1;
  cursor: not-allowed;
}
@media (max-width: 1023px) {
  .icon-btn {
    min-width: var(--touch-target);
    min-height: var(--touch-target);
  }
}

.sep {
  display: none;
}

.primary { color: var(--primary); }
.muted { color: var(--text-muted); }

/* Skeleton loading */
.members-loading {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.skeleton {
  background: var(--muted);
  border-radius: var(--radius-md);
}

.skeleton--row {
  height: 52px;
  width: 100%;
  animation: pulse 1.5s ease-in-out infinite;
}

@keyframes pulse {
  0%, 100% { opacity: 0.45; }
  50% { opacity: 0.8; }
}

/* Error and empty states */
.members-error,
.members-empty {
  padding: var(--space-8);
  text-align: center;
  color: var(--text-secondary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-base);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-lg);
  background: var(--card);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-3);
}

.members-add {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.members-add-form {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: var(--space-3);
  padding: var(--space-3);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background: var(--surface-secondary);
}

.members-add-field {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  flex: 1;
  min-width: 200px;
}

.members-add-label {
  font-size: var(--font-size-xs);
  color: var(--text-secondary);
}

.members-add-input {
  min-height: var(--control-height-md);
  padding: 0 var(--space-3);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background: var(--surface-sunken);
  color: var(--text-primary);
  font: inherit;
}

.members-add-error {
  width: 100%;
  margin: 0;
  color: var(--destructive-text);
  font-size: var(--font-size-sm);
}

.members-add-actions {
  display: flex;
  gap: var(--space-2);
}

.retry-btn {
  min-height: var(--control-height-md);
  border-radius: var(--radius-md);
  border: 1px solid var(--border-default);
  background: var(--card);
  color: var(--text-primary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-base);
  font-weight: var(--font-weight-medium);
  padding: 0 var(--space-4);
  cursor: pointer;
  transition: background-color var(--transition-fast);
}

.retry-btn:hover {
  background: var(--surface-hover);
}

.retry-btn:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.dialog-cancel-btn,
.dialog-confirm-btn {
  min-height: var(--control-height-md);
  border-radius: var(--radius-md);
  padding: 0 var(--space-4);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-base);
  font-weight: var(--font-weight-medium);
  cursor: pointer;
  transition: background-color var(--transition-fast);
}

.dialog-cancel-btn {
  border: 1px solid var(--border-default);
  background: transparent;
  color: var(--text-primary);
}

.dialog-cancel-btn:hover {
  background: var(--surface-hover);
}

.dialog-confirm-btn {
  border: 1px solid var(--destructive);
  background: var(--destructive);
  color: var(--destructive-foreground);
}

.dialog-confirm-btn:hover {
  filter: brightness(1.08);
}

.dialog-cancel-btn:focus-visible,
.dialog-confirm-btn:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.member-name {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
}

.member-avatar {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: var(--radius-full);
  background: var(--primary-muted);
  color: var(--primary-text);
  font-size: var(--font-size-xs);
  font-weight: var(--font-weight-semibold);
  flex-shrink: 0;
}

.member-identity {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.member-display-name {
  color: var(--text-primary);
  font-weight: var(--font-weight-medium);
}

.member-user-id {
  color: var(--text-muted);
  font-size: var(--font-size-xs);
  overflow: hidden;
  text-overflow: ellipsis;
}

.role-select {
  min-height: var(--control-height-sm);
  border-radius: var(--radius-md);
  border: 1px solid var(--border-default);
  background: var(--surface-sunken);
  color: var(--text-primary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  padding: 0 var(--space-2);
  cursor: pointer;
}

.role-select:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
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
    padding: var(--space-3);
  }
  .member-col,
  .role-col,
  .mail-col,
  .actions-col { width: 100%; }
}

</style>
