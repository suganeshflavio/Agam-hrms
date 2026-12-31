import { store } from '@/redux/store'
import { sessionRefreshed, USER_CHECKED_AT_KEY } from '@/redux/slices/authSlice'
import { hrmsApi } from '@/redux/api/hrmsApi'
import { apiRequest, setSessionHandlers, tokenStore } from '@/services/apiClient'
import type { AuthUser } from '@/types/auth'

// The signed-in user (role, permissions, data scope) is stored at login and kept
// current without polling /app/session:
// - the token refresh (about every 10 minutes while the app is in use) returns it;
// - a 403 re-reads it, in case the user's access was just changed;
// - a page load re-reads it only when the stored copy is older than STALE_AFTER_MS;
// - returning to the tab re-reads it when the stored copy is older than FOCUS_REFRESH_AFTER_MS;
// - Admin calls refreshSession() after a role change.
// A disabled account is signed out by the 401 on its next request.
const STALE_AFTER_MS = 10 * 60 * 1000
const FOCUS_REFRESH_AFTER_MS = 60 * 1000
const FORBIDDEN_REFRESH_GAP_MS = 60 * 1000
let started = false
let lastForbiddenRefresh = 0

function applyUser(user: AuthUser) {
  if (!store.getState().auth.isAuthenticated) return
  const before = JSON.stringify(store.getState().auth.user?.permissions)
  store.dispatch(sessionRefreshed(user))
  if (JSON.stringify(user.permissions) !== before) store.dispatch(hrmsApi.util.invalidateTags(['Roles']))
}

/** Re-reads the signed-in user's role and permissions from the backend. */
export async function refreshSession() {
  if (!store.getState().auth.isAuthenticated || !tokenStore.get()) return
  try {
    applyUser(await apiRequest<AuthUser>('/app/session'))
  } catch {
    // 401s sign the user out via the API client; other errors keep the current session.
  }
}

export function startSessionSync() {
  if (started || typeof window === 'undefined') return
  started = true
  setSessionHandlers({
    user: (user: AuthUser) => applyUser(user),
    forbidden: () => {
      if (Date.now() - lastForbiddenRefresh < FORBIDDEN_REFRESH_GAP_MS) return
      lastForbiddenRefresh = Date.now()
      void refreshSession()
    },
  })
  const checkedAt = () => Number(localStorage.getItem(USER_CHECKED_AT_KEY) || 0)
  if (Date.now() - checkedAt() > STALE_AFTER_MS) void refreshSession()
  // Coming back to the tab picks up company switches (payroll, encashment) and role changes made meanwhile.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && Date.now() - checkedAt() > FOCUS_REFRESH_AFTER_MS) void refreshSession()
  })
}
