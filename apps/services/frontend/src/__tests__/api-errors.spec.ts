import {
  ApiError,
  ApiUnavailableError,
  getApiErrorMessage,
  isUnavailableError,
  mapApiError
} from '@/api/errors'
// Validates: REQ-FR-api.contract.rest-gitlab-alignment
// Validates: ADR-DES.UI.error-feedback-strategy
import { AxiosError, AxiosHeaders } from 'axios'
import { describe, expect, it } from 'vitest'

function axiosErrorWithResponse(
  status: number,
  data: unknown = {},
  headers: Record<string, string> = {}
): AxiosError {
  const response = {
    status,
    statusText: '',
    headers: new AxiosHeaders(headers),
    config: { headers: new AxiosHeaders() },
    data
  }
  return new AxiosError(
    `Request failed with status code ${status}`,
    AxiosError.ERR_BAD_REQUEST,
    response.config,
    null,
    response
  )
}

describe('api errors', () => {
  it('should map HTTP 501 to unavailable when backend leaves endpoint planned', () => {
    // given: a planned endpoint returns 501
    const error = axiosErrorWithResponse(501, {
      error: { code: 'NOT-IMPLEMENTED', message: 'Planned endpoint' }
    })

    // when: error is mapped
    const mapped = mapApiError(error)

    // then: typed unavailable error is returned
    expect(mapped).toBeInstanceOf(ApiUnavailableError)
    expect(mapped.code).toBe('unavailable')
    expect(mapped.status).toBe(501)
    expect(mapped.retryable).toBe(false)
    expect(mapped.domainCode).toBe('NOT-IMPLEMENTED')
    expect(isUnavailableError(mapped)).toBe(true)
  })

  it('should map x-vedo-status planned header to unavailable', () => {
    // given: response marks planned status in header
    const error = axiosErrorWithResponse(503, {}, { 'x-vedo-status': 'planned' })

    // when: error is mapped
    const mapped = mapApiError(error)

    // then: unavailable error is returned
    expect(mapped).toBeInstanceOf(ApiUnavailableError)
    expect(mapped.code).toBe('unavailable')
    expect(mapped.status).toBe(503)
  })

  it('should map network failures to retryable network error', () => {
    // given: request has no response
    const error = new AxiosError('Network Error', AxiosError.ERR_NETWORK)

    // when: error is mapped
    const mapped = mapApiError(error)

    // then: network error is retryable
    expect(mapped).toBeInstanceOf(ApiError)
    expect(mapped.code).toBe('network')
    expect(mapped.status).toBeNull()
    expect(mapped.retryable).toBe(true)
    expect(mapped.domainCode).toBe('NETWORK-ERROR')
  })

  it('should map 401 and 403 to non-retryable auth errors', () => {
    // given: unauthorized and forbidden responses
    const unauthorized = axiosErrorWithResponse(401, {
      error: { message: 'Unauthenticated' }
    })
    const forbidden = axiosErrorWithResponse(403, {
      error: { code: 'FORBIDDEN_ROLE', message: 'Not allowed' }
    })

    // when: errors are mapped
    const mapped401 = mapApiError(unauthorized)
    const mapped403 = mapApiError(forbidden)

    // then: distinct auth codes with domain details
    expect(mapped401.code).toBe('unauthorized')
    expect(mapped401.retryable).toBe(false)
    expect(mapped401.message).toBe('Unauthenticated')
    expect(mapped403.code).toBe('forbidden')
    expect(mapped403.domainCode).toBe('FORBIDDEN_ROLE')
  })

  it('should preserve ApiError instances and expose messages safely', () => {
    // given: already mapped unavailable error and unknown Error
    const unavailable = new ApiUnavailableError({ message: 'MR unavailable' })
    const generic = new Error('boom')

    // when: passed through helpers
    const same = mapApiError(unavailable)
    const genericMapped = mapApiError(generic, 'Fallback')

    // then: ApiError identity is preserved and generic errors map to unknown
    expect(same).toBe(unavailable)
    expect(isUnavailableError(same)).toBe(true)
    expect(genericMapped.code).toBe('unknown')
    expect(getApiErrorMessage(genericMapped)).toBe('boom')
  })
})
