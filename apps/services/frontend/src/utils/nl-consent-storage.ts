// Session-scoped NL-query consent storage keys.
// Consent is scoped to a user session and an ontology, and is cleared on logout.
export const NL_CONSENT_PREFIX = 'vedo:nl-consent:'

const resetCallbacks = new Set<() => void>()

export function consentStorageKey(
  projectId: string,
  ontologyId: string,
  userScope: string
): string {
  const ontology = ontologyId.trim() || projectId.trim()
  return `${NL_CONSENT_PREFIX}${userScope}:${ontology}`
}

export function readConsentStorage(key: string): boolean {
  if (typeof sessionStorage === 'undefined') return false
  return sessionStorage.getItem(key) === 'granted'
}

export function writeConsentStorage(key: string): void {
  if (typeof sessionStorage === 'undefined') return
  sessionStorage.setItem(key, 'granted')
}

export function removeConsentStorage(key: string): void {
  if (typeof sessionStorage === 'undefined') return
  sessionStorage.removeItem(key)
}

export function onConsentStorageCleared(callback: () => void): void {
  resetCallbacks.add(callback)
}

export function clearAllConsentStorage(): void {
  if (typeof sessionStorage !== 'undefined') {
    const keys: string[] = []
    for (let index = 0; index < sessionStorage.length; index += 1) {
      const key = sessionStorage.key(index)
      if (key?.startsWith(NL_CONSENT_PREFIX)) keys.push(key)
    }
    for (const key of keys) sessionStorage.removeItem(key)
  }
  for (const callback of resetCallbacks) callback()
}
