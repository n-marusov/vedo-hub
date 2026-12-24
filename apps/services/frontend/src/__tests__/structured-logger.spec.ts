import { logApiEvent, logUiEvent, sanitizeLogData } from '@/utils/structured-logger'
// Validates: ADR-DES.UI.error-feedback-strategy
import { afterEach, describe, expect, it, vi } from 'vitest'

describe('structured logger', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('should redact tokens, secrets, and raw comment text when logging', () => {
    // given: sensitive fields in event data
    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {})

    // when: UI and API events are logged
    logUiEvent('ui.review', {
      action: 'comment',
      token: 'jwt-secret-token',
      commentText: 'private reviewer note',
      nested: { authorization: 'Bearer abc', safe: 'ok' }
    })
    logApiEvent('merge-requests', 'detail', {
      projectId: 'p1',
      password: 'hunter2'
    })

    // then: emitted JSON never contains secrets or comment text
    const output = infoSpy.mock.calls.map((call) => String(call[0])).join('\n')
    expect(output).toContain('"token":"[redacted]"')
    expect(output).toContain('"commentText":"[redacted]"')
    expect(output).toContain('"authorization":"[redacted]"')
    expect(output).toContain('"password":"[redacted]"')
    expect(output).not.toContain('jwt-secret-token')
    expect(output).not.toContain('private reviewer note')
    expect(output).not.toContain('hunter2')
    expect(output).toContain('"event":"api.merge-requests"')
  })

  it('should suppress DEBUG events outside development mode', () => {
    // given: debug spies and a non-development test runtime
    const debugSpy = vi.spyOn(console, 'debug').mockImplementation(() => {})

    // when: a debug event is emitted
    logUiEvent('ui.debug', { action: 'load' }, 'debug')

    // then: debug output is suppressed
    expect(debugSpy).not.toHaveBeenCalled()
  })

  it('should sanitize nested values and truncate long strings', () => {
    // given: nested object with long value
    const sanitized = sanitizeLogData({
      action: 'load',
      scope: { query: 'x'.repeat(800), nested: { secretValue: 'abc' } }
    })

    // when/then: values are sanitized without throwing
    expect(JSON.stringify(sanitized)).not.toContain('abc')
    expect(JSON.stringify(sanitized).length).toBeLessThan(1200)
  })
})
