export interface ClassTreeNode {
  id: string
  label: string
  expanded?: boolean
  children?: ClassTreeNode[]
  childrenCount?: number
}
