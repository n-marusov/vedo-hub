export type AboxColumnId = 'name' | 'type' | 'id'

export type AboxSortField = 'name' | 'type' | 'id'

export interface AboxSortState {
  field: AboxSortField | null
  direction: 'asc' | 'desc'
}
