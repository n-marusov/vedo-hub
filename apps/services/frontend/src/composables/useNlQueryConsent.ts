import { recordNlConsent } from '@/api/sparql'
import {
  consentStorageKey,
  onConsentStorageCleared,
  readConsentStorage,
  removeConsentStorage,
  writeConsentStorage
} from '@/utils/nl-consent-storage'
import { type MaybeRefOrGetter, computed, ref, toValue, watch } from 'vue'

const consentMap = ref<Record<string, boolean>>({})

onConsentStorageCleared(() => {
  consentMap.value = {}
})

export function useNlQueryConsent(
  projectId: MaybeRefOrGetter<string>,
  ontologyId: MaybeRefOrGetter<string>,
  userScope = 'anon'
) {
  const key = computed(() =>
    consentStorageKey(toValue(projectId) || '', toValue(ontologyId) || '', userScope)
  )
  watch(
    key,
    (currentKey) => {
      if (consentMap.value[currentKey] === undefined) {
        consentMap.value[currentKey] = readConsentStorage(currentKey)
      }
    },
    { immediate: true }
  )
  const granted = computed(() => consentMap.value[key.value] === true)

  async function grant(providerName: string): Promise<void> {
    const currentKey = key.value
    consentMap.value = { ...consentMap.value, [currentKey]: true }
    writeConsentStorage(currentKey)
    await recordNlConsent(projectIdValue(), {
      decision: 'granted',
      provider_name: providerName
    }).catch(() => undefined)
  }

  async function deny(providerName: string): Promise<void> {
    const currentKey = key.value
    const next = { ...consentMap.value }
    delete next[currentKey]
    consentMap.value = next
    removeConsentStorage(currentKey)
    await recordNlConsent(projectIdValue(), {
      decision: 'denied',
      provider_name: providerName
    }).catch(() => undefined)
  }

  async function withdraw(providerName: string): Promise<void> {
    await deny(providerName)
  }

  function projectIdValue(): string {
    return toValue(projectId)
  }

  return { granted, grant, deny, withdraw }
}
