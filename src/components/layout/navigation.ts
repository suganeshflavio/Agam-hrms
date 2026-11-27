import type { Component } from 'vue'
import {
  LayoutDashboard, Users, Clock, CalendarCheck, Banknote, UserCheck, FolderKanban, BarChart3, ShieldCheck,
} from '@lucide/vue'
import type { AuthUser } from '@/types/auth'
import { REPORTS } from '@/components/reports/reportCatalog'

/** A sidebar link. +tab+ opens that tab of the page (?tab=...). */
export interface NavLink {
  name: string
  path: string
  tab?: string
  query?: Record<string, string>
  /** Custom active check (e.g. a group of reports). */
  isActive?: (query: Record<string, unknown>) => boolean
}

export interface NavGroup {
  id: string
  name: string
  icon: Component
  children: NavLink[]
}

type Can = (module: string) => boolean

/**
 * Sidebar menu, filtered by the user's access (HR Administration -> Roles &
 * Permissions, data scope, and whether the login has an employee profile).
 * Groups left with one link render as a plain link.
 */
export function buildNavigation(user: Pick<AuthUser, 'employeeId' | 'dataScope' | 'managesTeam'> | null | undefined, can: Can): NavGroup[] {
  const hasProfile = !!user?.employeeId
  const scope = user?.dataScope
  const managesTeam = !!user?.managesTeam || scope === 'team'
  const hrWide = scope === 'all'
  const when = (ok: unknown, link: NavLink) => (ok ? [link] : [])

  const groups: NavGroup[] = [
    { id: 'home', name: 'Dashboard', icon: LayoutDashboard, children: [{ name: 'Dashboard', path: '/' }] },
    {
      id: 'workforce', name: 'Workforce', icon: Users,
      children: [
        ...when(can('employees'), { name: 'Employee Directory', path: '/employees' }),
        ...when(can('employees'), { name: 'Pre-boarding', path: '/onboarding' }),
        ...when(can('employees') || managesTeam, { name: 'Probation Reviews', path: '/probation' }),
      ],
    },
    {
      id: 'time', name: 'Time & Attendance', icon: Clock,
      children: [
        ...when(hasProfile, { name: 'My Attendance', path: '/attendance', tab: 'calendar' }),
        ...when(can('attendance') && (hrWide || managesTeam), { name: 'Daily Register', path: '/attendance', tab: 'daily' }),
        ...when(hasProfile || (can('attendance') && (hrWide || managesTeam)), { name: 'Regularizations & WFH', path: '/attendance', tab: 'regularizations' }),
        ...when(can('attendance') && hrWide, { name: 'Shift Management', path: '/attendance', tab: 'shifts' }),
      ],
    },
    {
      id: 'leave', name: 'Leave', icon: CalendarCheck,
      children: (hasProfile || can('leaves'))
        ? [
            { name: 'Leave Requests', path: '/leaves', tab: 'requests' },
            { name: 'Leave Policies', path: '/leaves', tab: 'policies' },
            { name: 'Holiday Calendar', path: '/leaves', tab: 'holidays' },
            { name: 'Leave Encashment', path: '/leaves', tab: 'encashment' },
          ]
        : [],
    },
    {
      id: 'payroll', name: 'Payroll', icon: Banknote,
      children: [...when(can('payroll'), { name: 'Payroll Processing', path: '/payroll' })],
    },
    {
      id: 'workspace', name: 'My Workspace', icon: UserCheck,
      children: hasProfile
        ? [
            { name: 'Overview', path: '/self-service', tab: 'overview' },
            { name: 'My Leave', path: '/self-service', tab: 'leaves' },
            { name: 'My Payslips', path: '/self-service', tab: 'payslips' },
            { name: 'WFH & On Duty', path: '/self-service', tab: 'wfh' },
            { name: 'Resignation', path: '/self-service', tab: 'resignation' },
          ]
        : [],
    },
    {
      id: 'work', name: 'Work Management', icon: FolderKanban,
      children: [
        ...when(hasProfile, { name: 'My Tasks', path: '/todos' }),
        ...when(can('projects'), { name: 'Projects', path: '/projects' }),
      ],
    },
    {
      id: 'insights', name: 'Insights', icon: BarChart3,
      children: (can('attendance') || can('leaves') || managesTeam)
        ? [
            { name: 'Attendance Reports', path: '/reports', query: { report: 'attendance_summary' }, isActive: reportGroupIs('Attendance', true) },
            { name: 'Leave Reports', path: '/reports', query: { report: 'loss_of_pay' }, isActive: reportGroupIs('Leave') },
          ]
        : [],
    },
    {
      id: 'admin', name: 'Administration', icon: ShieldCheck,
      children: can('admin')
        ? [
            { name: 'Company Profile', path: '/admin', tab: 'company' },
            { name: 'Branches & Locations', path: '/admin', tab: 'branches' },
            { name: 'Departments', path: '/admin', tab: 'departments' },
            { name: 'Salary Grades', path: '/admin', tab: 'grades' },
            { name: 'Roles & Permissions', path: '/admin', tab: 'roles' },
            { name: 'Approval Workflows', path: '/admin', tab: 'workflows' },
          ]
        : [],
    },
  ]
  return groups.filter((g) => g.children.length > 0)
}

function reportGroupIs(group: string, isDefault = false) {
  return (query: Record<string, unknown>) => {
    const report = REPORTS.find((r) => r.name === query.report)
    return report ? report.group === group : isDefault
  }
}

export const linkTo = (l: NavLink) => ({ path: l.path, query: { ...(l.query || {}), ...(l.tab ? { tab: l.tab } : {}) } })
