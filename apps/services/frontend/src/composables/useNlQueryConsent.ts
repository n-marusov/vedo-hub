import { recordNlConsent } from '@/api/sparql'
import { computed, ref } from 'vue'

const consentMap = ref<Record<string, boolean>>({})

function storageKey(projectId: string, ontologyId: string): string {
  return `vedo:nl-consent:${projectId}:${ontologyId}`
}

function readStored(key: string): boolean {
  if (typeof sessionStorage === 'undefined') return false
  return sessionStorage.getItem(key) === 'granted'
}

export function useNlQueryConsent(projectId: string, ontologyId: string) {
  const key = storageKey(projectId, ontologyId)
  if (consentMap.value[key] === undefined) {
    consentMap.value[key] = readStored(key)
  }
  const granted = computed(() => consentMap.value[key] === true)

  async function grant(providerName: string): Promise<void> {
    consentMap.value[key] = true
    if (typeof sessionStorage !== 'undefined') sessionStorage.setItem(key, 'granted')
    await recordNlConsent(projectId, { decision: 'granted', provider_name: providerName }).catch(
      () => undefined
    )
  }

  async function deny(providerName: string): Promise<void> {
    consentMap.value[key] = false
    if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem(key)
    await recordNlConsent(projectId, { decision: 'denied', provider_name: providerName }).catch(
      () => undefined
    )
  }

  async function withdraw(providerName: string): Promise<void> {
    await deny(providerName)
  }

  return { granted, grant, deny, withdraw }
}
