export interface GraphNode {
  id: string
  label: string
  type: 'class' | 'property' | 'individual'
  x: number
  y: number
  z?: number
  depth?: number
}

export interface GraphEdge {
  source: string
  target: string
  type: 'subclass_of' | 'object_property' | 'datatype_property'
  label?: string
}

export type GraphKind = 'tbox' | 'abox'
export type GraphViewMode = '2d' | '3d' | 'table'
export type GraphScope = 'full' | 'neighborhood'
export type GraphLayoutName = 'dagre' | 'grid' | 'circular' | 'radial'
