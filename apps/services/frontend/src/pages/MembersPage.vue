<!-- @ctx: Members page per design/gui-tree.yaml MembersPage -->
<template>
  <div class="members-page" role="main" :aria-label="t('members.page_label')">
    <section class="members-title-row">
      <div class="members-title-wrap">
        <Users :size="20" class="primary" />
        <h1 class="members-title">{{ t('members.title') }}</h1>
      </div>
      <span class="members-count">{{ members.length }}</span>
    </section>

    <!-- Loading state -->
    <div v-if="loading" class="members-loading">
      <div class="skeleton skeleton--row" v-for="n in 3" :key="n"></div>
    </div>

    <!-- Error state -->
    <div v-else-if="error" class="members-error" role="alert">
      <span>{{ t('members.load_error') }}</span>
      <button class="retry-btn" type="button" @click="fetchMembers">{{ t('common.retry') }}</button>
    </div>

    <!-- Empty state -->
    <div v-else-if="members.length === 0" class="members-empty">
      <span>{{ t('members.no_members') }}</span>
    </div>

    <!-- Data state -->
    <template v-else>
      <section class="members-context">
        <Folder :size="14" class="muted" />
        <span class="context-label">{{ t('members.managing_access_for') }}</span>
        <span class="context-badge context-badge--primary">ProductOntology</span>
        <Shield :size="14" class="muted" />
        <span class="context-note">{{ t('members.only_owners_note') }}</span>
      </section>

      <section class="members-card">
        <div class="table-head">
          <span class="member-col">{{ t('members.col_member') }}</span>
          <span class="role-col">{{ t('members.col_role') }}</span>
          <span class="mail-col">{{ t('members.col_email') }}</span>
          <span class="actions-col">{{ t('members.col_actions') }}</span>
        </div>
        <div class="sep"></div>
        <div v-for="member in members" :key="member.name + member.mail" class="table-row">
          <span class="member-col member-name">{{ member.name }}</span>
          <span class="role-col">
            <!-- @m4 Inline role edit: select when editing, pill when not -->
            <select
              v-if="editingMemberName === member.name"
              :value="member.role"
              class="role-select"
              :aria-label="t('members.select_role')"
              @change="onRoleChange(member, ($event.target as HTMLSelectElement).value)"
              @blur="onRoleBlur(member)"
            >
              <option value="Owner">{{ t('members.role_owner') }}</option>
              <option value="Editor">{{ t('members.role_editor') }}</option>
              <option value="Viewer">{{ t('members.role_viewer') }}</option>
            </select>
            <span v-else class="role-pill">{{ roleLabel(member.role) }}</span>
          </span>
          <span class="mail-col muted">{{ member.mail }}</span>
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
              :disabled="isLastOwner(member.name)"
              :title="isLastOwner(member.name) ? t('members.cannot_remove_last_owner') : ''"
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
  </div>
</template>

<script setup lang="ts">
import { type MemberInfo, listMembers } from '@/api/org'
import Dialog from '@/components/ui-kit/Dialog.vue'
import { useI18n } from '@/composables/useI18n'
import { Folder, Pencil, Shield, Trash2, Users } from '@lucide/vue'
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'

const { t } = useI18n()
const route = useRoute()
const projectId = computed(() => String(route.params.id || ''))

interface MemberRow {
  name: string
  role: string
  mail: string
}

const loading = ref(false)
const error = ref<string | null>(null)
const rawMembers = ref<MemberInfo[]>([])

function roleLabel(role: string): string {
  if (role === 'Owner') return t('members.role_owner')
  if (role === 'Editor') return t('members.role_editor')
  return t('members.role_viewer')
}

function mapMember(m: MemberInfo): MemberRow {
  return {
    name: String(m.username || m.userId || ''),
    role: String(m.role || 'Viewer'),
    mail: `${String(m.username || '').toLowerCase()}@vedo.local`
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
    error.value = e instanceof Error ? e.message : String(e)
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
  editingMemberName.value = member.name
  notifyMessage.value = null
}

function onRoleChange(member: MemberRow, newRole: string): void {
  member.role = newRole
  editingMemberName.value = null
  notifyMessage.value = t('members.role_updated')
  setTimeout(() => {
    notifyMessage.value = null
  }, 3000)
  console.debug(
    JSON.stringify({
      level: 'debug',
      msg: 'Members.edit',
      member: member.name,
      newRole,
      ts: new Date().toISOString()
    })
  )
}

function onRoleBlur(_member: MemberRow): void {
  editingMemberName.value = null
}

// ── @m4 Remove Member ─────────────────────────────────────────────────────────

const removeDialogOpen = ref(false)
const removingMemberName = ref('')

function isLastOwner(name: string): boolean {
  const owners = members.value.filter((m) => m.role.toLowerCase() === 'owner')
  return owners.length <= 1 && owners.some((m) => m.name === name)
}

function confirmRemove(member: MemberRow): void {
  if (isLastOwner(member.name)) {
    notifyMessage.value = t('members.cannot_remove_last_owner')
    setTimeout(() => {
      notifyMessage.value = null
    }, 3000)
    return
  }
  removingMemberName.value = member.name
  removeDialogOpen.value = true
}

function doRemoveMember(): void {
  const name = removingMemberName.value
  const idx = rawMembers.value.findIndex((m: MemberInfo) => mapMember(m).name === name)
  if (idx !== -1) {
    rawMembers.value.splice(idx, 1)
  }
  removeDialogOpen.value = false
  removingMemberName.value = ''
  notifyMessage.value = null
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
    console.error(
      JSON.stringify({
        level: 'error',
        msg: 'members.query.error',
        error: String(err),
        ts: new Date().toISOString()
      })
    )
  }
})
</script>

<style scoped>
.members-page {
  padding: var(--space-6) var(--space-8);
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.members-title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
}

.members-title-wrap {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.members-title {
  margin: 0;
  font-family: var(--font-family-heading);
  font-size: var(--font-size-2xl);
  font-weight: var(--font-weight-semibold);
  letter-spacing: -0.02em;
  color: var(--text-primary);
}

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

.icon-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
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

@media (max-width: 768px) {
  .members-page { padding: var(--space-4); }
}
</style>
