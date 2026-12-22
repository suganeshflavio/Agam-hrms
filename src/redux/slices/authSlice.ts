import { createSlice, type PayloadAction } from '@reduxjs/toolkit'
import type { AuthState, AuthUser } from '@/types/auth'
import { tokenStore } from '@/services/apiClient'

// A session exists only after a real login against the backend.
const getSavedUser = (): AuthUser | null => {
  try {
    const raw = localStorage.getItem('agam_auth_user')
    return raw ? (JSON.parse(raw) as AuthUser) : null
  } catch {
    return null
  }
}

// When the stored user was last confirmed by the backend (login, token refresh or /app/session).
export const USER_CHECKED_AT_KEY = 'agam_auth_user_checked_at'

const initialUser = getSavedUser()
const initialToken = tokenStore.get()

const initialState: AuthState = {
  isAuthenticated: !!initialUser && !!initialToken,
  user: initialUser,
  token: initialToken,
  loginTime: new Date().toISOString(),
  roleSimulation: false,
}

export const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    loginSuccess: (state, action: PayloadAction<{ user: AuthUser; token: string; expiresAt?: string }>) => {
      state.isAuthenticated = true
      state.user = action.payload.user
      state.token = action.payload.token
      state.loginTime = new Date().toISOString()
      localStorage.setItem('agam_auth_user', JSON.stringify(action.payload.user))
      localStorage.setItem(USER_CHECKED_AT_KEY, String(Date.now()))
      tokenStore.set(action.payload.token, action.payload.expiresAt)
    },
    // Fresh permissions from the backend (e.g. after HR edits a role).
    sessionRefreshed: (state, action: PayloadAction<AuthUser>) => {
      if (!state.isAuthenticated) return
      state.user = action.payload
      localStorage.setItem('agam_auth_user', JSON.stringify(action.payload))
      localStorage.setItem(USER_CHECKED_AT_KEY, String(Date.now()))
    },
    logout: (state) => {
      state.isAuthenticated = false
      state.user = null
      state.token = null
      localStorage.removeItem('agam_auth_user')
      localStorage.removeItem(USER_CHECKED_AT_KEY)
      tokenStore.clear()
    },
  },
})

export const { loginSuccess, sessionRefreshed, logout } = authSlice.actions
export default authSlice.reducer
