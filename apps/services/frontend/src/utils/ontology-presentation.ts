// @ctx: Single presentation metadata source for ontology entities (icon, token, actions, status tone)
import { Box, Circle, Layers, Link2, type LucideIcon } from '@lucide/vue'

export type OntologyEntityKind = 'class' | 'property' | 'individual' | 'relation'

export type OntologyStatusTone = 'neutral' | 'info' | 'success' | 'warning' | 'error'

export interface OntologyPresentation {
  kind: OntologyEntityKind
  label: string
  icon: LucideIcon
  colorToken: string
  allowedActions: string[]
  badgeTone: OntologyStatusTone
}

const PRESENTATION: Record<OntologyEntityKind, OntologyPresentation> = {
  class: {
    kind: 'class',
    label: 'Class',
    icon: Layers,
    colorToken: 'var(--graph-class)',
    allowedActions: ['select', 'create', 'edit', 'delete', 'move'],
    badgeTone: 'info'
  },
  property: {
    kind: 'property',
    label: 'Property',
    icon: Link2,
    colorToken: 'var(--graph-property)',
    allowedActions: ['select', 'create', 'edit', 'delete'],
    badgeTone: 'info'
  },
  individual: {
    kind: 'individual',
    label: 'Individual',
    icon: Circle,
    colorToken: 'var(--graph-individual)',
    allowedActions: ['select', 'create', 'edit', 'delete', 'export'],
    badgeTone: 'success'
  },
  relation: {
    kind: 'relation',
    label: 'Relation',
    icon: Box,
    colorToken: 'var(--graph-relation)',
    allowedActions: ['select', 'edit', 'delete'],
    badgeTone: 'warning'
  }
}

export function getOntologyPresentation(kind: OntologyEntityKind): OntologyPresentation {
  return PRESENTATION[kind]
}

export function getDiffStatusTone(
  status: 'added' | 'removed' | 'modified' | 'unchanged'
): OntologyStatusTone {
  switch (status) {
    case 'added':
      return 'success'
    case 'removed':
      return 'error'
    case 'modified':
      return 'warning'
    default:
      return 'neutral'
  }
}
