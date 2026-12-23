import { describe, expect, it } from 'vitest'
import { shiftHours, shiftLabel } from '@/components/attendance/time'

describe('shift hours', () => {
  it('works out the length of a shift', () => {
    expect(shiftHours('09:00 AM', '06:00 PM')).toBe('9 hrs')
    expect(shiftHours('09:30 AM', '05:00 PM')).toBe('7h 30m')
    expect(shiftHours('10:00 PM', '06:00 AM')).toBe('8 hrs') // overnight
    expect(shiftHours('13:00', '14:00')).toBe('1 hr')
    expect(shiftHours('', '06:00 PM')).toBe('')
  })

  it('adds hours to the shift label', () => {
    expect(shiftLabel({ name: 'General', startTime: '09:00 AM', endTime: '06:00 PM' })).toBe('General (09:00 AM – 06:00 PM · 9 hrs)')
    expect(shiftLabel({ name: 'Flexible' })).toBe('Flexible')
  })
})
