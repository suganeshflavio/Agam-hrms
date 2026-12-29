// Shared labels for the Union & Claims module.
export const RULE_TYPES = [
  'scheduled_overtime',
  'unscheduled_overtime',
  'public_holiday',
  'day_off',
  'night_shift',
  'call_out',
] as const

export const RATE_TYPES = [
  { value: 'ot', label: 'OT (Overtime)', field: 'otRate' },
  { value: 'dt', label: 'DT (Double time)', field: 'dtRate' },
  { value: 'np', label: 'NP (Night premium)', field: 'npRate' },
  { value: 'day_off', label: 'Day off', field: 'dayOffRate' },
] as const

/** "scheduled_overtime" -> "Scheduled overtime" */
export const humanize = (value?: string) => {
  const text = (value || '').replace(/_/g, ' ').trim()
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : ''
}

export const CLAIM_STATUS: Record<string, string> = {
  Pending: 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-400',
  Approved: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400',
  Rejected: 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-400',
  Cancelled: 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400',
}

export const inputCls =
  'mt-1 w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm focus:outline-hidden focus:border-[#1989d9]'
