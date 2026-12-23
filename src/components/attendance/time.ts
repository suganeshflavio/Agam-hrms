/** "09:30 AM" (API) -> "09:30" for <input type="time">. Returns '' when it can't parse. */
export const to24h = (value?: string) => {
  const m = /^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i.exec((value || '').trim())
  if (!m) return ''
  let h = Number(m[1])
  if (m[3]) h = (h % 12) + (m[3].toUpperCase() === 'PM' ? 12 : 0)
  return `${String(h).padStart(2, '0')}:${m[2]}`
}

/** "18:00" -> "06:00 PM" for display. */
export const to12h = (value?: string) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec((value || '').trim())
  if (!m) return value || ''
  const h = Number(m[1])
  return `${String(h % 12 || 12).padStart(2, '0')}:${m[2]} ${h >= 12 ? 'PM' : 'AM'}`
}

export const formatDay = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString('en-US', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })

/** Length of a shift, e.g. "9 hrs" or "7h 30m". Handles overnight shifts (22:00 → 06:00). '' if unparseable. */
export const shiftHours = (start?: string, end?: string) => {
  const s = to24h(start)
  const e = to24h(end)
  if (!s || !e) return ''
  const mins = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5))
  let diff = mins(e) - mins(s)
  if (diff <= 0) diff += 24 * 60
  const h = Math.floor(diff / 60)
  const m = diff % 60
  if (!m) return `${h} hr${h === 1 ? '' : 's'}`
  return h ? `${h}h ${m}m` : `${m}m`
}

/** "Morning (09:00 AM – 06:00 PM · 9 hrs)"-style label for a shift. */
export const shiftLabel = (s: { name: string; startTime?: string; endTime?: string }) => {
  if (!s.startTime) return s.name
  const hrs = shiftHours(s.startTime, s.endTime)
  return `${s.name} (${s.startTime} – ${s.endTime}${hrs ? ` · ${hrs}` : ''})`
}
