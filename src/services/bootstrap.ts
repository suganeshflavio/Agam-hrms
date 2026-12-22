import { apiRequest, tokenStore } from '@/services/apiClient'
import type { AuthUser } from '@/types/auth'
import type { Branch, CompanyInfo, Department, Designation, Grade, Shift } from '@/types/hrms'

// One request on app start (GET /app/bootstrap) instead of separate session,
// company, branch, department, designation, grade, shift and unread-count calls.
// Each of those queries takes its part from here the first time it runs; later
// refetches (refresh button, after a change) go to their own endpoint as before.
// If the bootstrap call fails, every query simply falls back to its own request.
export interface Bootstrap {
  session: AuthUser
  company: CompanyInfo
  branches: Branch[]
  departments: Department[]
  designations: Designation[]
  grades: Grade[]
  shifts: Shift[]
  unreadCount: number
}
export type BootstrapPart = 'session' | 'company' | 'branches' | 'departments' | 'designations' | 'grades' | 'shifts' | 'unreadCount'

let pending: Promise<Bootstrap | null> | null = null
let forToken = ''
const used = new Set<BootstrapPart>()

/** Starts the bootstrap request (once per sign-in or page load). */
export function startBootstrap() {
  const token = tokenStore.get()
  if (!token || (pending && forToken === token)) return
  forToken = token
  used.clear()
  pending = apiRequest<Bootstrap>('/app/bootstrap').catch(() => null)
}

/**
 * The bootstrap's value for +part+ the first time it is asked for, otherwise
 * undefined (meaning: make the normal request).
 */
export async function takeFromBootstrap<T>(part: BootstrapPart): Promise<T | undefined> {
  // Only for the login it was loaded for; another user's data is never reused.
  if (!pending || used.has(part) || tokenStore.get() !== forToken) return undefined
  used.add(part)
  const boot = await pending
  return boot ? (boot[part] as T) : undefined
}

/** Forget any bootstrap data (used between tests). */
export function resetBootstrap() {
  pending = null
  forToken = ''
  used.clear()
}
