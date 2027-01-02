// Demo ontology showcase data for the public landing page.
//
// F11.1 — the MVP demo chain needs clickable demo ontologies without auth.
// The publish-browse-ui nginx serves static files only (no /api proxy), so the
// showcase is self-contained: class structures are derived from the VEDO Demos
// seed fixtures (deploy/seeds/vedo-demos/) and bundled here. When the
// public-browse-api gains real snapshots, this module can be replaced by a
// fetch against GET /api/v1/ontologies without changing the UI.
//
// KI-049 decision: this module is a static landing showcase only. Its
// `demo-*` identifiers are local UI keys and must not be used as real project
// or ontology IDs. Author profile ontology links come from social-service
// (`/api/v1/public/profiles/:handle/ontologies`) and carry the real seeded
// project/ontology UUIDs.

export interface DemoOntology {
  id: string
  name: string
  description: string
  classCount: number
  classTree: DemoClassNode[]
}

export interface DemoClassNode {
  id: string
  label: string
  children: DemoClassNode[]
}

// Class trees mirroring the VEDO Demos seed fixtures.
const envoTree: DemoClassNode[] = [
  {
    id: 'BFO:0000001',
    label: 'entity',
    children: [
      { id: 'BFO:0000002', label: 'continuant', children: [] },
      { id: 'BFO:0000003', label: 'occurrent', children: [] }
    ]
  },
  {
    id: 'ENVO:00000428',
    label: 'biome',
    children: [
      { id: 'ENVO:00000446', label: 'terrestrial biome', children: [] },
      { id: 'ENVO:00000447', label: 'marine biome', children: [] }
    ]
  }
]

const uoTree: DemoClassNode[] = [
  {
    id: 'UO:0000000',
    label: 'unit',
    children: [
      { id: 'UO:0000001', label: 'length unit', children: [] },
      { id: 'UO:0000002', label: 'mass unit', children: [] },
      { id: 'UO:0000003', label: 'time unit', children: [] }
    ]
  },
  {
    id: 'UO:0000046',
    label: 'prefix',
    children: [
      { id: 'UO:0000286', label: 'yotta', children: [] },
      { id: 'UO:0000287', label: 'hecto', children: [] }
    ]
  }
]

const poTree: DemoClassNode[] = [
  {
    id: 'PO:0025131',
    label: 'plant anatomical entity',
    children: [
      { id: 'PO:0009011', label: 'plant structure', children: [] },
      { id: 'PO:0025117', label: 'plant anatomical space', children: [] },
      { id: 'PO:0025161', label: 'portion of plant substance', children: [] }
    ]
  },
  {
    id: 'PO:0009012',
    label: 'plant structure development stage',
    children: [{ id: 'PO:0007033', label: 'whole plant development stage', children: [] }]
  }
]

const qudtTree: DemoClassNode[] = [
  {
    id: 'qudt:Concept',
    label: 'QUDT Concept',
    children: [
      { id: 'qudt:QuantityKind', label: 'Quantity Kind', children: [] },
      { id: 'qudt:Unit', label: 'Unit', children: [] },
      {
        id: 'qudt:QuantityKindDimensionVector',
        label: 'Quantity Kind Dimension Vector',
        children: []
      }
    ]
  },
  {
    id: 'qudt:Aspect',
    label: 'QUDT Aspect',
    children: [
      { id: 'qudt:DataEncoding', label: 'Data Encoding', children: [] },
      { id: 'qudt:Quantifiable', label: 'Quantifiable', children: [] }
    ]
  }
]

const brickTree: DemoClassNode[] = [
  {
    id: 'brick:Entity',
    label: 'Entity',
    children: [
      { id: 'brick:Class', label: 'Class', children: [] },
      { id: 'brick:Collection', label: 'Collection', children: [] },
      { id: 'brick:Equipment', label: 'Equipment', children: [] }
    ]
  }
]

export const VEDO_DEMOS: DemoOntology[] = [
  {
    id: 'demo-envo',
    name: 'ENVO',
    description: 'Онтология окружающей среды: биомы, материалы, процессы и местообитания.',
    classCount: 6612,
    classTree: envoTree
  },
  {
    id: 'demo-uo',
    name: 'UO',
    description: 'Онтология единиц измерения: единицы, приставки и их определения.',
    classCount: 573,
    classTree: uoTree
  },
  {
    id: 'demo-po',
    name: 'PO',
    description: 'Онтология растений: анатомия, морфология и стадии развития.',
    classCount: 1659,
    classTree: poTree
  },
  {
    id: 'demo-qudt',
    name: 'QUDT',
    description: 'Величины, единицы, размерности, константы и приставки.',
    classCount: 228,
    classTree: qudtTree
  },
  {
    id: 'demo-brick',
    name: 'Brick',
    description: 'Онтология умных зданий: оборудование, точки, локации и теги.',
    classCount: 1284,
    classTree: brickTree
  }
]

export function findDemo(id: string): DemoOntology | undefined {
  return VEDO_DEMOS.find((d) => d.id === id)
}
