import { store } from '@/redux/store'
import { sessionRefreshed } from '@/redux/slices/authSlice'
import { hrmsApi } from '@/redux/api/hrmsApi'
import { apiRequest, tokenStore } from '@/services/apiClient'
import { takeFromBootstrap } from '@/services/bootstrap'
import { onReturnFromIdle, shouldPoll } from '@/services/activity'
import type { AuthUser } from '@/types/auth'

const REFRESH_EVERY_MS = 5 * 60 * 1000
let started = false

let lastRefresh = 0

/** Re-reads the signed-in user's role and permissions from the backend. */
export async function refreshSession({ fromFocus = false } = {}) {
  if (!store.getState().auth.isAuthenticated || !tokenStore.get()) return
  // Window focus and tab-visible fire together when returning to the tab: one refresh is enough.
  if (fromFocus && Date.now() - lastRefresh < 5000) return
  lastRefresh = Date.now()
  try {
    // On start the session comes with the app bootstrap request.
    const user = (await takeFromBootstrap<AuthUser>('session')) ?? (await apiRequest<AuthUser>('/app/session'))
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
  // Hidden tabs and unattended screens skip the timer; they refresh on becoming
  // visible or when the user is active again.
  window.setInterval(() => {
    if (shouldPoll()) void refreshSession()
  }, REFRESH_EVERY_MS)
  onReturnFromIdle(() => void refreshSession({ fromFocus: true }))
}
