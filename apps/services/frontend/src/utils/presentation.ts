// @ctx: Localized presentation helpers for dates, statuses, roles and entity types.

export type TranslateFn = (key: string, params?: Record<string, string>) => string

function intlLocale(locale: string): string {
  return locale === 'ru' ? 'ru-RU' : 'en-US'
}

export function formatDateValue(value: string | null | undefined, locale: string): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat(intlLocale(locale), {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric'
  }).format(date)
}

export function formatDateTimeValue(value: string | null | undefined, locale: string): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat(intlLocale(locale), {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  }).format(date)
}

export function entityTypeLabel(type: string | null | undefined, t: TranslateFn): string {
  const normalized = (type ?? '').toLowerCase()
  if (normalized === 'class') return t('entity_type.class')
  if (normalized === 'property') return t('entity_type.property')
  if (normalized === 'individual') return t('entity_type.individual')
  if (normalized === 'entity') return t('entity_type.entity')
  return type || '—'
}

export function roleLabel(role: string | null | undefined, t: TranslateFn): string {
  const normalized = (role ?? '').toLowerCase()
  if (normalized === 'owner') return t('members.role_owner')
  if (normalized === 'maintainer' || normalized === 'admin') return t('members.role_maintainer')
  if (normalized === 'developer' || normalized === 'editor') return t('members.role_developer')
  if (normalized === 'reporter') return t('members.role_reporter')
  if (normalized === 'guest' || normalized === 'viewer') return t('members.role_guest')
  return role || '—'
}

export function validationStatusLabel(status: string | null | undefined, t: TranslateFn): string {
  const normalized = (status ?? '').toLowerCase()
  if (normalized === 'passed' || normalized === 'ok' || normalized === 'success') {
    return t('checks.status_passed')
  }
  if (normalized === 'failed' || normalized === 'error' || normalized === 'violation') {
    return t('checks.status_failed')
  }
  if (normalized === 'warning') return t('checks.status_warning')
  if (normalized === 'running') return t('checks.status_running')
  if (normalized === 'pending') return t('checks.status_pending')
  return status || '—'
}

export function mergeRequestStateLabel(state: string | null | undefined, t: TranslateFn): string {
  const normalized = (state ?? 'opened').toLowerCase()
  if (normalized === 'merged') return t('merge_requests.state_merged')
  if (normalized === 'closed') return t('merge_requests.state_closed')
  if (['open', 'opened', 'active'].includes(normalized)) return t('merge_requests.state_open')
  return state || '—'
}

export function issueStatusLabel(status: string | null | undefined, t: TranslateFn): string {
  const normalized = (status ?? 'open').toLowerCase()
  if (normalized === 'closed' || normalized === 'resolved') return t('issues.status_closed')
  return t('issues.status_open')
}

export function sandboxStatusLabel(status: string | null | undefined, t: TranslateFn): string {
  const normalized = (status ?? '').toLowerCase()
  if (normalized === 'active') return t('agent.status_active')
  if (normalized === 'archived') return t('agent.status_archived')
  if (normalized === 'rejected') return t('agent.status_rejected')
  if (normalized === 'draft') return t('agent.status_draft')
  if (normalized === 'gate_passed' || normalized === 'accepted' || normalized === 'merged') {
    return t('agent.status_accepted')
  }
  if (normalized === 'gate_rejected') return t('agent.status_rejected')
  return status || '—'
}

export function commissionStatusLabel(status: string | null | undefined, t: TranslateFn): string {
  const normalized = (status ?? '').toLowerCase()
  if (normalized === 'available') return t('social.commissions_status_available')
  if (normalized === 'requested' || normalized === 'pending') {
    return t('social.commissions_status_requested')
  }
  if (normalized === 'paid') return t('social.commissions_status_paid')
  return status || '—'
}

export function sponsorshipStatusLabel(status: string | null | undefined, t: TranslateFn): string {
  const normalized = (status ?? '').toLowerCase()
  if (normalized === 'pending') return t('social.sponsorship_status_pending')
  if (normalized === 'active') return t('social.sponsorship_status_active')
  if (normalized === 'cancelled' || normalized === 'canceled') {
    return t('social.sponsorship_status_cancelled')
  }
  return status || '—'
}

export function attentionKindLabel(kind: string | null | undefined, t: TranslateFn): string {
  const normalized = (kind ?? '').toLowerCase()
  if (normalized === 'review_requested') return t('inbox.kind_review_requested')
  if (normalized === 'mention' || normalized === 'mentions') return t('inbox.kind_mention')
  if (normalized === 'returned') return t('inbox.kind_returned')
  if (normalized === 'failed_validation') return t('inbox.kind_failed_validation')
  if (normalized === 'waiting_for_me') return t('inbox.kind_waiting_for_me')
  return kind || ''
}

export function attentionTone(kind: string | null | undefined): string {
  const normalized = (kind ?? '').toLowerCase()
  if (normalized === 'failed_validation' || normalized === 'error') return 'error'
  if (normalized === 'returned' || normalized === 'waiting_for_me' || normalized === 'warning') {
    return 'warning'
  }
  if (normalized === 'review_requested' || normalized === 'mention' || normalized === 'mentions') {
    return 'info'
  }
  return 'neutral'
}
