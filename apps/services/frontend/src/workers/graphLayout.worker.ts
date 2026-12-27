import type { GraphEdge, GraphLayoutName, GraphNode } from '@/types/graph'
import { type GraphLayoutOptions, layoutGraph } from '@/utils/graphLayout'

interface LayoutWorkerRequest {
  requestId: number
  nodes: GraphNode[]
  edges: GraphEdge[]
  layout: GraphLayoutName
  options?: GraphLayoutOptions
}

const workerScope = self as unknown as {
  addEventListener: (
    type: 'message',
    listener: (event: MessageEvent<LayoutWorkerRequest>) => void
  ) => void
  postMessage: (message: unknown) => void
}

workerScope.addEventListener('message', (event) => {
  const { requestId, nodes, edges, layout, options } = event.data
  try {
    const positioned = layoutGraph(nodes, edges, layout, options)
    workerScope.postMessage({ requestId, nodes: positioned })
  } catch (error) {
    workerScope.postMessage({
      requestId,
      error: error instanceof Error ? error.message : String(error)
    })
  }
})
