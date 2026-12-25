// @ctx: Reactive route loading/error state shared by router hooks, RouteProgress and RouteErrorBoundary
import { ref } from 'vue'

export interface RouteLoadError {
  routeName: string
  errorCode: string
}

const busy = ref(false)
const error = ref<RouteLoadError | null>(null)
let startedAt = 0

export function useRouteProgress() {
  return { busy, error }
}

export function startRouteNavigation(): void {
  if (!busy.value) {
    startedAt = Date.now()
  }
  busy.value = true
}

export function finishRouteNavigation(): number {
  busy.value = false
  return startedAt > 0 ? Date.now() - startedAt : 0
}

export function failRouteNavigation(routeName: string, errorCode: string): number {
  busy.value = false
  error.value = { routeName, errorCode }
  return startedAt > 0 ? Date.now() - startedAt : 0
}

export function clearRouteLoadError(): void {
  error.value = null
}

export function resetRouteProgressForTests(): void {
  startedAt = 0
  busy.value = false
  error.value = null
}
