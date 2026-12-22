import { afterEach, describe, expect, it, vi } from 'vitest'
import { isUserIdle, onReturnFromIdle, shouldPoll } from '@/services/activity'

describe('idle detection for background polling', () => {
  afterEach(() => vi.useRealTimers())

  it('stops polling after 10 minutes without activity and resumes on the next interaction', () => {
    vi.useFakeTimers()
    window.dispatchEvent(new Event('keydown'))
    const back = vi.fn()
    const stop = onReturnFromIdle(back)

    expect(shouldPoll()).toBe(true)
    vi.advanceTimersByTime(9 * 60_000)
    expect(isUserIdle()).toBe(false)
    vi.advanceTimersByTime(2 * 60_000)
    expect(isUserIdle()).toBe(true)
    expect(shouldPoll()).toBe(false)

    window.dispatchEvent(new Event('pointerdown'))
    expect(back).toHaveBeenCalledTimes(1)
    expect(shouldPoll()).toBe(true)

    window.dispatchEvent(new Event('pointerdown'))
    expect(back).toHaveBeenCalledTimes(1) // only fires when returning from idle
    stop()
  })
})
