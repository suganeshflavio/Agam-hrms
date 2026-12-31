/**
 * HTTP client for the Core HRMS backend (core_hrms Rails API).
 *
 * Base URL: VITE_API_BASE_URL (default `/api/v1`, proxied to Rails by Vite in development).
 * All application data comes from the backend.
 */

export const API_BASE_URL: string = (import.meta.env.VITE_API_BASE_URL as string | undefined) || '/api/v1'

const TOKEN_KEY = 'agam_auth_token'
const EXPIRES_KEY = 'agam_auth_expires_at'
const REFRESH_WINDOW_MS = 5 * 60 * 1000

export interface ApiError {
  status: number
  data: string
  code?: string
}

type UnauthorizedHandler = () => void
let onUnauthorized: UnauthorizedHandler | null = null
let refreshing: Promise<void> | null = null

/** Registered by the store so a 401 logs the user out. */
export const setUnauthorizedHandler = (handler: UnauthorizedHandler) => {
  onUnauthorized = handler
}

// The token refresh also returns the signed-in user, and a 403 may mean the
// user's permissions changed; sessionSync registers handlers for both.
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- AuthUser lives in types/auth; kept loose to avoid a cycle
let onSessionUser: ((user: any) => void) | null = null
let onForbidden: (() => void) | null = null
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const setSessionHandlers = (handlers: { user: (user: any) => void; forbidden: () => void }) => {
  onSessionUser = handlers.user
  onForbidden = handlers.forbidden
}

export const tokenStore = {
  get: (): string | null => localStorage.getItem(TOKEN_KEY),
  expiresAt: (): number => Number(new Date(localStorage.getItem(EXPIRES_KEY) || 0)),
  set(token: string, expiresAt?: string) {
    localStorage.setItem(TOKEN_KEY, token)
    if (expiresAt) localStorage.setItem(EXPIRES_KEY, expiresAt)
  },
  clear() {
    localStorage.removeItem(TOKEN_KEY)
    localStorage.removeItem(EXPIRES_KEY)
  },
}

const toError = async (res: Response): Promise<ApiError> => {
  const body = await res.json().catch(() => ({}))
  const message =
    body?.message || (Array.isArray(body?.errors) ? body.errors.join(', ') : '') || `Request failed (${res.status})`
  return { status: res.status, data: message, code: body?.code }
}

// Sliding session: tokens live 15 minutes, so refresh shortly before expiry.
const refreshIfNeeded = async () => {
  const token = tokenStore.get()
  const expiresAt = tokenStore.expiresAt()
  if (!token || !expiresAt || expiresAt - Date.now() > REFRESH_WINDOW_MS || expiresAt < Date.now()) return

  refreshing ||= fetchWaking(`${API_BASE_URL}/auth/refresh`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  }, true)
    .then(async (res) => {
      if (!res.ok) return
      const body = await res.json()
      tokenStore.set(body.data.token, body.data.expires_at)
      if (body.data.app_user) onSessionUser?.(body.data.app_user)
    })
    .catch(() => undefined)
    .finally(() => {
      refreshing = null
    })
  await refreshing
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'
  body?: unknown
  query?: Record<string, string | number | undefined | null>
  auth?: boolean
}

// ------------------------------------------------------------ waking server
// The API sleeps when idle and needs a few seconds to start. Meanwhile the
// host answers 502 (seen by the browser as a network failure, as that answer
// has no CORS headers). Requests that are safe to repeat are retried for a
// short while instead of failing straight away.
const WAKE_RETRY_DELAYS_MS = [1000, 2000, 3000]
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** Testing hook: how long to wait between wake-up retries. */
export const setWakeRetryDelays = (delays: number[]) => {
  WAKE_RETRY_DELAYS_MS.splice(0, WAKE_RETRY_DELAYS_MS.length, ...delays)
}

async function fetchWaking(url: string, init: RequestInit, retryable: boolean): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    const canRetry = retryable && attempt < WAKE_RETRY_DELAYS_MS.length
    try {
      const res = await fetch(url, init)
      if (res.status !== 502 || !canRetry) return res
    } catch (err) {
      if (!canRetry) throw err
    }
    await sleep(WAKE_RETRY_DELAYS_MS[attempt] ?? 0)
  }
}

// Safe to repeat: reads, sign-in and the token refresh (no data is changed).
const REPEATABLE_POSTS = ['/auth/login', '/auth/zoho', '/auth/refresh', '/app/batch']
const isRepeatable = (method: string, fullPath: string) =>
  method === 'GET' || REPEATABLE_POSTS.includes(fullPath.split('?')[0] ?? '')

// ------------------------------------------------------------ request batching
// Reads (GET) a screen makes at the same moment are sent together to
// POST /app/batch, which runs each through its normal endpoint and returns
// every result. Each caller still gets exactly its own response or error. If
// the batch call itself fails, the reads are sent one by one as before.
const BATCH_WINDOW_MS = 10
const MAX_BATCH = 20
// The server batches only these reads (see BatchController::ALLOWED_PATH); others go directly.
const BATCHABLE = /^\/(app|notifications|me)(\/|\?|$)/
let batchingEnabled = true
let batchQueue: { path: string; resolve: (value: unknown) => void; reject: (reason: unknown) => void }[] = []
let batchTimer: ReturnType<typeof setTimeout> | null = null

/** Turns batching on or off (tests use it to assert individual requests). */
export const setRequestBatching = (enabled: boolean) => {
  batchingEnabled = enabled
}

