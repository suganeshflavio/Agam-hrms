import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils'
import App from '../App.vue'
import MasterDataView from '../views/MasterDataView.vue'
import router from '../router'
import { makeUser, signIn, signOut, stubBackend } from './support/backend'

// Screens render backend data only; every response here comes from the test stub.
const settle = async () => {
  for (let i = 0; i < 6; i++) {
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 0))
  }
}

const mountAt = async (path: string) => {
  await router.push(path)
  await router.isReady()
  const wrapper = mount(App, { global: { plugins: [router] } })
  await settle()
  return wrapper
}

const thisMonth = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

describe('Screens backed by the API', () => {
  let wrapper: VueWrapper | undefined

  beforeEach(() => {
    localStorage.clear()
    signOut()
  })
  afterEach(() => {
    wrapper?.unmount()
    wrapper = undefined
    vi.unstubAllGlobals()
  })

  it('renders the app shell and dashboard stats from the backend', async () => {
    stubBackend({
      'GET /app/stats': {
        totalEmployees: 42, activeEmployees: 40, presentToday: 3, onLeaveToday: 1,
        pendingLeaveRequests: 2, onboardingInProgress: 0, payrollProcessedThisMonth: 0,
      },
    })
    signIn(makeUser('Super Admin'))
    wrapper = await mountAt('/')
    expect(wrapper.text()).toContain('AGAM')
    expect(wrapper.text()).toContain('Total Headcount')
    expect(wrapper.text()).toContain('42')
  })

  it('lists employees from the backend on Employee Onboarding', async () => {
    const fetchMock = stubBackend()
    signIn(makeUser('Super Admin'))
    wrapper = await mountAt('/employees')
    expect(wrapper.text()).toContain('Employee Onboarding')
    expect(wrapper.text()).toContain('Asha')
    expect(wrapper.text()).toContain('Ravi')
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes('/api/v1/app/employees'))).toBe(true)
  })

  it('shows an empty list instead of sample people when the backend has none', async () => {
    stubBackend({ 'GET /app/employees': [] })
    signIn(makeUser('Super Admin'))
    wrapper = await mountAt('/employees')
    expect(wrapper.text()).not.toContain('Asha')
    expect(wrapper.text()).not.toMatch(/Sarah Connor|Priya Sharma|San Francisco/)
  })

  it('hides HR Administration from non-admins in the sidebar', async () => {
    stubBackend()
    signIn(makeUser('Department Manager'))
    wrapper = await mountAt('/')
    const nav = wrapper.find('nav').exists() ? wrapper.find('nav').text() : wrapper.text()
    expect(nav).not.toContain('HR Administration')
    expect(nav).toContain('Attendance & Shifts')
    expect(nav).toContain('Leave Management')
  })

  it('shows Super Admin the department-wise attendance register and shift templates', async () => {
    stubBackend({
      'GET /app/attendance/daily_register': {
        date: '2026-11-20',
        departments: [
          {
            department: 'Engineering', total: 2, present: 1, counts: { present: 1, absent: 1 },
            employees: [
              { employeeId: '11', employeeCode: 'TEST-0011', employeeName: 'Asha Rao', designation: 'Engineer', department: 'Engineering', status: 'present', checkIn: '09:02 AM' },
              { employeeId: '13', employeeCode: 'TEST-0013', employeeName: 'Kiran Das', designation: 'Engineer', department: 'Engineering', status: 'absent' },
            ],
          },
          {
            department: 'Finance', total: 1, present: 0, counts: { not_marked: 1 },
            employees: [
              { employeeId: '12', employeeCode: 'TEST-0012', employeeName: 'Ravi Kumar', designation: 'Analyst', department: 'Finance', status: 'not_marked' },
            ],
          },
        ],
      },
    })
    signIn(makeUser('Super Admin'))
    wrapper = await mountAt('/attendance')
    const text = wrapper.text()
    expect(text).toContain('Department Attendance Register')
    expect(text).toContain('Engineering')
    expect(text).toContain('1/2 present')
    expect(text).toContain('Kiran Das')
    expect(text).toContain('Not marked')
    expect(text).toContain('Shift Templates')
  })

  it('shows other roles their own attendance as a green/red calendar', async () => {
    const month = thisMonth()
    const days = Array.from({ length: 28 }, (_, i) => {
      const date = `${month}-${String(i + 1).padStart(2, '0')}`
      const status = i === 0 ? 'present' : i === 1 ? 'absent' : i === 2 ? 'weekly_off' : 'upcoming'
      return { date, status, ...(status === 'present' ? { checkIn: '09:01 AM', checkOut: '06:05 PM', workHours: 8 } : {}) }
    })
    stubBackend({
      'GET /app/attendance/calendar': { month, employeeId: '11', days, summary: { present: 1, absent: 1, weekly_off: 1, upcoming: 25 } },
    })
    signIn(makeUser('General Employee'))
    wrapper = await mountAt('/attendance')
    expect(wrapper.text()).toContain('My Attendance')
    expect(wrapper.text()).not.toContain('Shift Templates')
    expect(wrapper.findAll('[data-status="present"]')).toHaveLength(1)
    expect(wrapper.findAll('[data-status="absent"]')).toHaveLength(1)
    expect(wrapper.text()).toContain('1 day(s) marked')
  })

  it('lets an employee request regularization for a missed day', async () => {
    const month = thisMonth()
    const days = Array.from({ length: 28 }, (_, i) => ({
      date: `${month}-${String(i + 1).padStart(2, '0')}`,
      status: i === 0 ? 'absent' : 'upcoming',
    }))
    const fetchMock = stubBackend({
      'GET /app/attendance/calendar': { month, employeeId: '11', days, summary: { absent: 1 } },
      'POST /app/regularizations': { id: '1', employeeId: '11', employeeName: 'Tester', date: `${month}-01`, actualCheckIn: '', actualCheckOut: '', correctedCheckIn: '09:00 AM', correctedCheckOut: '06:00 PM', reason: 'Forgot to punch', status: 'Pending' },
    })
    signIn(makeUser('General Employee'))
    wrapper = await mountAt('/attendance')

    await wrapper.find('[data-status="absent"]').trigger('click')
    await settle()
    const open = wrapper.findAll('button').find((b) => b.text().includes('Request regularization'))
    expect(open).toBeDefined()
    await open!.trigger('click')
    await settle()
    await wrapper.find('textarea').setValue('Forgot to punch')
    await wrapper.find('form').trigger('submit')
    await settle()

    const post = fetchMock.mock.calls.find(([url, init]) => String(url).includes('/app/regularizations') && (init as RequestInit)?.method === 'POST')
    expect(post).toBeDefined()
    expect(JSON.parse(String((post![1] as RequestInit).body))).toMatchObject({ date: `${month}-01`, correctedCheckIn: '09:00', correctedCheckOut: '18:00', reason: 'Forgot to punch' })
    expect(wrapper.text()).toContain('Request sent for approval')
  })

  const postBody = (fetchMock: ReturnType<typeof stubBackend>, path: string) => {
    const call = fetchMock.mock.calls.find(([url, init]) => String(url).endsWith(path) && (init as RequestInit)?.method === 'POST')
    return call ? JSON.parse(String((call[1] as RequestInit).body)) : undefined
  }

  const radio = (w: VueWrapper, label: string) => w.findAll('[role="radio"]').find((b) => b.text().includes(label))!

  it('clocks in at the chosen work location, Office by default', async () => {
    const clockedIn = { employeeId: '11', clockedIn: true, location: 'Client location', since: '09:30 AM', doneForDay: false }
    const fetchMock = stubBackend({ 'POST /app/attendance/punch': clockedIn })
    signIn(makeUser('General Employee'))
    wrapper = await mountAt('/attendance')

    expect(radio(wrapper, 'Office').attributes('aria-checked')).toBe('true')
    expect(wrapper.findAll('[role="radio"]').map((r) => r.text())).toEqual(['Office', 'Client location'])
    await radio(wrapper, 'Client location').trigger('click')
    await wrapper.findAll('button').find((b) => b.text() === 'Clock In')!.trigger('click')
    await settle()

    expect(postBody(fetchMock, '/app/attendance/punch')).toMatchObject({ employeeId: '11', location: 'Client location' })
    expect(wrapper.text()).toContain('Clocked in at Client location')
  })

  it('closes clock-in after clocking out and points to a regularization for later work', async () => {
    const fetchMock = stubBackend({
      'GET /app/attendance/today': {
        employeeId: '11', clockedIn: false, doneForDay: true,
        office: { location: 'Office', checkIn: '09:00 AM', checkOut: '06:00 PM' },
      },
    })
    signIn(makeUser('General Employee'))
    wrapper = await mountAt('/attendance')

    expect(wrapper.findAll('[role="radio"]')).toHaveLength(0)
    const done = wrapper.findAll('button').find((b) => b.text() === 'Done for today')!
    expect(done.attributes('disabled')).toBeDefined()
    expect(wrapper.text()).toContain('Worked after clocking out? Request a regularization')

    await wrapper.findAll('button').find((b) => b.text().includes('Request regularization'))!.trigger('click')
    await settle()
    expect(router.currentRoute.value.query.regularize).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(fetchMock.mock.calls.some(([, init]) => (init as RequestInit)?.method === 'POST')).toBe(false)
  })

  it('edits an employee from Employee Onboarding without sending masked values back', async () => {
    const fetchMock = stubBackend({
      'PATCH /app/employees/11': { id: '11', employeeCode: 'TEST-0011', firstName: 'Asha', lastName: 'Menon', email: 'asha@example.test' },
    })
    signIn(makeUser('Super Admin'))
    wrapper = await mountAt('/employees')

    await wrapper.find('button[title="Edit Employee"]').trigger('click')
    await settle()
    expect(wrapper.text()).toContain('Edit Asha Rao')
    const lastName = wrapper.find('#lastName')
    expect((lastName.element as HTMLInputElement).value).toBe('Rao')
    await lastName.setValue('Menon')

    // The wizard's Review step (not the "Probation Reviews" button on the page).
    await wrapper.findAll('button').find((b) => b.text().includes('Review') && !b.text().includes('Probation'))!.trigger('click')
    await settle()
    await wrapper.findAll('button').find((b) => b.text().includes('Save changes'))!.trigger('click')
    await settle()

    const call = fetchMock.mock.calls.find(([url, init]) => String(url).endsWith('/app/employees/11') && (init as RequestInit)?.method === 'PATCH')
    expect(call).toBeDefined()
    const body = JSON.parse(String((call![1] as RequestInit).body))
    expect(body.updates).toMatchObject({ firstName: 'Asha', lastName: 'Menon', department: 'Engineering', salary: 600000 })
    expect(body.updates).not.toHaveProperty('panNumber')
    expect(body.updates).not.toHaveProperty('createLogin')
    expect(wrapper.text()).toContain('details were updated')
  })

  it('opens Probation, Documents and Exit pages from the HR Tools dropdown', async () => {
    stubBackend({})
    signIn(makeUser('Super Admin'))
    wrapper = await mountAt('/employees')
    expect(wrapper.text()).not.toContain('Document Library')

    await wrapper.findAll('button').find((b) => b.text().includes('HR Tools'))!.trigger('click')
    expect(wrapper.text()).toContain('Probation Reviews')
    expect(wrapper.text()).toContain('Exit Management')
    await wrapper.findAll('[role="menuitem"]').find((b) => b.text().includes('Document Library'))!.trigger('click')
    // The Documents page is lazy-loaded, so wait for the navigation to finish.
    await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/documents'), { timeout: 3000 })
  })

  it('does not request personal leave balances for a login without an employee profile', async () => {
    const fetchMock = stubBackend({})
    signIn(makeUser('Super Admin', { employeeId: undefined }))
    wrapper = await mountAt('/leaves')
    const urls = fetchMock.mock.calls.map(([url]) => String(url))
    expect(urls.some((u) => u.includes('/app/leave_balances'))).toBe(false)
    // The summary cards (balances, Pending Approvals, Total Approved) are no longer on this screen.
    expect(wrapper.text()).not.toContain('Pending Approvals')
    expect(wrapper.text()).not.toContain('Total Approved')
  })

  it('keeps an unfinished onboarding as a draft after closing the wizard', async () => {
    stubBackend({})
    signIn(makeUser('Super Admin'))
    wrapper = await mountAt('/employees')
    const openWizard = async () => {
      await wrapper!.findAll('button').find((b) => b.text().includes('Add Employee'))!.trigger('click')
      await settle()
    }

    await openWizard()
    await wrapper.find('#firstName').setValue('Priya')
    await wrapper.find('#city').setValue('Chennai')
    await settle()
    const stored = Object.keys(localStorage).find((k) => k.startsWith('agam-hrms:onboard-drafts:'))
    expect(stored).toBeDefined()
    expect(localStorage.getItem(stored!)).not.toContain('accountNumber')
    const savedDrafts = () => JSON.parse(localStorage.getItem(stored!) || '[]') as unknown[]
    expect(savedDrafts()).toHaveLength(1)

    // Close with the X, then reopen: the saved draft is listed; continuing brings the details back.
    await wrapper.find('.fixed.inset-0 button').trigger('click')
    await settle()
    expect(wrapper.find('#firstName').exists()).toBe(false)
    await openWizard()
    expect(wrapper.findAll('[data-draft]')).toHaveLength(1)
    expect(wrapper.find('[data-drafts]').text()).toContain('Priya')
    await wrapper.find('[data-continue]').trigger('click')
    await settle()
    expect((wrapper.find('#firstName').element as HTMLInputElement).value).toBe('Priya')
    expect((wrapper.find('#city').element as HTMLInputElement).value).toBe('Chennai')
    expect(wrapper.text()).toContain('Continuing the draft for Priya')

    // A second employee gets its own draft alongside the first.
    await wrapper.find('.fixed.inset-0 button').trigger('click')
    await settle()
    await openWizard()
    await wrapper.find('[data-new-draft]').trigger('click')
    await settle()
    expect((wrapper.find('#firstName').element as HTMLInputElement).value).toBe('')
    await wrapper.find('#firstName').setValue('Arun')
    await settle()
    expect(savedDrafts()).toHaveLength(2)

    // Both are listed; deleting one keeps the other, and discarding a continued draft clears it.
    await wrapper.find('.fixed.inset-0 button').trigger('click')
    await settle()
    await openWizard()
    expect(wrapper.findAll('[data-draft]')).toHaveLength(2)
    await wrapper.findAll('[data-draft]').find((li) => li.text().includes('Arun'))!.findAll('button').find((b) => b.text().includes('Delete'))!.trigger('click')
    await settle()
    expect(savedDrafts()).toHaveLength(1)
    await wrapper.find('[data-continue]').trigger('click')
    await settle()
    await wrapper.findAll('button').find((b) => b.text().includes('Discard this draft'))!.trigger('click')
    await settle()
    expect((wrapper.find('#firstName').element as HTMLInputElement).value).toBe('')
    expect(savedDrafts()).toHaveLength(0)
  })

  it('applies for work from home from Attendance › Requests & Approvals', async () => {
    const fetchMock = stubBackend({
      'POST /app/remote_work': {
        id: '1', employeeId: '11', employeeName: 'Tester', fromDate: '2026-11-23', toDate: '2026-11-24', days: 2,
        reason: 'Internet installation', status: 'Pending', appliedOn: '2026-11-20', canCancel: true,
      },
    })
    signIn(makeUser('General Employee'))
    wrapper = await mountAt('/attendance?tab=approvals&sub=wfh')
    await wrapper.findAll('button').find((b) => b.text().includes('Apply Work From Home'))!.trigger('click')
    await settle()

    const form = wrapper.find('form')
    const [from, to] = form.findAll('input[type="date"]')
    await from!.setValue('2026-11-23')
    await to!.setValue('2026-11-24')
    expect(form.text()).toContain('2 weekday(s)')
    await form.find('textarea').setValue('Internet installation')
    await form.trigger('submit')
    await settle()

    expect(postBody(fetchMock, '/app/remote_work')).toEqual({ fromDate: '2026-11-23', toDate: '2026-11-24', reason: 'Internet installation', kind: 'wfh' })
    expect(wrapper.text()).toContain('shows as WFH in your attendance calendar once approved')
  })

  it('asks for the hours when work from home is for a single day', async () => {
    const fetchMock = stubBackend({
      'POST /app/remote_work': {
        id: '2', employeeId: '11', employeeName: 'Tester', fromDate: '2026-11-25', toDate: '2026-11-25', startTime: '14:00', endTime: '18:00',
        days: 1, reason: 'Plumber visit at home', status: 'Pending', appliedOn: '2026-11-20', canCancel: true,
      },
    })
    signIn(makeUser('General Employee'))
    wrapper = await mountAt('/attendance?tab=approvals&sub=wfh&date=2026-11-25')
    await settle()
    const form = wrapper.find('form')
    expect(form.find('[data-wfh-hours]').exists()).toBe(true)
    await form.find('input[aria-label="Start time"]').setValue('14:00')
    await form.find('input[aria-label="End time"]').setValue('13:00')
    await form.find('textarea').setValue('Plumber visit at home')
    await form.trigger('submit')
    await settle()
    expect(form.text()).toContain('End time must be after the start time')

    await form.find('input[aria-label="End time"]').setValue('18:00')
    await form.trigger('submit')
    await settle()
    expect(postBody(fetchMock, '/app/remote_work')).toMatchObject({ fromDate: '2026-11-25', toDate: '2026-11-25', startTime: '14:00', endTime: '18:00' })
  })

  it('shows approved work-from-home days as WFH in the calendar', async () => {
    const month = thisMonth()
    const days = Array.from({ length: 28 }, (_, i) => ({
      date: `${month}-${String(i + 1).padStart(2, '0')}`,
      status: i === 0 ? 'wfh' : i === 1 ? 'upcoming' : 'upcoming',
      ...(i === 1 ? { wfhPending: true } : {}),
    }))
    stubBackend({ 'GET /app/attendance/calendar': { month, employeeId: '11', days, summary: { wfh: 1, upcoming: 27 } } })
    signIn(makeUser('General Employee'))
    wrapper = await mountAt('/attendance')

    expect(wrapper.findAll('[data-status="wfh"]')).toHaveLength(1)
    expect(wrapper.find('[title="Work from home pending approval"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('Work from home')
  })

  it('lets Super Admin filter regularizations and work-from-home requests by date', async () => {
    const fetchMock = stubBackend()
    signIn(makeUser('Super Admin'))
    wrapper = await mountAt('/attendance')
    await wrapper.findAll('button').find((b) => b.text().includes('Requests & Approvals'))!.trigger('click')
    await settle()
    const dateSelect = wrapper.find('select[aria-label="Date"]')
    expect(dateSelect.findAll('option').map((o) => o.text())).toEqual(['All dates', 'Today', 'Custom'])
    await dateSelect.setValue('today')
    await settle()

    const d = new Date()
    const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    const ranged = (path: string) =>
      fetchMock.mock.calls.some(([url]) => {
        const u = new URL(String(url), 'http://localhost')
        return u.pathname.endsWith(path) && u.searchParams.get('from') === today && u.searchParams.get('to') === today
      })
    expect(ranged('/app/remote_work')).toBe(true) // Work From Home sub-tab is open first

    await wrapper.find('select[aria-label="Request type"]').setValue('regularizations')
    await settle()
    expect(ranged('/app/regularizations')).toBe(true)
  })

  it('pages long request lists 10 at a time', async () => {
    const wfh = Array.from({ length: 23 }, (_, i) => ({
      id: String(i + 1), employeeId: '12', employeeName: `Person ${i + 1}`, fromDate: '2026-11-23', toDate: '2026-11-23',
      days: 1, reason: 'Working from home', status: 'Approved', appliedOn: '2026-11-20',
    }))
    stubBackend({ 'GET /app/remote_work': wfh })
    signIn(makeUser('Super Admin'))
    wrapper = await mountAt('/attendance')
    await wrapper.findAll('button').find((b) => b.text().includes('Requests & Approvals'))!.trigger('click')
    await settle()
    await wrapper.findAll('button').find((b) => b.text() === 'All')!.trigger('click')
    await settle()

    expect(wrapper.text()).toContain('Showing 1–10 of 23')
    await wrapper.findAll('button').find((b) => b.text().includes('Next'))!.trigger('click')
    await settle()
    expect(wrapper.text()).toContain('Showing 11–20 of 23')
    await wrapper.findAll('button').find((b) => b.text() === '3')!.trigger('click')
    await settle()
    expect(wrapper.text()).toContain('Showing 21–23 of 23')
  })

  it('shows month summary cards, an encouragement message and quick actions on the calendar', async () => {
    const month = thisMonth()
    const days = Array.from({ length: 28 }, (_, i) => ({
      date: `${month}-${String(i + 1).padStart(2, '0')}`,
      status: i < 9 ? 'present' : i === 9 ? 'wfh' : 'upcoming',
    }))
    stubBackend({
      'GET /app/attendance/calendar': { month, employeeId: '11', days, summary: { present: 9, wfh: 1, upcoming: 18 } },
    })
    signIn(makeUser('General Employee'))
    wrapper = await mountAt('/attendance')

    expect(wrapper.text()).toContain('10 / 10') // days present incl. WFH, out of working days so far
    expect(wrapper.text()).toContain('Great job!')
    expect(wrapper.text()).toContain('100% attendance this month')

    await wrapper.findAll('button').find((b) => b.text().includes('Apply work from home'))!.trigger('click')
    await settle()
    expect(router.currentRoute.value.path).toBe('/attendance')
    expect(router.currentRoute.value.query.sub).toBe('wfh')
    expect(wrapper.text()).toContain('Apply Work From Home')
  })

  const todo = (over: Record<string, unknown> = {}) => ({
    id: '1', title: 'Prepare attendance report', description: '', status: 'To do', priority: 'High', dueDate: '2026-11-01',
    overdue: true, assigneeId: '11', assigneeName: 'Tester', createdById: '1', createdByName: 'Manager One', createdByMe: false,
    createdAt: '2026-11-20T10:00:00Z', canEdit: false, canDelete: false, canChangeStatus: true, ...over,
  })
  const project = (over: Record<string, unknown> = {}) => ({
    id: '7', name: 'Payroll Revamp', code: 'PAYROLL_REVAMP', clientName: 'Agam', description: '', status: 'Active',
    startDate: '2026-11-01', endDate: '2026-12-31', managerId: '12', managerName: 'Ravi Kumar',
    members: [{ employeeId: '11', name: 'Asha Rao', role: 'Developer' }],
    taskCounts: { todo: 1, inProgress: 0, done: 1 }, progress: 50, canManage: false, ...over,
  })

  it('gives Super Admin a board of non-project tasks, filtered by person', async () => {
    const fetchMock = stubBackend({
      'GET /app/projects': [project()],
      'GET /app/todos': [
        todo({ projectId: undefined, projectName: undefined }),
        todo({ id: '3', title: 'Renew passport', assigneeId: '14', assigneeName: 'Guna Sekar', status: 'In progress', overdue: false }),
      ],
    })
    signIn(makeUser('Super Admin'))
    wrapper = await mountAt('/projects')
    const card = wrapper.find('[data-general-tasks]')
    expect(card.text()).toContain('Non-project tasks')
    expect(card.text()).toContain('2 open of 2')
    await card.trigger('click')
    await settle()

    expect(router.currentRoute.value.path).toBe('/projects/general-tasks')
    expect(fetchMock.mock.calls.some(([url]) => new URL(String(url), 'http://localhost').searchParams.get('view') === 'general')).toBe(true)
    expect(wrapper.find('[data-column="To do"]').text()).toContain('Prepare attendance report')
    expect(wrapper.find('[data-column="In progress"]').text()).toContain('Renew passport')

    await wrapper.find('select[aria-label="Person"]').setValue('14')
    await settle()
    expect(wrapper.text()).not.toContain('Prepare attendance report')
    expect(wrapper.text()).toContain('Renew passport')
  })

  it('hides the non-project tasks board from employees', async () => {
    stubBackend({ 'GET /app/projects': [project()] })
    signIn(makeUser('General Employee', {}, { projects: { view: true } }))
    wrapper = await mountAt('/projects')
    expect(wrapper.find('[data-general-tasks]').exists()).toBe(false)
  })

  it('shows My Tasks as one board, filtered by project', async () => {
    const fetchMock = stubBackend({
      'GET /app/projects': [project()],
      'GET /app/todos': [
        todo(),
        todo({ id: '2', title: 'Design payslip PDF', projectId: '7', projectName: 'Payroll Revamp', status: 'In progress', overdue: false }),
      ],
      'PATCH /app/todos/1': todo({ status: 'Done', overdue: false }),
    })
    signIn(makeUser('General Employee'))
    wrapper = await mountAt('/todos')

    const nav = wrapper.find('nav').exists() ? wrapper.find('nav').text() : wrapper.text()
    expect(nav).toContain('Projects & Tasks') // one menu entry; employees land on My Tasks
    expect(wrapper.find('nav a[href="/todos"]').exists()).toBe(true)
    expect(wrapper.text()).not.toContain('Assigned by me')
    expect(wrapper.text()).not.toContain('Personal')

    // Board: a todo in "To do", project task in "In progress"
    expect(wrapper.find('[data-column="To do"]').text()).toContain('Prepare attendance report')
    expect(wrapper.find('[data-column="In progress"]').text()).toContain('Design payslip PDF')
    expect(wrapper.text()).toContain('1 overdue')

    // Filter to the project
    await wrapper.findAll('button').find((b) => b.text().includes('Payroll Revamp') && b.text().includes('tasks ·'))!.trigger('click')
    await settle()
    expect(wrapper.findAll('[data-task]')).toHaveLength(1)
    expect(wrapper.text()).toContain('Open full project board')

    // Back to all, open the first todo and mark it done
    await wrapper.findAll('button').find((b) => b.text().startsWith('All'))!.trigger('click')
    await settle()
    await wrapper.find('[data-task="1"]').trigger('click')
    await settle()
    await wrapper.find('[role="dialog"]').findAll('button').find((b) => b.text() === 'Done')!.trigger('click')
    await settle()
    const call = fetchMock.mock.calls.find(([url, init]) => String(url).endsWith('/app/todos/1') && (init as RequestInit)?.method === 'PATCH')
    expect(JSON.parse(String((call![1] as RequestInit).body))).toEqual({ updates: { status: 'Done' } })
  })

  it('shows approval and task notifications in the bell and opens them', async () => {
    const fetchMock = stubBackend({
      'GET /app/projects': [],
      'GET /app/todos': [],
      'GET /notifications/unread_count': { unread_count: 2 },
      'GET /notifications': [
        { id: 31, category: 'approval_requested', title: 'Approval required: WFH 2–3 Dec', body: 'Asha Rao submitted it for your approval.', data: {}, record_type: 'RemoteWorkRequest', record_id: 4, read: false, read_at: null, created_at: new Date().toISOString() },
        { id: 30, category: 'todo', title: 'New task: Write tests', body: 'From Ravi Kumar', data: { project_id: '7' }, record_type: 'Todo', record_id: 9, read: false, read_at: null, created_at: new Date().toISOString() },
      ],
      'PATCH /notifications/30/read': { id: 30, read: true },
    })
    signIn(makeUser('General Employee'))
    wrapper = await mountAt('/todos')

    expect(wrapper.find('[data-unread]').text()).toBe('2')
    await wrapper.find('button[aria-label="Notifications"]').trigger('click')
    await settle()
    expect(wrapper.text()).toContain('Approval required: WFH 2–3 Dec')
    expect(wrapper.text()).toContain('2 new')

    await wrapper.find('[data-notification="30"]').trigger('click')
    await settle()
    expect(fetchMock.mock.calls.some(([url, init]) => String(url).endsWith('/notifications/30/read') && (init as RequestInit)?.method === 'PATCH')).toBe(true)
    expect(router.currentRoute.value.path).toBe('/todos')
  })

  it('lists projects and adds a task on the project board', async () => {
    const fetchMock = stubBackend({
      'GET /app/projects': [project()],
      'GET /app/projects/7': project(),
      'GET /app/todos': [todo({ id: '5', title: 'Design payslip PDF', projectId: '7', projectName: 'Payroll Revamp', status: 'In progress' })],
      'POST /app/todos': todo({ id: '6', title: 'Write tests', projectId: '7' }),
    })
    signIn(makeUser('General Employee'))
    wrapper = await mountAt('/projects')
    expect(wrapper.text()).toContain('Payroll Revamp')
    expect(wrapper.text()).toContain('1 of 2 tasks done')
    expect(wrapper.text()).not.toContain('New project') // needs Projects & Tasks "Write"

    await router.push('/projects/7')
    await settle()
    expect(wrapper.text()).toContain('Task board')
    expect(wrapper.text()).toContain('Design payslip PDF')
    expect(wrapper.findAll('[data-task]')).toHaveLength(1) // compact cards; details open on click
    await wrapper.find('[data-task="5"]').trigger('click')
    await settle()
    expect(wrapper.find('[role="dialog"]').text()).toContain('Design payslip PDF')
    expect(wrapper.find('[role="dialog"]').text()).toContain('Assigned to')
    await wrapper.find('button[aria-label="Close"]').trigger('click')
    await settle()
    expect(wrapper.text()).not.toContain('Add to project') // only managers manage members

    await wrapper.findAll('button').find((b) => b.text().includes('Add task'))!.trigger('click')
    await settle()
    const form = wrapper.find('form')
    await form.find('input[type="text"]').setValue('Write tests')
    await form.trigger('submit')
    await settle()
    expect(postBody(fetchMock, '/app/todos')).toMatchObject({ title: 'Write tests', projectId: '7', status: 'To do' })
  })

  const stubStatefulTodos = (tasks: ReturnType<typeof todo>[], options: { failWith?: string } = {}) => {
    const baseFetch = stubBackend({
      'GET /app/projects': [project()],
      'GET /app/projects/7': project(),
    })
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
    const fetchMock = vi.fn<typeof fetch>(async (input, init) => {
      const path = new URL(String(input), 'http://localhost').pathname.replace(/^\/api\/v1/, '')
      const method = (init?.method || 'GET').toUpperCase()
      if (method === 'GET' && path === '/app/todos') {
        return json({ status: 'success', data: tasks.map((t) => ({ ...t })) })
      }
      const match = path.match(/^\/app\/todos\/(.+)$/)
      if (method === 'PATCH' && match) {
        if (options.failWith) return json({ status: 'error', message: options.failWith }, 403)
        const body = JSON.parse(String(init?.body || '{}'))
        const idx = tasks.findIndex((t) => t.id === match[1])
        if (idx >= 0) {
          tasks[idx] = { ...tasks[idx]!, status: body.updates.status, overdue: body.updates.status === 'Done' ? false : tasks[idx]!.overdue }
          return json({ status: 'success', data: { ...tasks[idx] } })
        }
      }
      return baseFetch(input, init)
    })
    vi.stubGlobal('fetch', fetchMock)
    return fetchMock
  }

  const dragTaskToColumn = async (taskId: string, column: string) => {
    await wrapper!.find(`[data-task="${taskId}"]`).trigger('dragstart')
    const col = wrapper!.find(`[data-column="${column}"]`)
    await col.trigger('dragenter')
    await col.trigger('dragover')
    return col
  }

  it('moves tasks between columns via drag and drop on project and My Tasks boards', async () => {
    const fetchMock = stubStatefulTodos([
      todo({ id: '5', title: 'Design payslip PDF', projectId: '7', projectName: 'Payroll Revamp', status: 'To do', canChangeStatus: true }),
      todo({ id: '6', title: 'Locked task', projectId: '7', projectName: 'Payroll Revamp', status: 'In progress', canChangeStatus: false }),
    ])

    signIn(makeUser('General Employee'))
    wrapper = await mountAt('/projects/7')

    // Read-only card is not draggable; movable card shows drag handle
    expect(wrapper.find('[data-task="6"]').attributes('draggable')).toBe('false')
    expect(wrapper.find('[data-task="6"] [data-drag-handle]').exists()).toBe(false)
    expect(wrapper.find('[data-task="5"]').attributes('draggable')).toBe('true')
    expect(wrapper.find('[data-task="5"] [data-drag-handle]').exists()).toBe(true)

    // Drag task 5 from To do -> Done
    const doneCol = await dragTaskToColumn('5', 'Done')
    expect(doneCol.text()).toContain('Drop to move to Done')
    await doneCol.trigger('drop')
    // Optimistically moved before settle completes
    expect(wrapper.find('[data-column="Done"]').text()).toContain('Design payslip PDF')
    await settle()

    const patchCalls = () =>
      fetchMock.mock.calls.filter(([url, init]) => String(url).includes('/app/todos/') && (init as RequestInit)?.method === 'PATCH')
    expect(patchCalls()).toHaveLength(1)
    expect(JSON.parse(String((patchCalls()[0]![1] as RequestInit).body))).toEqual({ updates: { status: 'Done' } })
    expect(wrapper.text()).toContain('Moved to Done')
    expect(wrapper.find('[data-column="Done"]').text()).toContain('Design payslip PDF')

    // Dropping onto the same column or dragging a locked task does not trigger a PATCH
    const sameCol = await dragTaskToColumn('5', 'Done')
    expect(sameCol.text()).not.toContain('Drop to move to Done')
    await sameCol.trigger('drop')
    const lockedDrop = await dragTaskToColumn('6', 'Done')
    await lockedDrop.trigger('drop')
    await settle()
    expect(patchCalls()).toHaveLength(1)

    // Works on My Tasks (/todos) as well: move task 5 back to In progress via drag, then To do via touch handle
    await router.push('/todos')
    await settle()
    const inProgressCol = await dragTaskToColumn('5', 'In progress')
    await inProgressCol.trigger('drop')
    await settle()
    expect(patchCalls()).toHaveLength(2)
    expect(JSON.parse(String((patchCalls()[1]![1] as RequestInit).body))).toEqual({ updates: { status: 'In progress' } })
    expect(wrapper.find('[data-column="In progress"]').text()).toContain('Design payslip PDF')

    const prevElementFromPoint = document.elementFromPoint
    document.elementFromPoint = () => wrapper!.find('[data-column="To do"]').element
    try {
      const handle = wrapper!.find('[data-task="5"] [data-drag-handle]')
      await handle.trigger('touchstart', { touches: [{ clientX: 10, clientY: 10 }] })
      await handle.trigger('touchmove', { touches: [{ clientX: 50, clientY: 10 }] })
      await handle.trigger('touchend')
      await settle()
    } finally {
      document.elementFromPoint = prevElementFromPoint
    }
    expect(patchCalls()).toHaveLength(3)
    expect(JSON.parse(String((patchCalls()[2]![1] as RequestInit).body))).toEqual({ updates: { status: 'To do' } })
    expect(wrapper.find('[data-column="To do"]').text()).toContain('Design payslip PDF')
  })

  it('reverts a dragged task and shows an error when updating status fails', async () => {
    stubStatefulTodos([todo()], { failWith: 'Permission denied' })

    signIn(makeUser('General Employee'))
    wrapper = await mountAt('/todos')
    expect(wrapper.find('[data-column="To do"]').text()).toContain('Prepare attendance report')

    const doneCol = await dragTaskToColumn('1', 'Done')
    await doneCol.trigger('drop')
    // Optimistically moved while request is in flight
    expect(wrapper.find('[data-column="Done"]').text()).toContain('Prepare attendance report')

    await settle()
    expect(wrapper.find('[data-column="To do"]').text()).toContain('Prepare attendance report')
    expect(wrapper.find('[data-column="Done"]').text()).not.toContain('Prepare attendance report')
    expect(wrapper.find('[role="alert"]').text()).toContain('Permission denied')
  })

  it('uses an in-UI dialog instead of browser confirm when removing members, tasks, or projects', async () => {
    const confirmSpy = vi.spyOn(window, 'confirm')
    try {
      const fetchMock = stubBackend({
        'GET /app/projects': [project({ canManage: true })],
        'GET /app/projects/7': project({ canManage: true }),
        'GET /app/todos': [todo({ id: '5', title: 'Design payslip PDF', projectId: '7', projectName: 'Payroll Revamp', canEdit: true })],
        'DELETE /app/projects/7/members/11': project({ canManage: true, members: [] }),
        'DELETE /app/todos/5': true,
        'DELETE /app/projects/7': true,
      })
      signIn(makeUser('Super Admin'))
      wrapper = await mountAt('/projects/7')

      // 1. Remove member: opens in-UI alertdialog; Cancel keeps member; Confirm removes them
      await wrapper.find('button[title="Remove from project"]').trigger('click')
      await settle()
      expect(confirmSpy).not.toHaveBeenCalled()
      expect(wrapper.find('[role="alertdialog"]').text()).toContain('Remove Asha Rao from the project?')
      await wrapper.find('[role="alertdialog"]').findAll('button').find((b) => b.text().trim() === 'Cancel')!.trigger('click')
      await settle()
      expect(wrapper.find('[role="alertdialog"]').exists()).toBe(false)
      expect(fetchMock.mock.calls.some(([url, init]) => String(url).endsWith('/members/11') && (init as RequestInit)?.method === 'DELETE')).toBe(false)

      await wrapper.find('button[title="Remove from project"]').trigger('click')
      await settle()
      await wrapper.find('[role="alertdialog"]').findAll('button').find((b) => b.text().includes('Remove member'))!.trigger('click')
      await settle()
      expect(fetchMock.mock.calls.some(([url, init]) => String(url).endsWith('/app/projects/7/members/11') && (init as RequestInit)?.method === 'DELETE')).toBe(true)
      expect(wrapper.text()).toContain('Asha Rao removed from project')

      // 2. Delete task inside TaskDetailModal: uses in-UI alertdialog
      await wrapper.find('[data-task="5"]').trigger('click')
      await settle()
      await wrapper.find('[role="dialog"]').findAll('button').find((b) => b.text().trim() === 'Delete')!.trigger('click')
      await settle()
      expect(confirmSpy).not.toHaveBeenCalled()
      expect(wrapper.find('[role="alertdialog"]').text()).toContain('Delete "Design payslip PDF"?')
      await wrapper.find('[role="alertdialog"]').findAll('button').find((b) => b.text().includes('Delete task'))!.trigger('click')
      await settle()
      expect(fetchMock.mock.calls.some(([url, init]) => String(url).endsWith('/app/todos/5') && (init as RequestInit)?.method === 'DELETE')).toBe(true)

      // 3. Delete project: uses in-UI alertdialog
      await wrapper.findAll('button').find((b) => b.text().trim() === 'Delete')!.trigger('click')
      await settle()
      expect(confirmSpy).not.toHaveBeenCalled()
      expect(wrapper.find('[role="alertdialog"]').text()).toContain('Delete the project "Payroll Revamp" and all its tasks?')
      await wrapper.find('[role="alertdialog"]').findAll('button').find((b) => b.text().includes('Delete project'))!.trigger('click')
      await settle()
      expect(fetchMock.mock.calls.some(([url, init]) => String(url).endsWith('/app/projects/7') && (init as RequestInit)?.method === 'DELETE')).toBe(true)
      expect(router.currentRoute.value.path).toBe('/projects')
    } finally {
      confirmSpy.mockRestore()
    }
  })

  it('sets a leave policy quota per salary grade', async () => {
    const fetchMock = stubBackend({
      'GET /app/grades': [{ id: '1', name: 'L1 Junior', level: 1 }, { id: '2', name: 'L2 Senior', level: 2 }],
      'GET /app/leave_policies': [{ id: '9', name: 'Sick', totalAllowedPerYear: 10, accrualFrequency: 'Yearly', carryForwardAllowed: false,
                                    maxCarryForwardDays: 0, paid: true, gradeQuotas: [{ gradeId: '1', grade: 'L1 Junior', quota: 12 }] }],
      'PATCH /app/leave_policies/9': { id: '9', name: 'Sick', totalAllowedPerYear: 10 },
    })
    signIn(makeUser('Super Admin'))
    wrapper = await mountAt('/leaves')
    await wrapper.find('select[aria-label="Leave section"]').setValue('policies')
    await settle()
    expect(wrapper.text()).toContain('L1 Junior: 12 days')

    const edit = wrapper.findAll('button').find((b) => b.attributes('title')?.includes('Edit') || b.text().trim() === 'Edit')
    await edit!.trigger('click')
    await settle()
    await wrapper.find('input[aria-label="L2 Senior days per year"]').setValue('15')
    await wrapper.findAll('button').find((b) => /save|update/i.test(b.text()) && !b.text().includes('Policies'))!.trigger('click')
    await settle()

    const call = fetchMock.mock.calls.find(([url, init]) => String(url).endsWith('/app/leave_policies/9') && (init as RequestInit)?.method === 'PATCH')
    expect(call).toBeDefined()
    expect(JSON.parse(String((call![1] as RequestInit).body)).updates.gradeQuotas).toEqual([
      { gradeId: '1', quota: 12 }, { gradeId: '2', quota: 15 },
    ])
  })

  it('asks for confirmation before submitting a resignation', async () => {
    const fetchMock = stubBackend({
      'POST /app/resignations': { id: '1', employeeId: '11', employeeName: 'Tester', employeeCode: 'T-1', department: 'Eng', designation: 'Dev', submittedOn: '2026-11-20', proposedLastDay: '2026-12-20', noticeDays: 30, reason: 'Moving cities', status: 'Pending', canWithdraw: true },
    })
    signIn(makeUser('General Employee'))
    wrapper = await mountAt('/resignation')
    expect(wrapper.text()).toContain('notice period: 30 days')

    const form = wrapper.find('form')
    await form.find('textarea').setValue('Moving cities')
    await form.trigger('submit')
    await settle()
    expect(wrapper.text()).toContain('Type RESIGN to confirm')
    expect(postBody(fetchMock, '/app/resignations')).toBeUndefined()

    await form.find('input[placeholder="RESIGN"]').setValue('resign')
    await form.trigger('submit')
    await settle()
    expect(postBody(fetchMock, '/app/resignations')).toMatchObject({ reason: 'Moving cities' })
  })

  it('shows leave policy and holiday management only to admins', async () => {
    stubBackend()
    signIn(makeUser('Super Admin'))
    wrapper = await mountAt('/leaves')
    for (const value of ['policies', 'holidays']) {
      const section = wrapper.find('select[aria-label="Leave section"]')
      expect(section.find(`option[value="${value}"]`).exists(), value).toBe(true)
      await section.setValue(value)
      await settle()
    }
    expect(wrapper.text()).toContain('Add Holiday')
    wrapper.unmount()

    signOut()
    stubBackend()
    signIn(makeUser('General Employee'))
    wrapper = await mountAt('/leaves')
    expect(wrapper.text()).not.toContain('Add Leave Policy')
    expect(wrapper.text()).not.toContain('Add Holiday')
  })

  it('requires in-UI confirmation before approve or reject actions across the app', async () => {
    const confirmSpy = vi.spyOn(window, 'confirm')
    try {
      const fetchMock = stubBackend({
        'GET /app/leave_requests': [
          {
            id: '41', employeeId: '12', employeeName: 'Ravi Kumar', department: 'Finance',
            leaveType: 'Casual', startDate: '2026-12-10', endDate: '2026-12-10', daysCount: 1,
            reason: 'Personal', status: 'Pending', appliedOn: '2026-12-01', canAct: true,
          },
        ],
        'PATCH /app/leave_requests/41': { id: '41', status: 'Approved' },
        'GET /app/remote_work': [
          {
            id: '51', employeeId: '12', employeeName: 'Ravi Kumar', fromDate: '2026-12-12', toDate: '2026-12-12',
            days: 1, reason: 'Home setup', status: 'Pending', appliedOn: '2026-12-01', canAct: true,
          },
        ],
        'PATCH /app/remote_work/51': { id: '51', status: 'Rejected' },
        'GET /app/regularizations': [
          {
            id: '61', employeeId: '12', employeeName: 'Ravi Kumar', date: '2026-12-02',
            actualCheckIn: '', actualCheckOut: '', correctedCheckIn: '09:00 AM', correctedCheckOut: '06:00 PM',
            reason: 'Missed punch', status: 'Pending', canAct: true,
          },
        ],
        'PATCH /app/regularizations/61': { id: '61', status: 'Approved' },
        'GET /app/resignations': [
          {
            id: '71', employeeId: '12', employeeName: 'Ravi Kumar', employeeCode: 'TEST-0012', department: 'Finance',
            designation: 'Analyst', submittedOn: '2026-12-01', proposedLastDay: '2026-12-31', noticeDays: 30,
            reason: 'New role', status: 'Pending', canAct: true,
          },
        ],
        'PATCH /app/resignations/71': { id: '71', status: 'Approved' },
        'GET /app/employees': [
          {
            id: '11', employeeCode: 'TEST-0011', firstName: 'Asha', lastName: 'Rao', email: 'asha@example.test', phone: '9000000011',
            department: 'Engineering', designation: 'Engineer', grade: 'L1', branch: 'Head Office', employmentType: 'Full-time',
            status: 'Active', joiningDate: '2025-01-06', salary: 600000, hasLogin: true,
            documents: [{ id: '81', title: 'Offer Letter', category: 'Contract', uploadDate: '2025-01-01', fileSize: '120 KB', status: 'Pending', hasFile: false }],
            history: [],
          },
        ],
        'PATCH /app/employees/11/documents/81': { id: '81', title: 'Offer Letter', status: 'Rejected' },
      })
      const hasPatch = (path: string) =>
        fetchMock.mock.calls.some(([url, init]) => String(url).includes(path) && (init as RequestInit)?.method === 'PATCH')

      signIn(makeUser('Super Admin'))
      wrapper = await mountAt('/')

      // 1. Dashboard Approve leave: Cancel aborts, Confirm calls PATCH
      await wrapper.findAll('button').find((b) => b.text().trim() === 'Approve')!.trigger('click')
      await settle()
      expect(wrapper.find('[role="alertdialog"]').text()).toContain('Approve Casual leave for Ravi Kumar')
      await wrapper.find('[role="alertdialog"]').findAll('button').find((b) => b.text().trim() === 'Cancel')!.trigger('click')
      await settle()
      expect(hasPatch('/app/leave_requests/41')).toBe(false)

      await wrapper.findAll('button').find((b) => b.text().trim() === 'Approve')!.trigger('click')
      await settle()
      await wrapper.find('[role="alertdialog"]').findAll('button').find((b) => b.text().trim() === 'Approve')!.trigger('click')
      await settle()
      expect(hasPatch('/app/leave_requests/41')).toBe(true)

      // 2. Leave Management Reject leave
      await router.push('/leaves')
      await settle()
      await wrapper.find('button[title="Reject Leave"]').trigger('click')
      await settle()
      expect(wrapper.find('[role="alertdialog"]').text()).toContain('Reject Casual leave for Ravi Kumar')
      await wrapper.find('[role="alertdialog"]').findAll('button').find((b) => b.text().trim() === 'Cancel')!.trigger('click')
      await settle()

      // 3. Attendance Requests & Approvals (WFH Reject + Regularization Approve)
      await router.push('/attendance?tab=approvals')
      await settle()
      await wrapper.findAll('button').find((b) => b.text().trim() === 'Reject')!.trigger('click')
      await settle()
      expect(wrapper.find('[role="alertdialog"]').text()).toContain('Reject work-from-home request for Ravi Kumar')
      // A reason is required before rejecting, and it is sent as remarks.
      const rejectBtn = () => wrapper!.find('[role="alertdialog"]').findAll('button').find((b) => b.text().trim() === 'Reject')!
      expect(rejectBtn().attributes('disabled')).toBeDefined()
      await wrapper.find('[role="alertdialog"] textarea').setValue('Client visit planned that day')
      await rejectBtn().trigger('click')
      await settle()
      expect(hasPatch('/app/remote_work/51')).toBe(true)
      const wfhPatch = fetchMock.mock.calls.find(([url, init]) => String(url).includes('/app/remote_work/51') && (init as RequestInit)?.method === 'PATCH')!
      expect(JSON.parse(String((wfhPatch[1] as RequestInit).body))).toMatchObject({ status: 'Rejected', remarks: 'Client visit planned that day' })

      await wrapper.find('select[aria-label="Request type"]').setValue('regularizations')
      await settle()
      await wrapper.findAll('button').find((b) => b.text().trim() === 'Approve')!.trigger('click')
      await settle()
      expect(wrapper.find('[role="alertdialog"]').text()).toContain('Approve attendance regularization for Ravi Kumar')
      await wrapper.find('[role="alertdialog"]').findAll('button').find((b) => b.text().trim() === 'Approve')!.trigger('click')
      await settle()
      expect(hasPatch('/app/regularizations/61')).toBe(true)

      // 4. Resignation Approve
      await router.push('/resignation')
      await settle()
      await wrapper.findAll('button').find((b) => b.text().trim() === 'Approve')!.trigger('click')
      await settle()
      expect(wrapper.find('[role="alertdialog"]').text()).toContain('Approve resignation for Ravi Kumar')
      await wrapper.find('[role="alertdialog"]').findAll('button').find((b) => b.text().trim() === 'Approve')!.trigger('click')
      await settle()
      expect(hasPatch('/app/resignations/71')).toBe(true)

      // 5. Employee Profile Document Reject
      await router.push('/employees/11')
      await settle()
      await wrapper.findAll('button').find((b) => b.text().includes('Documents'))!.trigger('click')
      await settle()
      await wrapper.find('button[title="Reject Document"]').trigger('click')
      await settle()
      expect(wrapper.find('[role="alertdialog"]').text()).toContain('Reject "Offer Letter"')
      await wrapper.find('[role="alertdialog"] textarea').setValue('Scan is blurry, upload again')
      await wrapper.find('[role="alertdialog"]').findAll('button').find((b) => b.text().trim() === 'Reject')!.trigger('click')
      await settle()
      expect(hasPatch('/app/employees/11/documents/81')).toBe(true)

      expect(confirmSpy).not.toHaveBeenCalled()
    } finally {
      confirmSpy.mockRestore()
    }
  })

  it('requires in-UI confirmation for delete actions across admin, attendance, employees, leaves, and master data', async () => {
    const confirmSpy = vi.spyOn(window, 'confirm')
    try {
      const fetchMock = stubBackend({
        'GET /app/workflows': [
          { id: 'w1', workflowName: 'Default Leave', module: 'Leave', status: 'Active', levels: [{ level: 1, approverRole: 'HR Manager', description: 'HR' }] },
        ],
        'GET /app/grades': [{ id: 'g1', name: 'L1', level: 1, minSalary: 100000, maxSalary: 200000, benefits: [] }],
        'GET /app/shifts': [{ id: 's1', name: 'Day Shift', startTime: '09:00', endTime: '18:00', graceMinutes: 10, activeDays: ['Mon'] }],
        'GET /app/leave_policies': [{ id: 'p1', name: 'Casual', totalAllowedPerYear: 12, accrualFrequency: 'Yearly', carryForwardAllowed: false, maxCarryForwardDays: 0, paid: true }],
        'GET /app/holidays': [{ id: 'h1', name: 'New Year', date: '2026-01-01', type: 'National' }],
        'GET /app/master_data': [{ id: 'm1', category: 'employment_type', code: 'FT', name: 'Full Time', isActive: true, sortOrder: 1 }],
        'DELETE /app/workflows/w1': true,
        'DELETE /app/grades/g1': true,
        'DELETE /app/departments/1': true,
        'DELETE /app/shifts/s1': true,
        'DELETE /app/employees/11': true,
        'DELETE /app/leave_policies/p1': true,
        'DELETE /app/holidays/h1': true,
        'DELETE /app/master_data/m1': true,
      })
      const hasDelete = (path: string) =>
        fetchMock.mock.calls.some(([url, init]) => String(url).endsWith(path) && (init as RequestInit)?.method === 'DELETE')

      signIn(makeUser('Super Admin'))
      wrapper = await mountAt('/employees')
      await wrapper.find('button[title="Remove Employee"]').trigger('click')
      await settle()
      expect(wrapper.find('[role="alertdialog"]').text()).toContain('Are you sure you want to delete Asha Rao?')
      await wrapper.find('[role="alertdialog"]').findAll('button').find((b) => b.text().includes('Delete employee'))!.trigger('click')
      await settle()
      expect(hasDelete('/app/employees/11')).toBe(true)

      await router.push('/attendance')
      await settle()
      await wrapper.findAll('button').find((b) => b.text().includes('Shift Templates'))!.trigger('click')
      await settle()
      await wrapper.find('button[title="Delete Shift"]').trigger('click')
      await settle()
      expect(wrapper.find('[role="alertdialog"]').text()).toContain('Day Shift')
      await wrapper.find('[role="alertdialog"]').findAll('button').find((b) => b.text().includes('Delete shift'))!.trigger('click')
      await settle()
      expect(hasDelete('/app/shifts/s1')).toBe(true)

      await router.push('/leaves')
      await settle()
      await wrapper.find('select[aria-label="Leave section"]').setValue('policies')
      await settle()
      await wrapper.find('button[title="Delete Policy"]').trigger('click')
      await settle()
      await wrapper.find('[role="alertdialog"]').findAll('button').find((b) => b.text().includes('Delete policy'))!.trigger('click')
      await settle()
      expect(hasDelete('/app/leave_policies/p1')).toBe(true)

      await wrapper.find('select[aria-label="Leave section"]').setValue('holidays')
      await settle()
      await wrapper.find('button[title="Delete Holiday"]').trigger('click')
      await settle()
      await wrapper.find('[role="alertdialog"]').findAll('button').find((b) => b.text().includes('Delete holiday'))!.trigger('click')
      await settle()
      expect(hasDelete('/app/holidays/h1')).toBe(true)

      await router.push('/admin')
      await settle()
      await wrapper.findAll('button').find((b) => b.text().includes('Grades'))!.trigger('click')
      await settle()
      await wrapper.find('button[title="Delete grade"]').trigger('click')
      await settle()
      await wrapper.find('[role="alertdialog"]').findAll('button').find((b) => b.text().includes('Delete grade'))!.trigger('click')
      await settle()
      expect(hasDelete('/app/grades/g1')).toBe(true)

      await wrapper.findAll('button').find((b) => b.text().includes('Approval Workflows'))!.trigger('click')
      await settle()
      await wrapper.find('button[title="Delete workflow"]').trigger('click')
      await settle()
      await wrapper.find('[role="alertdialog"]').findAll('button').find((b) => b.text().includes('Delete workflow'))!.trigger('click')
      await settle()
      expect(hasDelete('/app/workflows/w1')).toBe(true)

      await wrapper.findAll('button').find((b) => b.text().includes('Departments'))!.trigger('click')
      await settle()
      await wrapper.find('button[title="Delete department"]').trigger('click')
      await settle()
      await wrapper.find('[role="alertdialog"]').findAll('button').find((b) => b.text().includes('Delete department'))!.trigger('click')
      await settle()
      expect(hasDelete('/app/departments/1')).toBe(true)

      const mdmWrapper = mount(MasterDataView)
      try {
        await settle()
        await mdmWrapper.find('button[title="Delete"]').trigger('click')
        await settle()
        await mdmWrapper.find('[role="alertdialog"]').findAll('button').find((b) => b.text().includes('Delete record'))!.trigger('click')
        await settle()
        expect(hasDelete('/app/master_data/m1')).toBe(true)
      } finally {
        mdmWrapper.unmount()
      }

      expect(confirmSpy).not.toHaveBeenCalled()
    } finally {
      confirmSpy.mockRestore()
    }
  })

  it('lists probation employees and lets HR confirm one', async () => {
    const record = {
      employeeId: '7', employeeName: 'Priya Raman', employeeCode: 'AGM-007', department: 'Engineering', designation: 'Developer',
      joiningDate: '2026-06-01', probationEndDate: '2026-12-01', daysLeft: 4, reportingManagerName: 'Ravi Kumar',
      canDecide: true, canReview: true,
      reviews: [{ id: '1', outcome: 'Feedback', reviewerName: 'Ravi Kumar', rating: 4, recommendation: 'Confirm', feedback: 'Great start', createdAt: '2026-11-20T10:00:00Z' }],
    }
    const fetchMock = stubBackend({ 'GET /app/probation': [record], 'POST /app/employees/7/probation': { ...record, reviews: [] } })
    signIn(makeUser('Super Admin'))
    wrapper = await mountAt('/probation')
    expect(wrapper.text()).toContain('Priya Raman')
    expect(wrapper.text()).toContain('4 days left')
    expect(wrapper.text()).toContain('Recommends: Confirm')

    await wrapper.findAll('button').find((b) => b.text() === 'Confirm')!.trigger('click')
    await wrapper.find('form[role="dialog"]').trigger('submit')
    await settle()
    expect(postBody(fetchMock, '/app/employees/7/probation')).toMatchObject({ outcome: 'confirm' })
    expect(wrapper.text()).toContain('Priya Raman is now confirmed')
  })
  it('shows an attendance report on the Reports page', async () => {
    stubBackend({
      'GET /app/reports/attendance_summary': {
        title: 'Attendance summary Nov 2026',
        columns: [{ key: 'employeeName', label: 'Employee' }, { key: 'onDutyDays', label: 'On duty' }, { key: 'lateDays', label: 'Late days' }],
        rows: [{ employeeName: 'Asha Iyer', onDutyDays: 2, lateDays: 1 }],
      },
    })
    signIn(makeUser('Super Admin'))
    wrapper = await mountAt('/reports')
    expect(wrapper.find('[data-report="missing_punches"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('Attendance summary Nov 2026')
    expect(wrapper.text()).toContain('Asha Iyer')
    expect(wrapper.text()).toContain('On duty')
  })
  it('refreshes the data on screen from the top bar', async () => {
    const fetchMock = stubBackend({ 'GET /app/probation': [] })
    signIn(makeUser('Super Admin'))
    wrapper = await mountAt('/probation')
    const calls = () => fetchMock.mock.calls.filter(([url]) => String(url).includes('/app/probation')).length
    const before = calls()
    await wrapper.find('header [data-refresh]').trigger('click')
    await settle()
    expect(calls()).toBeGreaterThan(before)
  })
  it('lists exits and runs the full & final settlement from the detail', async () => {
    const summary = {
      id: '9', employeeId: '7', employeeName: 'Asha Iyer', employeeCode: 'AGM-007', department: 'Engineering', designation: 'Developer',
      submittedOn: '2026-11-02', lastWorkingDay: '2026-11-20', daysLeft: 5, status: 'Serving notice',
      checklistDone: 1, checklistTotal: 5, interviewDone: false,
    }
    const detail = {
      ...summary, reason: 'Relocating', requiredNoticeDays: 30, noticeWaiverDays: 0, noticeShortfallDays: 12,
      checklist: [{ id: '1', title: 'Knowledge transfer and work handover', category: 'Handover', owner: 'Reporting manager', status: 'Done', canUpdate: true }],
      letters: [], canManage: true,
    }
    const settled = {
      ...detail, settlementStatus: 'Draft',
      settlement: {
        status: 'Draft', earnings: [{ code: 'SALARY', name: 'Salary 01 Nov – 20 Nov 2026 (20 day(s))', amount: 66666.67 }],
        deductions: [{ code: 'NOTICE_RECOVERY', name: 'Notice shortfall recovery (12 day(s))', amount: 40000 }],
        totalEarnings: 66666.67, totalDeductions: 40000, netAmount: 26666.67, basis: {},
      },
    }
    const fetchMock = stubBackend({ 'GET /app/exits': [summary], 'GET /app/exits/9': detail, 'POST /app/exits/9/settlement': settled })
    signIn(makeUser('Super Admin'))
    wrapper = await mountAt('/exits')
    expect(wrapper.text()).toContain('Asha Iyer')
    expect(wrapper.text()).toContain('5 day(s) left')

    await wrapper.find('[data-exit="9"]').trigger('click')
    await settle()
    expect(wrapper.text()).toContain('Shortfall')
    await wrapper.findAll('button').find((b) => b.text() === 'Calculate settlement')!.trigger('click')
    await settle()
    expect(postBody(fetchMock, '/app/exits/9/settlement')).toMatchObject({ extraEarnings: [], extraDeductions: [] })
    expect(wrapper.text()).toContain('Settlement calculated')
  })
  it('searches the document library and saves a letter template', async () => {
    const row = {
      id: '31', title: 'Passport', category: 'ID Proof', uploadDate: '2026-11-20', fileSize: '120 KB', status: 'Verified', version: 2,
      employeeId: '7', employeeName: 'Asha Iyer', employeeCode: 'AGM-007', department: 'Engineering', uploadedBy: 'Hema HR',
    }
    const fetchMock = stubBackend({
      'GET /app/documents': { rows: [row], total: 1, page: 1, perPage: 50 },
      'GET /app/letter_templates': { templates: [], placeholders: [{ key: '{{employee_name}}', label: 'Full name' }] },
      'POST /app/letter_templates': { id: '1', name: 'Confirmation', kind: 'confirmation', title: 'Confirmation', body: 'x', active: true, updatedAt: '' },
    })
    signIn(makeUser('Super Admin'))
    wrapper = await mountAt('/documents')
    expect(wrapper.find('[data-doc="31"]').text()).toContain('Asha Iyer')
    expect(wrapper.text()).toContain('v2')

    await wrapper.findAll('button').find((b) => b.text().includes('Letter Templates'))!.trigger('click')
    await wrapper.findAll('button').find((b) => b.text().includes('New template'))!.trigger('click')
    const dialog = wrapper.find('form[aria-label="Letter template"]')
    await dialog.findAll('input')[0]!.setValue('Confirmation')
    await dialog.findAll('input')[1]!.setValue('Confirmation of Employment')
    await dialog.findAll('button').find((b) => b.text() === 'Full name')!.trigger('click')
    await dialog.trigger('submit')
    await settle()
    expect(postBody(fetchMock, '/app/letter_templates')).toMatchObject({ name: 'Confirmation', title: 'Confirmation of Employment', kind: 'confirmation' })
    expect(postBody(fetchMock, '/app/letter_templates').body).toContain('{{employee_name}}')
  })
  it('shows announcements and lets an employee acknowledge a policy', async () => {
    const policy = { id: '4', title: 'Leave Policy', category: 'HR', versionLabel: '2.0', requiresAcknowledgement: true, active: true,
      hasFile: true, updatedOn: '2026-11-20', canEdit: false }
    const fetchMock = stubBackend({
      'GET /app/announcements': [{ id: '1', title: 'Diwali celebration', body: 'Join us on Friday', category: 'Event', pinned: true,
        departmentIds: [], postedBy: 'Hema HR', postedOn: '2026-11-20', canEdit: false }],
      'GET /app/policies': [policy],
      'POST /app/policies/4/acknowledge': { ...policy, acknowledgedAt: '2026-11-30T10:00:00Z' },
    })
    signIn(makeUser('General Employee'))
    wrapper = await mountAt('/updates')
    expect(wrapper.find('[data-announcement="1"]').text()).toContain('Diwali celebration')
    expect(wrapper.text()).toContain('1 waiting for your acknowledgement')
    await wrapper.findAll('button').find((b) => b.text() === 'I have read this')!.trigger('click')
    await settle()
    expect(fetchMock.mock.calls.some(([url, init]) => String(url).endsWith('/app/policies/4/acknowledge') && (init as RequestInit).method === 'POST')).toBe(true)
    expect(wrapper.text()).toContain('You acknowledged “Leave Policy”')
  })
  it('shows HR the resignations waiting for a decision on Exit Management', async () => {
    const pending = {
      id: '12', employeeId: '7', employeeName: 'Asha Iyer', employeeCode: 'AGM-007', department: 'Engineering', designation: 'Developer',
      submittedOn: '2026-12-09', proposedLastDay: '2027-01-08', noticeDays: 30, reason: 'Moving abroad', status: 'Pending', canAct: true, canWithdraw: false,
    }
    const fetchMock = stubBackend({
      'GET /app/exits': [],
      'GET /app/resignations': [pending],
      'PATCH /app/resignations/12': { ...pending, status: 'Approved', canAct: false, lastWorkingDay: '2027-01-08' },
    })
    signIn(makeUser('Super Admin'))
    wrapper = await mountAt('/exits')
    const section = wrapper.find('[data-section="resignation-requests"]')
    expect(section.text()).toContain('Asha Iyer')
    expect(section.text()).toContain('1 waiting for your decision')
    expect(wrapper.text()).not.toContain('My Resignation')

    await section.findAll('button').find((b) => b.text().includes('Approve'))!.trigger('click')
    await settle()
    // Approvals ask for confirmation in an in-app dialog first.
    await wrapper.find('[role="alertdialog"]').findAll('button').find((b) => b.text().trim() === 'Approve')!.trigger('click')
    await settle()
    expect(fetchMock.mock.calls.some(([url, init]) => String(url).endsWith('/app/resignations/12') && (init as RequestInit).method === 'PATCH')).toBe(true)
  })
  it('hides Work From Home and Resignation when the role has self-service switched off', async () => {
    stubBackend()
    signIn(makeUser('General Employee', {}, { self_service: { view: false, create: false, edit: false } }))
    wrapper = await mountAt('/resignation')
    expect(router.currentRoute.value.path).toBe('/')
    expect(wrapper.find('nav').text()).not.toContain('Work From Home')
    expect(wrapper.find('nav').text()).not.toContain('Resignation')
  })
  it('lists resignations under Attendance → Requests & Approvals', async () => {
    const pending = {
      id: '12', employeeId: '7', employeeName: 'Asha Iyer', employeeCode: 'AGM-007', department: 'Engineering', designation: 'Developer',
      submittedOn: '2026-12-09', proposedLastDay: '2027-01-08', noticeDays: 30, reason: 'Moving abroad', status: 'Pending', canAct: true, canWithdraw: false,
    }
    stubBackend({ 'GET /app/resignations': [pending] })
    signIn(makeUser('Super Admin'))
    wrapper = await mountAt('/attendance?tab=approvals&sub=resignations')
    const type = wrapper.find('select[aria-label="Request type"]')
    expect((type.element as HTMLSelectElement).value).toBe('resignations')
    expect(type.find('option[value="resignations"]').text()).toContain('1 waiting')
    expect(wrapper.find('[data-section="approvals-resignations"]').text()).toContain('Asha Iyer')
    expect(wrapper.text()).toContain('Open Exit Management')
  })
  it('shows every payslip line, including a bonus under its own name', async () => {
    const slip = {
      id: '5', payslipNumber: 'PAY-2026-11-AGM-007', employeeId: '11', employeeName: 'Asha Rao', employeeCode: 'AGM-007', department: 'Engineering',
      designation: 'Engineer', bankAccount: 'HDFC', monthYear: 'November 2026', paidDays: 30, lossOfPayDays: 0, paymentStatus: 'Paid',
      paymentDate: '2026-12-01', downloadAccessGranted: true,
      earnings: [{ name: 'Basic', amount: 25000 }, { name: 'Conveyance', amount: 2500 }, { name: 'Diwali bonus', amount: 5000 }],
      deductions: [{ name: 'Provident Fund (Employee)', amount: 1800 }],
      breakdown: { basic: 25000, hra: 12500, specialAllowance: 10000, conveyance: 2500, otherEarnings: 5000, providentFund: 1800, professionalTax: 0,
        incomeTaxTds: 0, medicalInsurance: 0, grossEarnings: 55000, totalDeductions: 1800, netPay: 53200 },
    }
    stubBackend({ 'GET /app/payslips': [slip] })
    signIn(makeUser('Super Admin', { features: { payroll: true } }))
    wrapper = await mountAt('/payroll')
    await wrapper.findAll('button').find((b) => b.text() === 'Inspect')!.trigger('click')
    await settle()
    const lines = wrapper.find('[data-payslip-lines]')
    expect(lines.text()).toContain('Diwali bonus')
    expect(lines.text()).toContain('Conveyance')
  })
  it('shows birthdays and work anniversaries on the dashboard', async () => {
    const today = new Date()
    const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    const later = new Date(today)
    later.setDate(later.getDate() + 3)
    stubBackend({
      'GET /app/celebrations': [
        { employeeId: '7', employeeName: 'Asha Iyer', designation: 'Developer', department: 'Engineering', occasion: 'Birthday', date: iso(today), isToday: true },
        { employeeId: '8', employeeName: 'Ravi Kumar', designation: 'Lead', department: 'Engineering', occasion: 'Work anniversary', date: iso(later), isToday: false, years: 4 },
      ],
    })
    signIn(makeUser('General Employee'))
    wrapper = await mountAt('/')
    const card = wrapper.find('[data-section="celebrations"]')
    expect(card.text()).toContain('Asha Iyer')
    expect(card.text()).toContain('Birthday · today')
    expect(card.text()).toContain('4 years at the company')
  })
  it('saves a company switch in Settings › General as soon as it is flipped', async () => {
    const fetchMock = stubBackend({
      'GET /administration/company/settings': { leave: { encashment_enabled: true }, payroll: { module_enabled: false } },
      'PATCH /administration/company/settings': {},
    })
    signIn(makeUser('Super Admin'))
    wrapper = await mountAt('/settings')
    await settle()
    await wrapper.find('input[aria-label="Leave encashment"]').setValue(false)
    await settle()
    const patch = fetchMock.mock.calls.find(([url, init]) => String(url).endsWith('/administration/company/settings') && (init as RequestInit).method === 'PATCH')!
    expect(JSON.parse(String((patch[1] as RequestInit).body))).toEqual({ settings: { leave: { encashment_enabled: false } } })
    expect(wrapper.text()).toContain('Leave encashment turned off')
  })
  it('edits and deletes a branch in HR Administration', async () => {
    const branch = { id: '3', name: 'Madurai', code: 'MDU', address: '', city: 'Madurai', country: 'India', isHeadquarters: false, timezone: 'Asia/Kolkata', activeEmployees: 0 }
    const fetchMock = stubBackend({
      'GET /app/branches': [branch],
      'PATCH /app/branches/3': { ...branch, name: 'Madurai South' },
      'DELETE /app/branches/3': true,
    })
    signIn(makeUser('Super Admin'))
    wrapper = await mountAt('/admin')
    await wrapper.findAll('button').find((b) => b.text().includes('Branches & Locations'))!.trigger('click')
    await settle()

    await wrapper.find('button[aria-label="Edit Madurai"]').trigger('click')
    const name = wrapper.find('input[placeholder="e.g. London Office"]')
    expect((name.element as HTMLInputElement).value).toBe('Madurai')
    await name.setValue('Madurai South')
    await wrapper.findAll('button').find((b) => b.text() === 'Save Branch')!.trigger('click')
    await settle()
    const patch = fetchMock.mock.calls.find(([url, init]) => String(url).endsWith('/app/branches/3') && (init as RequestInit).method === 'PATCH')!
    expect(JSON.parse(String((patch[1] as RequestInit).body)).updates).toMatchObject({ name: 'Madurai South', code: 'MDU' })

    await wrapper.find('button[aria-label="Delete Madurai"]').trigger('click')
    await settle()
    await wrapper.find('[role="alertdialog"]').findAll('button').find((b) => b.text().trim() === 'Delete branch')!.trigger('click')
    await settle()
    expect(fetchMock.mock.calls.some(([url, init]) => String(url).endsWith('/app/branches/3') && (init as RequestInit).method === 'DELETE')).toBe(true)
  })
})
