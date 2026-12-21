import type { PermissionModule } from '@/composables/usePermissions'

/** A report served by GET /app/reports/:name (JSON, or CSV with format=csv). */
export interface ReportDefinition {
  name: string
  title: string
  group: 'Attendance' | 'Leave' | 'Payroll' | 'Employees' | 'Projects' | 'Exit'
  description: string
  /** month: ?month=YYYY-MM · range: ?from=&to= · none */
  filter: 'month' | 'range' | 'none'
  department?: boolean
  /** Visible with this module's view permission (managers with a team see team-scoped reports too). */
  permission: PermissionModule
  team?: boolean
}

export const REPORTS: ReportDefinition[] = [
  {
    name: 'attendance_summary', title: 'Attendance summary', group: 'Attendance', filter: 'month', department: true,
    permission: 'attendance', team: true,
    description: 'Per employee: present, late, absent, half days, WFH, on duty, leave and overtime for a month.',
  },
  {
    name: 'missing_punches', title: 'Missed check-outs', group: 'Attendance', filter: 'range', department: true,
    permission: 'attendance', team: true,
    description: 'Days with a check-in but no check-out, and whether a regularization was requested.',
  },
  {
    name: 'loss_of_pay', title: 'Loss of pay (LOP)', group: 'Leave', filter: 'month', department: true,
    permission: 'leaves', team: true,
    description: 'Employees with unpaid leave or absences in the month, with LOP and payable days.',
  },
  {
    name: 'leave_by_department', title: 'Leave by department', group: 'Leave', filter: 'range',
    permission: 'leaves', team: true,
    description: 'Approved leave days per department and leave type for a period.',
  },
  {
    name: 'resource_utilisation', title: 'Resource utilisation & bench', group: 'Projects', filter: 'none', department: true,
    permission: 'projects', team: true,
    description: 'Each employee\'s current allocation across active projects, billable share, availability and who is on the bench.',
  },
  {
    name: 'allocation_history', title: 'Allocation history', group: 'Projects', filter: 'range',
    permission: 'projects', team: true,
    description: 'Who was allocated to which project, at what percentage, and for which dates.',
  },
  {
    name: 'payroll_by_department', title: 'Payroll by department', group: 'Payroll', filter: 'month',
    permission: 'payroll',
    description: 'Gross, deductions, net pay and employer cost for each department in a processed month.',
  },
  {
    name: 'statutory_contributions', title: 'Statutory contributions', group: 'Payroll', filter: 'month',
    permission: 'payroll',
    description: 'PF, ESI, professional tax and TDS per employee for a processed month.',
  },
  {
    name: 'bank_transfer', title: 'Bank transfer statement', group: 'Payroll', filter: 'month',
    permission: 'payroll',
    description: 'Net pay with full bank details for an approved month, ready for the salary transfer. Downloads are logged.',
  },
  {
    name: 'salary_revisions', title: 'Salary revisions', group: 'Payroll', filter: 'range', department: true,
    permission: 'payroll',
    description: 'Salary changes that took effect in a period, with the amount and percentage change.',
  },
  {
    name: 'headcount', title: 'Headcount', group: 'Employees', filter: 'none', department: true,
    permission: 'employees', team: true,
    description: 'Current employees by department and designation, with probation, notice and gender split.',
  },
  {
    name: 'joiners_and_leavers', title: 'Joiners & leavers', group: 'Employees', filter: 'range', department: true,
    permission: 'employees', team: true,
    description: 'Who joined and who left the company in a period.',
  },
  {
    name: 'celebrations', title: 'Birthdays & anniversaries', group: 'Employees', filter: 'month', department: true,
    permission: 'employees', team: true,
    description: 'Birthdays and work anniversaries falling in the month.',
  },
  {
    name: 'document_expiry', title: 'Document expiry', group: 'Employees', filter: 'none',
    permission: 'employees', team: true,
    description: 'ID proofs, visas and other documents expiring in the next 60 days, or already expired.',
  },
]
