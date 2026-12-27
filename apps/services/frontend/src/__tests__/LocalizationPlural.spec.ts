// Validates: specs/known-issues.md KI-094, KI-095
// Validates: REQ-NFR-doc.usability.localization-language-policy
import { useI18n } from '@/composables/useI18n'
import en from '@/locales/en.json'
import ru from '@/locales/ru.json'
import { afterEach, describe, expect, it } from 'vitest'

describe('localization pluralization and key parity', () => {
  afterEach(async () => {
    await useI18n().setLocale('en')
  })

  it('should have matching ru and en locale keys when both locales are loaded', () => {
    const ruKeys = Object.keys(ru).sort()
    const enKeys = Object.keys(en).sort()
    expect(ruKeys).toEqual(enKeys)
  })

  it('should render Russian 1/2/5 plural forms for inbox result count', async () => {
    const { setLocale, tp } = useI18n()
    await setLocale('ru')
    expect(tp('inbox.result_count', 1)).toBe('1 элемент')
    expect(tp('inbox.result_count', 2)).toBe('2 элемента')
    expect(tp('inbox.result_count', 5)).toBe('5 элементов')
    expect(tp('inbox.result_count', 11)).toBe('11 элементов')
    expect(tp('inbox.result_count', 22)).toBe('22 элемента')
  })

  it('should render English singular and plural forms for inbox result count', async () => {
    const { setLocale, tp } = useI18n()
    await setLocale('en')
    expect(tp('inbox.result_count', 1)).toBe('1 item')
    expect(tp('inbox.result_count', 2)).toBe('2 items')
    expect(tp('inbox.result_count', 5)).toBe('5 items')
  })
})