const enqueueRead = (path: string) =>
  new Promise((resolve, reject) => {
    batchQueue.push({ path, resolve, reject })
    if (batchQueue.length >= MAX_BATCH) void flushReads()
    else batchTimer ??= setTimeout(() => void flushReads(), BATCH_WINDOW_MS)
  })

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- backend envelope
const settle = (item: (typeof batchQueue)[number], status: number, body: any) => {
  if (status >= 200 && status < 300) return item.resolve(body?.data)
  if (status === 401) {
    tokenStore.clear()
    onUnauthorized?.()
  }
  if (status === 403) onForbidden?.()
  const message = body?.message || (Array.isArray(body?.errors) ? body.errors.join(', ') : '') || `Request failed (${status})`
  item.reject({ status, data: message, code: body?.code } as ApiError)
}

async function flushReads() {
  if (batchTimer) clearTimeout(batchTimer)
  batchTimer = null
  const items = batchQueue.splice(0, MAX_BATCH)
  if (batchQueue.length) batchTimer = setTimeout(() => void flushReads(), 0)
  if (!items.length) return
  const oneByOne = () => items.forEach((i) => sendRequest(i.path, 'GET', undefined, true).then(i.resolve, i.reject))
  if (items.length === 1) return oneByOne()

  let res: Response
  try {
    res = await fetchWaking(`${API_BASE_URL}/app/batch`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: `Bearer ${tokenStore.get()}` },
      body: JSON.stringify({ requests: items.map((i) => i.path) }),
    }, true)
  } catch {
    return oneByOne()
  }
  if (res.status === 401) return items.forEach((i) => settle(i, 401, { message: 'Your session has expired. Please sign in again.' }))
  if (!res.ok) {
    if (res.status === 404) batchingEnabled = false // server without /app/batch: stop trying
    return oneByOne()
  }
  const json = await res.json().catch(() => null)
  const results = json?.data
  if (!Array.isArray(results) || results.length !== items.length) return oneByOne()
  items.forEach((item, index) => settle(item, results[index].status, results[index].body))
}

/** Performs a request and returns the `data` field of the backend envelope. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- default lets runQuery infer T from the endpoint's result type
export async function apiRequest<T = any>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, query, auth = true } = options
  // Not logged in yet (e.g. layout data on the login page): don't call the server.
  if (auth && !tokenStore.get()) throw { status: 401, data: 'Not signed in' } as ApiError
  if (auth) await refreshIfNeeded()

  const params = new URLSearchParams()
  Object.entries(query || {}).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') params.set(key, String(value))
  })
  const fullPath = `${path}${params.toString() ? `?${params}` : ''}`
  if (method === 'GET' && auth && body === undefined && batchingEnabled && BATCHABLE.test(fullPath)) return enqueueRead(fullPath) as Promise<T>
  return sendRequest<T>(fullPath, method, body, auth)
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function sendRequest<T = any>(fullPath: string, method: string, body: unknown, auth: boolean): Promise<T> {
  const url = `${API_BASE_URL}${fullPath}`

  const headers: Record<string, string> = { Accept: 'application/json' }
  const isForm = typeof FormData !== 'undefined' && body instanceof FormData
  if (body !== undefined && !isForm) headers['Content-Type'] = 'application/json'
  const token = tokenStore.get()
  if (auth && token) headers.Authorization = `Bearer ${token}`

  let res: Response
  try {
    res = await fetchWaking(url, {
      method,
      headers,
      body: body === undefined ? undefined : isForm ? (body as FormData) : JSON.stringify(body),
    }, !isForm && isRepeatable(method, fullPath))
  } catch {
    throw { status: 0, data: 'Unable to reach the HRMS server. Please check your connection.' } as ApiError
  }

  if (res.status === 401 && auth) {
    tokenStore.clear()
    onUnauthorized?.()
  }
  if (res.status === 403 && auth) onForbidden?.()
  if (!res.ok) throw await toError(res)

  const json = await res.json().catch(() => ({}))
  return json.data as T
}

/** Fetches a file (e.g. an employee document) with the user's token. */
export async function apiBlob(path: string, query?: RequestOptions['query']): Promise<Blob> {
  if (!tokenStore.get()) throw { status: 401, data: 'Not signed in' } as ApiError
  await refreshIfNeeded()
  const params = new URLSearchParams()
  Object.entries(query || {}).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') params.set(key, String(value))
  })
  const url = `${API_BASE_URL}${path}${params.toString() ? `?${params}` : ''}`
  let res: Response
  try {
    res = await fetchWaking(url, { headers: { Authorization: `Bearer ${tokenStore.get()}` } }, true)
  } catch {
    throw { status: 0, data: 'Unable to reach the HRMS server. Please check your connection.' } as ApiError
  }
  if (res.status === 401) {
    tokenStore.clear()
    onUnauthorized?.()
  }
  if (!res.ok) throw await toError(res)
  return res.blob()
}

/** Wraps an API call for RTK Query's queryFn: returns `{ data }` or `{ error }`. */
export async function runQuery<T>(
  live: () => Promise<T>,
): Promise<{ data: T; error?: undefined } | { error: ApiError; data?: undefined }> {
  try {
    return { data: await live() }
  } catch (err: unknown) {
    if (err && typeof err === 'object' && 'status' in err) return { error: err as ApiError }
    return { error: { status: 500, data: err instanceof Error ? err.message : 'Unexpected error' } }
  }
}
