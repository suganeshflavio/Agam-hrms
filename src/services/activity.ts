// Tracks whether someone is actually using the app. Background checks (the
// notification bell, session refresh) skip their timers once the user has been
// inactive for IDLE_AFTER_MS, and catch up immediately when activity resumes,
// so a tab left open on an unattended screen stops calling the API.
const IDLE_AFTER_MS = 10 * 60 * 1000
const EVENTS = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'scroll'] as const

let lastActivity = Date.now()
let started = false
const returnListeners = new Set<() => void>()

const onActivity = () => {
  const wasIdle = isUserIdle()
  lastActivity = Date.now()
  if (wasIdle) returnListeners.forEach((fn) => fn())
}

function start() {
  if (started || typeof window === 'undefined') return
  started = true
  for (const event of EVENTS) window.addEventListener(event, onActivity, { passive: true, capture: true })
}

export function isUserIdle(): boolean {
  start()
  return Date.now() - lastActivity > IDLE_AFTER_MS
}

/** Runs +fn+ when the user becomes active again after being idle. Returns an unsubscribe function. */
export function onReturnFromIdle(fn: () => void): () => void {
  start()
  returnListeners.add(fn)
  return () => returnListeners.delete(fn)
}

/** True when a background timer should do its work: tab visible and the user is around. */
export function shouldPoll(): boolean {
  return document.visibilityState === 'visible' && !isUserIdle()
}
