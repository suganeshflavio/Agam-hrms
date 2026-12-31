// A steady colour per department, so each team is easy to pick out on the org chart.
const PALETTE = ['#1989d9', '#10b981', '#f59e0b', '#8b5cf6', '#ef4444', '#0891b2', '#db2777', '#65a30d', '#ea580c', '#4f46e5']

export function departmentColor(name?: string): string {
  if (!name) return '#94a3b8'
  let hash = 0
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0
  return PALETTE[hash % PALETTE.length]!
}
