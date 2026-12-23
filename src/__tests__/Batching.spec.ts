import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { apiRequest, setRequestBatching, setWakeRetryDelays, tokenStore } from '@/services/apiClient'

// Reads made at the same moment go to POST /app/batch in one request, and each
// caller still gets exactly its own result or error.
type Result = { status: number; body: unknown }
const ok = (data: unknown): Result => ({ status: 200, body: { status: 'success', data } })

function stubFetch(handler: (url: string, init?: RequestInit) => Response) {
  const mock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => handler(String(input), init))
  vi.stubGlobal('fetch', mock)
  return mock
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const individual: Record<string, unknown> = { '/api/v1/app/company': { name: 'Agam' }, '/api/v1/app/branches': [{ name: 'HQ' }] }

describe('request batching', () => {
  beforeEach(() => {
    setRequestBatching(true)
    tokenStore.set('t', new Date(Date.now() + 60 * 60 * 1000).toISOString())
  })
  afterEach(() => vi.unstubAllGlobals())

  it('sends simultaneous reads as one request and hands each caller its own result', async () => {
    const fetchMock = stubFetch((url, init) => {
      expect(url).toBe('/api/v1/app/batch')
      expect(JSON.parse(String(init?.body))).toEqual({ requests: ['/app/company', '/app/branches?active=true', '/app/roles'] })
      return json({ status: 'success', data: [ok({ name: 'Agam' }), ok([{ name: 'HQ' }]), { status: 403, body: { status: 'error', message: 'Not allowed' } }] })
    })

    const [company, branches, roles] = await Promise.allSettled([
      apiRequest('/app/company'),
      apiRequest('/app/branches', { query: { active: 'true' } }),
      apiRequest('/app/roles'),
    ])

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(company).toEqual({ status: 'fulfilled', value: { name: 'Agam' } })
    expect(branches).toEqual({ status: 'fulfilled', value: [{ name: 'HQ' }] })
    expect(roles).toEqual({ status: 'rejected', reason: { status: 403, data: 'Not allowed', code: undefined } })
  })

  it('sends a single read on its own, and never batches writes', async () => {
    const fetchMock = stubFetch((url) => json({ status: 'success', data: individual[url] ?? { saved: true } }))
    await apiRequest('/app/company')
    await apiRequest('/app/branches', { method: 'POST', body: { name: 'New' } })
    expect(fetchMock.mock.calls.map(([url]) => String(url))).toEqual(['/api/v1/app/company', '/api/v1/app/branches'])
  })

  it('falls back to individual requests when the batch endpoint is unavailable', async () => {
    const fetchMock = stubFetch((url) =>
      url.endsWith('/app/batch') ? json({ status: 'error', message: 'Not found' }, 404) : json({ status: 'success', data: individual[url] }),
    )
    const results = await Promise.all([apiRequest('/app/company'), apiRequest('/app/branches')])
    expect(results).toEqual([{ name: 'Agam' }, [{ name: 'HQ' }]])
    expect(fetchMock).toHaveBeenCalledTimes(3) // failed batch + 2 individual
  })
})

describe('waking server', () => {
  beforeEach(() => {
    setRequestBatching(false)
    setWakeRetryDelays([0, 0, 0])
    tokenStore.set('t', new Date(Date.now() + 60 * 60 * 1000).toISOString())
  })
  afterEach(() => vi.unstubAllGlobals())

  it('retries sign-in and reads while the server is starting, instead of failing', async () => {
    let calls = 0
    const fetchMock = stubFetch(() => {
      calls += 1
      if (calls === 1) throw new TypeError('Failed to fetch') // 502 without CORS headers
      if (calls === 2) return json({}, 502)
      return json({ status: 'success', data: { ok: true } })
    })
    await expect(apiRequest('/auth/login', { method: 'POST', auth: false, body: { login: {} } })).resolves.toEqual({ ok: true })
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it('does not repeat requests that change data', async () => {
    const fetchMock = stubFetch(() => {
      throw new TypeError('Failed to fetch')
    })
    await expect(apiRequest('/app/leave_requests', { method: 'POST', body: { days: 1 } })).rejects.toMatchObject({ status: 0 })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('gives up after a few tries and shows the connection message', async () => {
    const fetchMock = stubFetch(() => {
      throw new TypeError('Failed to fetch')
    })
    await expect(apiRequest('/app/company')).rejects.toMatchObject({ status: 0 })
    expect(fetchMock).toHaveBeenCalledTimes(4)
  })
})
