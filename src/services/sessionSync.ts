import { store } from '@/redux/store'
import { sessionRefreshed } from '@/redux/slices/authSlice'
import { hrmsApi } from '@/redux/api/hrmsApi'
import { apiRequest, tokenStore } from '@/services/apiClient'
import { onReturnFromIdle, shouldPoll } from '@/services/activity'
import type { AuthUser } from '@/types/auth'

const REFRESH_EVERY_MS = 5 * 60 * 1000
let started = false
// Tab switches and window focus fire together and often; refresh at most once a minute for them.
const FOCUS_REFRESH_GAP_MS = 60 * 1000
let lastRefresh = 0

/** Re-reads the signed-in user's role and permissions from the backend. */
export async function refreshSession({ fromFocus = false } = {}) {
  if (!store.getState().auth.isAuthenticated || !tokenStore.get()) return
  if (fromFocus && Date.now() - lastRefresh < FOCUS_REFRESH_GAP_MS) return
  lastRefresh = Date.now()
  try {
    const user = await apiRequest<AuthUser>('/app/session')
    const before = JSON.stringify(store.getState().auth.user?.permissions)
    store.dispatch(sessionRefreshed(user))
    if (JSON.stringify(user.permissions) !== before) store.dispatch(hrmsApi.util.invalidateTags(['Roles']))
  } catch {
    // 401s sign the user out via the API client; other errors keep the current session.
  }
}

/** Keeps permissions current: on start, when the tab regains focus, and every few minutes. */
export function startSessionSync() {
  if (started || typeof window === 'undefined') return
  started = true
  void refreshSession()
  window.addEventListener('focus', () => void refreshSession({ fromFocus: true }))
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void refreshSession({ fromFocus: true })
  })
  // Hidden tabs and idle users skip the timer; they refresh on return instead.
  window.setInterval(() => {
    if (shouldPoll()) void refreshSession()
  }, REFRESH_EVERY_MS)
  onReturnFromIdle(() => void refreshSession({ fromFocus: true }))
}
