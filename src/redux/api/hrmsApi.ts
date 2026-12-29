import { createApi, fakeBaseQuery } from '@reduxjs/toolkit/query'
import { apiRequest, runQuery, type ApiError } from '@/services/apiClient'
import type { AppNotification } from '@/types/notifications'
import type { MasterDataItem, MasterDataCategory } from '@/types/mdm'
import type {
  CompanyInfo,
  Branch,
  Department,
  Designation,
  Grade,
  RolePermission,
  ApprovalWorkflow,
  Employee,
  EmployeeDocument,
  ProbationRecord,
  OnboardingCandidate,
  Shift,
  AttendanceRecord,
  AttendanceRegister,
  AttendanceCalendar,
  RegularizationRequest,
  RemoteWorkRequest,
  PunchState,
  Project,
  Todo,
  TodoInput,
  WorkLocation,
  Resignation,
  LeaveTypePolicy,
  Holiday,
  LeaveRequest,
  LeaveBalance,
  LeaveEncashment,
  Payslip,
  HRMSDashboardStats,
  ReportResult,
  ExitSummary,
  ExitDetail,
  ExitInterview,
  LibraryDocument,
  DocumentHistory,
  LetterTemplate,
  Announcement,
  CompanyPolicy,
  Celebration,
  TradeUnion,
  ClaimProfile,
  ClaimOptions,
  ClaimPreview,
  Claim,
  ClaimInput,
} from '@/types/hrms'

/** Every cache tag; invalidating one refetches the queries on screen that use it. */
export const API_TAGS = [
    'Stats',
    'Company',
    'Branches',
    'Departments',
    'Designations',
    'Roles',
    'Employees',
    'Onboarding',
    'Shifts',
    'Attendance',
    'Regularizations',
    'RemoteWork',
    'PunchState',
    'Projects',
    'Todos',
    'Resignations',
    'Leaves',
    'Payroll',
    'MasterData',
    'Workflows',
    'Notifications',
    'Probation',
    'Exits',
    'Documents',
    'LetterTemplates',
    'Announcements',
    'Policies',
  'Unions',
  'Claims',
] as const
export type ApiTag = (typeof API_TAGS)[number]

// Admin-only logins (no employee profile) have no personal leave, attendance or
// tasks. "My own" queries skip the request for them instead of getting a 403.
const hasOwnProfile = (api: { getState: () => unknown }) =>
  !!(api.getState() as { auth?: { user?: { employeeId?: string } | null } }).auth?.user?.employeeId
const NO_EMPLOYEE_PROFILE: ApiError = {
  status: 403,
  code: 'no_employee_profile',
  data: "Your login isn't linked to an employee profile, so there are no personal records to show.",
}

export const hrmsApi = createApi({
  reducerPath: 'hrmsApi',
  baseQuery: fakeBaseQuery(),
  tagTypes: API_TAGS,
  endpoints: (builder) => ({
    // Dashboard Stats (Release 1)
    getStats: builder.query<HRMSDashboardStats, void>({
      async queryFn() {
        return runQuery(() => apiRequest('/app/stats'))
      },
      providesTags: ['Stats', 'Employees', 'Leaves', 'Attendance', 'Onboarding', 'Payroll'],
    }),

    // ==========================================
    // 1. HR ADMINISTRATION (Release 1)
    // ==========================================
    getCompany: builder.query<CompanyInfo, void>({
      async queryFn() {
        return runQuery(() => apiRequest('/app/company'))
      },
      providesTags: ['Company'],
    }),
    updateCompany: builder.mutation<CompanyInfo, Partial<CompanyInfo>>({
      async queryFn(payload) {
        return runQuery(() => apiRequest('/app/company', { method: 'PATCH', body: payload }))
      },
      invalidatesTags: ['Company'],
    }),
    getBranches: builder.query<Branch[], void>({
      async queryFn() {
        return runQuery(() => apiRequest('/app/branches'))
      },
      providesTags: ['Branches'],
    }),
    addBranch: builder.mutation<Branch, Omit<Branch, 'id'>>({
      async queryFn(payload) {
        return runQuery(() => apiRequest('/app/branches', { method: 'POST', body: payload }))
      },
      invalidatesTags: ['Branches'],
    }),
    updateBranch: builder.mutation<Branch, { id: string; updates: Partial<Branch> }>({
      async queryFn({ id, updates }) {
        return runQuery(() => apiRequest(`/app/branches/${id}`, { method: 'PATCH', body: { updates } }))
      },
      invalidatesTags: ['Branches'],
    }),
    deleteBranch: builder.mutation<boolean, string>({
      async queryFn(id) {
        return runQuery(() => apiRequest(`/app/branches/${id}`, { method: 'DELETE' }))
      },
      invalidatesTags: ['Branches', 'Leaves'],
    }),
    getDepartments: builder.query<Department[], void>({
      async queryFn() {
        return runQuery(() => apiRequest('/app/departments'))
      },
      providesTags: ['Departments'],
    }),
    addDepartment: builder.mutation<Department, { name: string; code: string; head: string; budget: number }>({
      async queryFn(payload) {
        return runQuery(() => apiRequest('/app/departments', { method: 'POST', body: payload }))
      },
      invalidatesTags: ['Departments'],
    }),
    getDesignations: builder.query<Designation[], void>({
      async queryFn() {
        return runQuery(() => apiRequest('/app/designations'))
      },
      providesTags: ['Designations'],
    }),
    addDesignation: builder.mutation<Designation, Omit<Designation, 'id'>>({
      async queryFn(payload) {
        return runQuery(() => apiRequest('/app/designations', { method: 'POST', body: payload }))
      },
      invalidatesTags: ['Designations'],
    }),
    getGrades: builder.query<Grade[], void>({
      async queryFn() {
        return runQuery(() => apiRequest('/app/grades'))
      },
      providesTags: ['Designations'],
    }),
    addGrade: builder.mutation<Grade, Omit<Grade, 'id'>>({
      async queryFn(payload) {
        return runQuery(() => apiRequest('/app/grades', { method: 'POST', body: payload }))
      },
      invalidatesTags: ['Designations'],
    }),
    updateGrade: builder.mutation<Grade, { id: string; updates: Partial<Grade> }>({
      async queryFn({ id, updates }) {
        return runQuery(() => apiRequest(`/app/grades/${id}`, { method: 'PATCH', body: { updates } }))
      },
      invalidatesTags: ['Designations'],
    }),
    deleteGrade: builder.mutation<boolean, string>({
      async queryFn(id) {
        return runQuery(() => apiRequest(`/app/grades/${id}`, { method: 'DELETE' }))
      },
      invalidatesTags: ['Designations'],
    }),
    updateDepartment: builder.mutation<Department, { id: string; updates: Partial<Department> }>({
      async queryFn({ id, updates }) {
        return runQuery(() => apiRequest(`/app/departments/${id}`, { method: 'PATCH', body: { updates } }))
      },
      invalidatesTags: ['Departments'],
    }),
    deleteDepartment: builder.mutation<boolean, string>({
      async queryFn(id) {
        return runQuery(() => apiRequest(`/app/departments/${id}`, { method: 'DELETE' }))
      },
      invalidatesTags: ['Departments'],
    }),
    getRoles: builder.query<RolePermission[], void>({
      async queryFn() {
        return runQuery(() => apiRequest('/app/roles'))
      },
      providesTags: ['Roles'],
    }),
    updateRole: builder.mutation<RolePermission, { id: string; updates: Partial<RolePermission> }>({
      async queryFn({ id, updates }) {
        return runQuery(() => apiRequest(`/app/roles/${id}`, { method: 'PATCH', body: { updates } }))
      },
      invalidatesTags: ['Roles'],
    }),
    addRole: builder.mutation<RolePermission, Omit<RolePermission, 'id'>>({
      async queryFn(payload) {
        return runQuery(() => apiRequest('/app/roles', { method: 'POST', body: payload }))
      },
      invalidatesTags: ['Roles'],
    }),
    updateRolePermission: builder.mutation<RolePermission, { roleId: string; moduleName: string; field: 'read' | 'write' | 'delete' | 'approve'; value: boolean }>({
      async queryFn({ roleId, moduleName, field, value }) {
        return runQuery(() => apiRequest(`/app/roles/${roleId}/permission`, { method: 'PATCH', body: { moduleName, field, value } }))
      },
      invalidatesTags: ['Roles'],
    }),
    getWorkflows: builder.query<ApprovalWorkflow[], void>({
      async queryFn() {
        return runQuery(() => apiRequest('/app/workflows'))
      },
      providesTags: ['Workflows'],
    }),
    addWorkflow: builder.mutation<ApprovalWorkflow, Omit<ApprovalWorkflow, 'id'>>({
      async queryFn(payload) {
        return runQuery(() => apiRequest('/app/workflows', { method: 'POST', body: payload }))
      },
      invalidatesTags: ['Workflows'],
    }),
    updateWorkflow: builder.mutation<ApprovalWorkflow, { id: string; updates: Partial<ApprovalWorkflow> }>({
      async queryFn({ id, updates }) {
        return runQuery(() => apiRequest(`/app/workflows/${id}`, { method: 'PATCH', body: { updates } }))
      },
      invalidatesTags: ['Workflows'],
    }),
    deleteWorkflow: builder.mutation<boolean, string>({
      async queryFn(id) {
        return runQuery(() => apiRequest(`/app/workflows/${id}`, { method: 'DELETE' }))
      },
      invalidatesTags: ['Workflows'],
    }),
    addWorkflowLevel: builder.mutation<ApprovalWorkflow, { workflowId: string; level: { approverRole: string; description: string } }>({
      async queryFn({ workflowId, level }) {
        return runQuery(() => apiRequest(`/app/workflows/${workflowId}/levels`, { method: 'POST', body: { level } }))
      },
      invalidatesTags: ['Workflows'],
    }),
    updateWorkflowLevel: builder.mutation<ApprovalWorkflow, { workflowId: string; levelNumber: number; updates: { approverRole?: string; description?: string } }>({
      async queryFn({ workflowId, levelNumber, updates }) {
        return runQuery(() => apiRequest(`/app/workflows/${workflowId}/levels/${levelNumber}`, { method: 'PATCH', body: { updates } }))
      },
      invalidatesTags: ['Workflows'],
    }),
    deleteWorkflowLevel: builder.mutation<ApprovalWorkflow, { workflowId: string; levelNumber: number }>({
      async queryFn({ workflowId, levelNumber }) {
        return runQuery(() => apiRequest(`/app/workflows/${workflowId}/levels/${levelNumber}`, { method: 'DELETE' }))
      },
      invalidatesTags: ['Workflows'],
    }),

    // ==========================================
    // 2. EMPLOYEE MANAGEMENT (Release 1)
    // ==========================================
    getEmployees: builder.query<Employee[], { search?: string; department?: string; status?: string } | void>({
      async queryFn(args) {
        return runQuery(() =>
          apiRequest<Employee[]>('/app/employees', {
            query: args ? { search: args.search, department: args.department, status: args.status } : {},
          }),
        )
      },
      providesTags: ['Employees'],
    }),
    getEmployeeById: builder.query<Employee, string>({
      async queryFn(id) {
        return runQuery(() => apiRequest<Employee>(`/app/employees/${id}`))
      },
      providesTags: ['Employees'],
    }),
    addEmployee: builder.mutation<Employee, Omit<Employee, 'id'>>({
      async queryFn(payload) {
        return runQuery(() => apiRequest('/app/employees', { method: 'POST', body: payload }))
      },
      invalidatesTags: ['Employees', 'Stats'],
    }),
    updateEmployee: builder.mutation<Employee, { id: string; updates: Partial<Employee> }>({
      async queryFn({ id, updates }) {
        return runQuery(() => apiRequest(`/app/employees/${id}`, { method: 'PATCH', body: { updates } }))
      },
      invalidatesTags: ['Employees', 'Stats'],
    }),
    // Login for an employee: create one, or change its access role (Roles & Permissions).
    // role = a role id from Roles & Permissions, or 'General Employee' / 'Super Admin'.
    createEmployeeLogin: builder.mutation<Employee, { employeeId: string; role: string }>({
      async queryFn({ employeeId, role }) {
        const body = /^\d+$/.test(role) ? { loginRoleId: role } : { loginRole: role }
        return runQuery(() => apiRequest(`/app/employees/${employeeId}/account`, { method: 'POST', body }))
      },
      invalidatesTags: ['Employees'],
    }),
    updateAccessRole: builder.mutation<Employee, { employeeId: string; role: string }>({
      async queryFn({ employeeId, role }) {
        const body = /^\d+$/.test(role) ? { loginRoleId: role } : { loginRole: role }
        return runQuery(() => apiRequest(`/app/employees/${employeeId}/account/role`, { method: 'PATCH', body }))
      },
      invalidatesTags: ['Employees', 'Roles'],
    }),
    deleteEmployee: builder.mutation<boolean, string>({
      async queryFn(id) {
        return runQuery(() => apiRequest(`/app/employees/${id}`, { method: 'DELETE' }))
      },
      invalidatesTags: ['Employees', 'Stats'],
    }),
    uploadEmployeePhoto: builder.mutation<Employee, { employeeId: string; file: File }>({
      async queryFn({ employeeId, file }) {
        const body = new FormData()
        body.append('photo', file)
        return runQuery(() => apiRequest(`/app/employees/${employeeId}/photo`, { method: 'POST', body }))
      },
      invalidatesTags: ['Employees'],
    }),
    removeEmployeePhoto: builder.mutation<Employee, string>({
      async queryFn(employeeId) {
        return runQuery(() => apiRequest(`/app/employees/${employeeId}/photo`, { method: 'DELETE' }))
      },
      invalidatesTags: ['Employees'],
    }),
    getReport: builder.query<ReportResult, { name: string; params?: Record<string, string> }>({
      async queryFn({ name, params }) {
        return runQuery(() => apiRequest(`/app/reports/${name}`, { query: params }))
      },
      providesTags: ['Attendance', 'Leaves', 'Payroll', 'Employees', 'Projects'],
    }),
    getCelebrations: builder.query<Celebration[], void>({
      async queryFn() {
        return runQuery(() => apiRequest('/app/celebrations', { query: { days: 7 } }))
      },
      providesTags: ['Employees'],
    }),
    getAnnouncements: builder.query<Announcement[], void>({
      async queryFn() {
        return runQuery(() => apiRequest('/app/announcements'))
      },
      providesTags: ['Announcements'],
    }),
    saveAnnouncement: builder.mutation<Announcement, Partial<Announcement> & { notify?: boolean }>({
      async queryFn({ id, ...body }) {
        return runQuery(() => apiRequest(id ? `/app/announcements/${id}` : '/app/announcements', { method: id ? 'PATCH' : 'POST', body }))
      },
      invalidatesTags: ['Announcements'],
    }),
    deleteAnnouncement: builder.mutation<boolean, string>({
      async queryFn(id) {
        return runQuery(() => apiRequest(`/app/announcements/${id}`, { method: 'DELETE' }))
      },
      invalidatesTags: ['Announcements'],
    }),
    getPolicies: builder.query<CompanyPolicy[], void>({
      async queryFn() {
        return runQuery(() => apiRequest('/app/policies'))
      },
      providesTags: ['Policies'],
    }),
    savePolicy: builder.mutation<CompanyPolicy, { id?: string; fields: Record<string, string | boolean>; file?: File | null }>({
      async queryFn({ id, fields, file }) {
        const body = new FormData()
        Object.entries(fields).forEach(([k, v]) => body.append(k, String(v)))
        if (file) body.append('file', file)
        return runQuery(() => apiRequest(id ? `/app/policies/${id}` : '/app/policies', { method: id ? 'PATCH' : 'POST', body }))
      },
      invalidatesTags: ['Policies'],
    }),
    deletePolicy: builder.mutation<boolean, string>({
      async queryFn(id) {
        return runQuery(() => apiRequest(`/app/policies/${id}`, { method: 'DELETE' }))
      },
      invalidatesTags: ['Policies'],
    }),
    acknowledgePolicy: builder.mutation<CompanyPolicy, string>({
      async queryFn(id) {
        return runQuery(() => apiRequest(`/app/policies/${id}/acknowledge`, { method: 'POST' }))
      },
      invalidatesTags: ['Policies'],
    }),
    getDocumentLibrary: builder.query<{ rows: LibraryDocument[]; total: number; page: number; perPage: number }, Record<string, string>>({
      async queryFn(query) {
        return runQuery(() => apiRequest('/app/documents', { query }))
      },
      providesTags: ['Documents', 'Employees'],
    }),
    getDocumentHistory: builder.query<DocumentHistory, string>({
      async queryFn(id) {
        return runQuery(() => apiRequest(`/app/documents/${id}/history`))
      },
      providesTags: ['Documents'],
    }),
    uploadDocumentVersion: builder.mutation<EmployeeDocument, { id: string; file: File }>({
      async queryFn({ id, file }) {
        const body = new FormData()
        body.append('file', file)
        return runQuery(() => apiRequest(`/app/documents/${id}/versions`, { method: 'POST', body }))
      },
      invalidatesTags: ['Documents', 'Employees'],
    }),
    getLetterTemplates: builder.query<{ templates: LetterTemplate[]; placeholders: { key: string; label: string }[] }, void>({
      async queryFn() {
        return runQuery(() => apiRequest('/app/letter_templates'))
      },
      providesTags: ['LetterTemplates'],
    }),
    saveLetterTemplate: builder.mutation<LetterTemplate, Partial<LetterTemplate>>({
      async queryFn({ id, ...body }) {
        return runQuery(() => apiRequest(id ? `/app/letter_templates/${id}` : '/app/letter_templates', { method: id ? 'PATCH' : 'POST', body }))
      },
      invalidatesTags: ['LetterTemplates'],
    }),
    deleteLetterTemplate: builder.mutation<boolean, string>({
      async queryFn(id) {
        return runQuery(() => apiRequest(`/app/letter_templates/${id}`, { method: 'DELETE' }))
      },
      invalidatesTags: ['LetterTemplates'],
    }),
    generateLetter: builder.mutation<EmployeeDocument & { body?: string }, { employeeId: string; templateId: string; preview?: boolean }>({
      async queryFn({ employeeId, ...body }) {
        return runQuery(() => apiRequest(`/app/employees/${employeeId}/letters`, { method: 'POST', body }))
      },
      invalidatesTags: (_r, _e, arg) => (arg.preview ? [] : ['Documents', 'Employees']),
    }),
    getExits: builder.query<ExitSummary[], void>({
      async queryFn() {
        return runQuery(() => apiRequest('/app/exits'))
      },
      providesTags: ['Exits'],
    }),
    getExit: builder.query<ExitDetail, string>({
      async queryFn(id) {
        return runQuery(() => apiRequest(`/app/exits/${id}`))
      },
      providesTags: ['Exits'],
    }),
    updateExit: builder.mutation<ExitDetail, { id: string; noticeWaiverDays?: number; buyoutAmount?: number | null; lastWorkingDay?: string }>({
      async queryFn({ id, ...body }) {
        return runQuery(() => apiRequest(`/app/exits/${id}`, { method: 'PATCH', body }))
      },
      invalidatesTags: ['Exits', 'Employees'],
    }),
    addExitChecklistItem: builder.mutation<ExitDetail, { id: string; title: string; category?: string; owner?: string }>({
      async queryFn({ id, ...body }) {
        return runQuery(() => apiRequest(`/app/exits/${id}/checklist`, { method: 'POST', body }))
      },
      invalidatesTags: ['Exits'],
    }),
    updateExitChecklistItem: builder.mutation<ExitDetail, { id: string; itemId: string; status: 'Pending' | 'Done' | 'Not applicable'; notes?: string }>({
      async queryFn({ id, itemId, ...body }) {
        return runQuery(() => apiRequest(`/app/exits/${id}/checklist/${itemId}`, { method: 'PATCH', body }))
      },
      invalidatesTags: ['Exits'],
    }),
    saveExitInterview: builder.mutation<ExitDetail, { id: string } & ExitInterview>({
      async queryFn({ id, ...body }) {
        return runQuery(() => apiRequest(`/app/exits/${id}/interview`, { method: 'PUT', body }))
      },
      invalidatesTags: ['Exits'],
    }),
    calculateSettlement: builder.mutation<ExitDetail, { id: string; extraEarnings?: { name: string; amount: number }[]; extraDeductions?: { name: string; amount: number }[]; remarks?: string }>({
      async queryFn({ id, ...body }) {
        return runQuery(() => apiRequest(`/app/exits/${id}/settlement`, { method: 'POST', body }))
      },
      invalidatesTags: ['Exits'],
    }),
    settlementAction: builder.mutation<ExitDetail, { id: string; action: 'approve' | 'pay'; paidOn?: string }>({
      async queryFn({ id, action, paidOn }) {
        return runQuery(() => apiRequest(`/app/exits/${id}/settlement/${action}`, { method: 'POST', body: paidOn ? { paidOn } : {} }))
      },
      invalidatesTags: ['Exits'],
    }),
    issueExitLetter: builder.mutation<EmployeeDocument, { id: string; kind: 'relieving' | 'experience' }>({
      async queryFn({ id, kind }) {
        return runQuery(() => apiRequest(`/app/exits/${id}/letters`, { method: 'POST', body: { kind } }))
      },
      invalidatesTags: ['Exits', 'Employees'],
    }),
    getProbation: builder.query<ProbationRecord[], void>({
      async queryFn() {
        return runQuery(() => apiRequest('/app/probation'))
      },
      providesTags: ['Probation'],
    }),
    reviewProbation: builder.mutation<
      ProbationRecord,
      { employeeId: string; outcome: 'feedback' | 'confirm' | 'extend'; feedback?: string; rating?: number; recommendation?: 'confirm' | 'extend'; newEndDate?: string }
    >({
      async queryFn({ employeeId, ...body }) {
        return runQuery(() => apiRequest(`/app/employees/${employeeId}/probation`, { method: 'POST', body }))
      },
      invalidatesTags: ['Probation', 'Employees', 'Stats'],
    }),
    recordTransferPromotion: builder.mutation<Employee, { employeeId: string; payload: { type: 'Promotion' | 'Transfer'; newRole?: string; newDepartment?: string; newSalary?: number } }>({
      async queryFn({ employeeId, payload }) {
        return runQuery(() => apiRequest(`/app/employees/${employeeId}/movements`, { method: 'POST', body: { payload } }))
      },
      invalidatesTags: ['Employees', 'Stats'],
    }),
    addEmployeeDocument: builder.mutation<EmployeeDocument, { employeeId: string; doc: { title: string; category: EmployeeDocument['category']; fileSize: string } }>({
      async queryFn({ employeeId, doc }) {
        return runQuery(() => apiRequest(`/app/employees/${employeeId}/documents`, { method: 'POST', body: { doc } }))
      },
      invalidatesTags: ['Employees'],
    }),
    verifyEmployeeDocument: builder.mutation<EmployeeDocument, { employeeId: string; documentId: string; status: 'Verified' | 'Rejected'; remarks?: string }>({
      async queryFn({ employeeId, documentId, status, remarks }) {
        return runQuery(() => apiRequest(`/app/employees/${employeeId}/documents/${documentId}`, { method: 'PATCH', body: { status, remarks } }))
      },
      invalidatesTags: ['Employees'],
    }),

    // ==========================================
    // 3. ONBOARDING (Release 1)
    // ==========================================
    getOnboardingCandidates: builder.query<OnboardingCandidate[], void>({
      async queryFn() {
        return runQuery(() => apiRequest('/app/onboarding_candidates'))
      },
      providesTags: ['Onboarding'],
    }),
    toggleOnboardingTask: builder.mutation<OnboardingCandidate, { candidateId: string; taskId: string }>({
      async queryFn({ candidateId, taskId }) {
        return runQuery(() => apiRequest(`/app/onboarding_candidates/${candidateId}/toggle_task`, { method: 'POST', body: { taskId } }))
      },
      invalidatesTags: ['Onboarding', 'Stats'],
    }),
    addOnboardingCandidate: builder.mutation<OnboardingCandidate, { candidateName: string; email: string; jobTitle: string; department: string; joiningDate: string; assignedBuddy: string; shiftTiming?: string; assignedRole?: string; reportingManager?: string }>({
      async queryFn(payload) {
        return runQuery(() => apiRequest('/app/onboarding_candidates', { method: 'POST', body: payload }))
      },
      invalidatesTags: ['Onboarding', 'Stats'],
    }),
    convertOnboardingCandidate: builder.mutation<Employee, { candidateId: string; role?: string; grade?: string; approvalWorkflow?: string; salary?: number; shift?: string; reportingManagerName?: string; documents?: EmployeeDocument[] }>({
      async queryFn(payload) {
        return runQuery(() => apiRequest(`/app/onboarding_candidates/${payload.candidateId}/convert`, { method: 'POST', body: payload }))
      },
      invalidatesTags: ['Onboarding', 'Employees', 'Stats'],
    }),
    addOnboardingDocument: builder.mutation<OnboardingCandidate, { candidateId: string; doc: Omit<EmployeeDocument, 'id' | 'uploadDate'> }>({
      async queryFn({ candidateId, doc }) {
        return runQuery(() => apiRequest(`/app/onboarding_candidates/${candidateId}/documents`, { method: 'POST', body: { doc } }))
      },
      invalidatesTags: ['Onboarding'],
    }),

    // ==========================================
    // 4. ATTENDANCE & SHIFTS (Release 1)
    // ==========================================
    getShifts: builder.query<Shift[], void>({
      async queryFn() {
        return runQuery(() => apiRequest('/app/shifts'))
      },
      providesTags: ['Shifts'],
    }),
    addShift: builder.mutation<Shift, Omit<Shift, 'id'>>({
      async queryFn(payload) {
        return runQuery(() => apiRequest('/app/shifts', { method: 'POST', body: payload }))
      },
      invalidatesTags: ['Shifts'],
    }),
    updateShift: builder.mutation<Shift, { id: string; updates: Partial<Shift> }>({
      async queryFn({ id, updates }) {
        return runQuery(() => apiRequest(`/app/shifts/${id}`, { method: 'PATCH', body: { updates } }))
      },
      invalidatesTags: ['Shifts'],
    }),
    deleteShift: builder.mutation<boolean, string>({
      async queryFn(id) {
        return runQuery(() => apiRequest(`/app/shifts/${id}`, { method: 'DELETE' }))
      },
      invalidatesTags: ['Shifts'],
    }),
    getAttendance: builder.query<AttendanceRecord[], void>({
      async queryFn() {
        return runQuery(() => apiRequest('/app/attendance'))
      },
      providesTags: ['Attendance'],
    }),
    getAttendanceRegister: builder.query<AttendanceRegister, { date?: string; department?: string }>({
      async queryFn(args) {
        return runQuery(() => apiRequest('/app/attendance/daily_register', { query: { date: args.date, department: args.department } }))
      },
      providesTags: ['Attendance'],
    }),
    getAttendanceCalendar: builder.query<AttendanceCalendar, { month?: string; employeeId?: string }>({
      async queryFn(args, api) {
        if (!args.employeeId && !hasOwnProfile(api)) return { error: NO_EMPLOYEE_PROFILE }
        return runQuery(() => apiRequest('/app/attendance/calendar', { query: { month: args.month, employeeId: args.employeeId } }))
      },
      providesTags: ['Attendance'],
    }),
    // Clock In / Clock Out with a work location (Office by default, or Client location).
    recordAttendance: builder.mutation<PunchState, { employeeId: string; location?: WorkLocation }>({
      async queryFn({ employeeId, location }) {
        return runQuery(() => apiRequest('/app/attendance/punch', { method: 'POST', body: { employeeId, location } }))
      },
      invalidatesTags: ['Attendance', 'Stats', 'PunchState', 'RemoteWork'],
    }),
    /** Today's clock state; returns null for logins without an employee profile. */
    getPunchState: builder.query<PunchState | null, string>({
      async queryFn(employeeId, api) {
        if (!employeeId || !hasOwnProfile(api)) return { data: null }
        return runQuery(() => apiRequest('/app/attendance/today'))
      },
      providesTags: ['PunchState'],
    }),
    /** Optional { from, to } limits the list to that date range (Super Admin / HR / managers). */
    getRegularizations: builder.query<RegularizationRequest[], { from?: string; to?: string } | void>({
      async queryFn(range) {
        return runQuery(() => apiRequest('/app/regularizations', { query: range || {} }))
      },
      providesTags: ['Regularizations'],
    }),
    submitRegularization: builder.mutation<RegularizationRequest, Omit<RegularizationRequest, 'id' | 'status'>>({
      async queryFn(payload) {
        return runQuery(() => apiRequest('/app/regularizations', { method: 'POST', body: payload }))
      },
      invalidatesTags: ['Regularizations'],
    }),
    updateRegularizationStatus: builder.mutation<RegularizationRequest, { id: string; status: 'Approved' | 'Rejected'; remarks?: string }>({
      async queryFn({ id, ...body }) {
        return runQuery(() => apiRequest(`/app/regularizations/${id}`, { method: 'PATCH', body }))
      },
      invalidatesTags: ['Regularizations', 'Attendance', 'Stats'],
    }),

    // Projects (members + task board)
    getProjects: builder.query<Project[], void>({
      async queryFn() {
        return runQuery(() => apiRequest('/app/projects'))
      },
      providesTags: ['Projects'],
    }),
    getProject: builder.query<Project, string>({
      async queryFn(id) {
        return runQuery(() => apiRequest(`/app/projects/${id}`))
      },
      providesTags: ['Projects'],
    }),
    saveProject: builder.mutation<
      Project,
      { id?: string; name: string; clientName?: string; description?: string; status?: string; startDate?: string; endDate?: string;
        managerId?: string; members?: { employeeId: string; role?: string }[] }
    >({
      async queryFn({ id, ...body }) {
        return runQuery(() =>
          id ? apiRequest(`/app/projects/${id}`, { method: 'PATCH', body: { updates: body } }) : apiRequest('/app/projects', { method: 'POST', body }),
        )
      },
      invalidatesTags: ['Projects'],
    }),
    deleteProject: builder.mutation<boolean, string>({
      async queryFn(id) {
        return runQuery(() => apiRequest(`/app/projects/${id}`, { method: 'DELETE' }))
      },
      invalidatesTags: ['Projects', 'Todos'],
    }),
    addProjectMember: builder.mutation<Project, { projectId: string; employeeId: string; role?: string; allocationPercent?: number; billable?: boolean }>({
      async queryFn({ projectId, ...body }) {
        return runQuery(() => apiRequest(`/app/projects/${projectId}/members`, { method: 'POST', body }))
      },
      invalidatesTags: ['Projects'],
    }),
    updateProjectMember: builder.mutation<Project, { projectId: string; employeeId: string; allocationPercent?: number; billable?: boolean; role?: string }>({
      async queryFn({ projectId, employeeId, ...body }) {
        return runQuery(() => apiRequest(`/app/projects/${projectId}/members/${employeeId}`, { method: 'PATCH', body }))
      },
      invalidatesTags: ['Projects'],
    }),
    removeProjectMember: builder.mutation<Project, { projectId: string; employeeId: string }>({
      async queryFn({ projectId, employeeId }) {
        return runQuery(() => apiRequest(`/app/projects/${projectId}/members/${employeeId}`, { method: 'DELETE' }))
      },
      invalidatesTags: ['Projects'],
    }),

    // Todos: view "mine" (assigned to me), "team" (mine + ones I created + my projects' tasks),
    // "assigned" (I assigned to others) or "project" (a project's tasks)
    getTodos: builder.query<Todo[], { view: 'mine' | 'team' | 'assigned' | 'project' | 'general'; projectId?: string }>({
      async queryFn({ view, projectId }, api) {
        if ((view === 'mine' || view === 'team') && !hasOwnProfile(api)) return { data: [] }
        return runQuery(() => apiRequest('/app/todos', { query: { view, projectId } }))
      },
      providesTags: ['Todos'],
    }),
    addTodo: builder.mutation<Todo, TodoInput>({
      async queryFn(body) {
        return runQuery(() => apiRequest('/app/todos', { method: 'POST', body }))
      },
      invalidatesTags: ['Todos', 'Projects'],
    }),
    updateTodo: builder.mutation<Todo, { id: string; updates: TodoInput }>({
      async queryFn({ id, updates }) {
        return runQuery(() => apiRequest(`/app/todos/${id}`, { method: 'PATCH', body: { updates } }))
      },
      invalidatesTags: ['Todos', 'Projects'],
    }),
    deleteTodo: builder.mutation<boolean, string>({
      async queryFn(id) {
        return runQuery(() => apiRequest(`/app/todos/${id}`, { method: 'DELETE' }))
      },
      invalidatesTags: ['Todos', 'Projects'],
    }),

    // Work-from-home applications (approved days show as WFH in attendance)
    applyWfh: builder.mutation<RemoteWorkRequest, { fromDate: string; toDate: string; reason: string; kind?: 'wfh' | 'on_duty'; dutyLocation?: string }>({
      async queryFn(body) {
        return runQuery(() => apiRequest('/app/remote_work', { method: 'POST', body }))
      },
      invalidatesTags: ['RemoteWork', 'Attendance', 'PunchState'],
    }),
    getRemoteWork: builder.query<RemoteWorkRequest[], { from?: string; to?: string } | void>({
      async queryFn(range) {
        return runQuery(() => apiRequest('/app/remote_work', { query: range || {} }))
      },
      providesTags: ['RemoteWork'],
    }),
    decideRemoteWork: builder.mutation<RemoteWorkRequest, { id: string; status: 'Approved' | 'Rejected'; remarks?: string }>({
      async queryFn({ id, ...body }) {
        return runQuery(() => apiRequest(`/app/remote_work/${id}`, { method: 'PATCH', body }))
      },
      invalidatesTags: ['RemoteWork', 'Attendance', 'Stats', 'PunchState'],
    }),
    cancelRemoteWork: builder.mutation<RemoteWorkRequest, string>({
      async queryFn(id) {
        return runQuery(() => apiRequest(`/app/remote_work/${id}/cancel`, { method: 'POST' }))
      },
      invalidatesTags: ['RemoteWork', 'Attendance', 'PunchState'],
    }),

    // Resignation
    getResignations: builder.query<Resignation[], void>({
      async queryFn() {
        return runQuery(() => apiRequest('/app/resignations'))
      },
      providesTags: ['Resignations'],
    }),
    getResignationPolicy: builder.query<{ noticePeriodDays: number }, void>({
      async queryFn() {
        return runQuery(() => apiRequest('/app/resignations/policy'))
      },
    }),
    submitResignation: builder.mutation<Resignation, { reason: string; lastWorkingDay?: string }>({
      async queryFn(body) {
        return runQuery(() => apiRequest('/app/resignations', { method: 'POST', body }))
      },
      invalidatesTags: ['Resignations'],
    }),
    decideResignation: builder.mutation<Resignation, { id: string; status: 'Approved' | 'Rejected'; lastWorkingDay?: string; remarks?: string }>({
      async queryFn({ id, ...body }) {
        return runQuery(() => apiRequest(`/app/resignations/${id}`, { method: 'PATCH', body }))
      },
      invalidatesTags: ['Resignations', 'Exits', 'Employees', 'Stats'],
    }),
    withdrawResignation: builder.mutation<Resignation, string>({
      async queryFn(id) {
        return runQuery(() => apiRequest(`/app/resignations/${id}/withdraw`, { method: 'POST' }))
      },
      invalidatesTags: ['Resignations'],
    }),

    // ==========================================
    // 5. LEAVE & HOLIDAYS (Release 1)
    // ==========================================
    getLeaveBalances: builder.query<LeaveBalance[], string | void>({
      async queryFn(employeeId, api) {
        if (!employeeId && !hasOwnProfile(api)) return { data: [] }
        return runQuery(() => apiRequest('/app/leave_balances', { query: { employeeId: employeeId || undefined } }))
      },
      providesTags: ['Leaves'],
    }),
    getLeavePolicies: builder.query<LeaveTypePolicy[], void>({
      async queryFn() {
        return runQuery(() => apiRequest('/app/leave_policies'))
      },
      providesTags: ['Leaves'],
    }),
    addLeavePolicy: builder.mutation<LeaveTypePolicy, Omit<LeaveTypePolicy, 'id'>>({
      async queryFn(payload) {
        return runQuery(() => apiRequest('/app/leave_policies', { method: 'POST', body: payload }))
      },
      invalidatesTags: ['Leaves'],
    }),
    updateLeavePolicy: builder.mutation<LeaveTypePolicy, { id: string; updates: Partial<LeaveTypePolicy> }>({
      async queryFn({ id, updates }) {
        return runQuery(() => apiRequest(`/app/leave_policies/${id}`, { method: 'PATCH', body: { updates } }))
      },
      invalidatesTags: ['Leaves'],
    }),
    deleteLeavePolicy: builder.mutation<boolean, string>({
      async queryFn(id) {
        return runQuery(() => apiRequest(`/app/leave_policies/${id}`, { method: 'DELETE' }))
      },
      invalidatesTags: ['Leaves'],
    }),
    getHolidays: builder.query<Holiday[], void>({
      async queryFn() {
        return runQuery(() => apiRequest('/app/holidays'))
      },
      providesTags: ['Leaves'],
    }),
    addHoliday: builder.mutation<Holiday, Omit<Holiday, 'id'>>({
      async queryFn(payload) {
        return runQuery(() => apiRequest('/app/holidays', { method: 'POST', body: payload }))
      },
      invalidatesTags: ['Leaves'],
    }),
    updateHoliday: builder.mutation<Holiday, { id: string; updates: Partial<Holiday> }>({
      async queryFn({ id, updates }) {
        return runQuery(() => apiRequest(`/app/holidays/${id}`, { method: 'PATCH', body: { updates } }))
      },
      invalidatesTags: ['Leaves'],
    }),
    deleteHoliday: builder.mutation<boolean, string>({
      async queryFn(id) {
        return runQuery(() => apiRequest(`/app/holidays/${id}`, { method: 'DELETE' }))
      },
      invalidatesTags: ['Leaves'],
    }),
    getLeaveRequests: builder.query<LeaveRequest[], void>({
      async queryFn() {
        return runQuery(() => apiRequest('/app/leave_requests'))
      },
      providesTags: ['Leaves'],
    }),
    applyLeave: builder.mutation<LeaveRequest, Omit<LeaveRequest, 'id' | 'appliedOn' | 'status'> & { document?: File | null }>({
      async queryFn({ document, ...payload }) {
        // With a supporting document the request goes as multipart form data.
        if (document) {
          const body = new FormData()
          Object.entries(payload).forEach(([k, v]) => v !== undefined && v !== null && body.append(k, String(v)))
          body.append('document', document)
          return runQuery(() => apiRequest('/app/leave_requests', { method: 'POST', body }))
        }
        return runQuery(() => apiRequest('/app/leave_requests', { method: 'POST', body: payload }))
      },
      invalidatesTags: ['Leaves', 'Stats'],
    }),
    getLeaveEncashments: builder.query<LeaveEncashment[], void>({
      async queryFn() {
        return runQuery(() => apiRequest('/app/leave_encashments'))
      },
      providesTags: ['Leaves'],
    }),
    requestLeaveEncashment: builder.mutation<LeaveEncashment, { leaveType: string; days: number; reason?: string; employeeId?: string }>({
      async queryFn(body) {
        return runQuery(() => apiRequest('/app/leave_encashments', { method: 'POST', body }))
      },
      invalidatesTags: ['Leaves'],
    }),
    decideLeaveEncashment: builder.mutation<LeaveEncashment, { id: string; status: 'Approved' | 'Rejected'; remarks?: string }>({
      async queryFn({ id, ...body }) {
        return runQuery(() => apiRequest(`/app/leave_encashments/${id}`, { method: 'PATCH', body }))
      },
      invalidatesTags: ['Leaves', 'Notifications'],
    }),
    cancelLeaveEncashment: builder.mutation<LeaveEncashment, string>({
      async queryFn(id) {
        return runQuery(() => apiRequest(`/app/leave_encashments/${id}/cancel`, { method: 'POST' }))
      },
      invalidatesTags: ['Leaves'],
    }),
    // ---- Union & Claims (optional module)
    getUnions: builder.query<TradeUnion[], void>({
      async queryFn() {
        return runQuery(() => apiRequest('/app/unions'))
      },
      providesTags: ['Unions'],
    }),
    saveUnion: builder.mutation<TradeUnion, { id?: string } & Partial<Omit<TradeUnion, 'id' | 'members'>>>({
      async queryFn({ id, ...body }) {
        return runQuery(() =>
          id ? apiRequest(`/app/unions/${id}`, { method: 'PATCH', body }) : apiRequest('/app/unions', { method: 'POST', body }),
        )
      },
      invalidatesTags: ['Unions'],
    }),
    deleteUnion: builder.mutation<boolean, string>({
      async queryFn(id) {
        return runQuery(() => apiRequest(`/app/unions/${id}`, { method: 'DELETE' }))
      },
      invalidatesTags: ['Unions'],
    }),
    getClaimProfile: builder.query<ClaimProfile, string>({
      async queryFn(id) {
        return runQuery(() => apiRequest(`/app/employees/${id}/claim_profile`))
      },
      providesTags: ['Unions'],
    }),
    updateClaimProfile: builder.mutation<ClaimProfile, { id: string } & Partial<Record<'unionId' | 'otRate' | 'dtRate' | 'npRate' | 'dayOffRate', string | number | null>>>({
      async queryFn({ id, ...body }) {
        return runQuery(() => apiRequest(`/app/employees/${id}/claim_profile`, { method: 'PATCH', body }))
      },
      invalidatesTags: ['Unions', 'Claims'],
    }),
    getClaims: builder.query<Claim[], void>({
      async queryFn() {
        return runQuery(() => apiRequest('/app/claims'))
      },
      providesTags: ['Claims'],
    }),
    getClaimOptions: builder.query<ClaimOptions, void>({
      async queryFn() {
        return runQuery(() => apiRequest('/app/claims/options'))
      },
      providesTags: ['Claims', 'Unions'],
    }),
    previewClaim: builder.mutation<ClaimPreview, ClaimInput>({
      async queryFn(body) {
        return runQuery(() => apiRequest('/app/claims/preview', { method: 'POST', body }))
      },
    }),
    createClaim: builder.mutation<Claim, ClaimInput>({
      async queryFn(body) {
        return runQuery(() => apiRequest('/app/claims', { method: 'POST', body }))
      },
      invalidatesTags: ['Claims', 'Notifications'],
    }),
    decideClaim: builder.mutation<Claim, { id: string; status: 'Approved' | 'Rejected'; remarks?: string }>({
      async queryFn({ id, ...body }) {
        return runQuery(() => apiRequest(`/app/claims/${id}`, { method: 'PATCH', body }))
      },
      invalidatesTags: ['Claims', 'Notifications'],
    }),
    cancelClaim: builder.mutation<Claim, string>({
      async queryFn(id) {
        return runQuery(() => apiRequest(`/app/claims/${id}/cancel`, { method: 'POST' }))
      },
      invalidatesTags: ['Claims'],
    }),
    updateLeaveStatus: builder.mutation<LeaveRequest, { id: string; status: 'Approved' | 'Rejected'; remarks?: string }>({
      async queryFn({ id, ...body }) {
        return runQuery(() => apiRequest(`/app/leave_requests/${id}`, { method: 'PATCH', body }))
      },
      invalidatesTags: ['Leaves', 'Employees', 'Stats'],
    }),

    // ==========================================
    // 6. PAYROLL (Release 1)
    // ==========================================
    getPayslips: builder.query<Payslip[], void>({
      async queryFn() {
        return runQuery(() => apiRequest('/app/payslips'))
      },
      providesTags: ['Payroll'],
    }),
    processPayrollRun: builder.mutation<Payslip[], string>({
      async queryFn(monthYear) {
        return runQuery(() => apiRequest('/app/payroll/process', { method: 'POST', body: { monthYear } }))
      },
      invalidatesTags: ['Payroll', 'Stats'],
    }),
    togglePayslipAccess: builder.mutation<Payslip, string>({
      async queryFn(payslipId) {
        return runQuery(() => apiRequest(`/app/payslips/${payslipId}/toggle_access`, { method: 'PATCH' }))
      },
      invalidatesTags: ['Payroll'],
    }),
    addSalaryBreakdown: builder.mutation<Payslip, { employeeId: string; basic: number; hra: number; specialAllowance: number; performanceBonus?: number }>({
      async queryFn(payload) {
        return runQuery(() => apiRequest('/app/payroll/salary_breakdown', { method: 'POST', body: payload }))
      },
      invalidatesTags: ['Payroll', 'Stats'],
    }),

    // ==========================================
    // MASTER DATA MANAGEMENT (MDM - Release 1)
    // ==========================================
    getMasterData: builder.query<MasterDataItem[], { category?: MasterDataCategory } | void>({
      async queryFn(args) {
        return runQuery(() => apiRequest<MasterDataItem[]>('/app/master_data', { query: { category: args?.category } }))
      },
      providesTags: ['MasterData'],
    }),
    addMasterDataItem: builder.mutation<MasterDataItem, Omit<MasterDataItem, 'id' | 'createdAt' | 'updatedAt'>>({
      async queryFn(payload) {
        return runQuery(() => apiRequest('/app/master_data', { method: 'POST', body: payload }))
      },
      invalidatesTags: ['MasterData'],
    }),
    toggleMasterDataItem: builder.mutation<MasterDataItem, string>({
      async queryFn(id) {
        return runQuery(() => apiRequest(`/app/master_data/${id}/toggle`, { method: 'PATCH' }))
      },
      invalidatesTags: ['MasterData'],
    }),
    deleteMasterDataItem: builder.mutation<boolean, string>({
      async queryFn(id) {
        return runQuery(() => apiRequest(`/app/master_data/${id}`, { method: 'DELETE' }))
      },
      invalidatesTags: ['MasterData'],
    }),

    // Bell notifications (approvals, tasks, projects) for the signed-in user.
    getNotifications: builder.query<AppNotification[], void>({
      async queryFn() {
        return runQuery(() => apiRequest('/notifications', { query: { per_page: 30 } }))
      },
      providesTags: ['Notifications'],
    }),
    getUnreadNotificationCount: builder.query<{ unread_count: number }, void>({
      async queryFn() {
        return runQuery(() => apiRequest('/notifications/unread_count'))
      },
      providesTags: ['Notifications'],
    }),
    markNotificationRead: builder.mutation<AppNotification, number | string>({
      async queryFn(id) {
        return runQuery(() => apiRequest(`/notifications/${id}/read`, { method: 'PATCH' }))
      },
      invalidatesTags: ['Notifications'],
    }),
    markAllNotificationsRead: builder.mutation<{ marked_read: number }, void>({
      async queryFn() {
        return runQuery(() => apiRequest('/notifications/read_all', { method: 'PATCH' }))
      },
      invalidatesTags: ['Notifications'],
    }),
  }),
})

export default hrmsApi

// Keep Kanban boards responsive while PATCH /app/todos/:id and the tag refetch are in flight.
hrmsApi.enhanceEndpoints({
  endpoints: {
    updateTodo: {
      async onQueryStarted({ id, updates }, { dispatch, getState, queryFulfilled }) {
        if (!updates.status) return
        const nextStatus = updates.status
        const state = getState() as Parameters<typeof hrmsApi.util.selectInvalidatedBy>[0]
        const queries = hrmsApi.util.selectInvalidatedBy(state, ['Todos'])
        const patches = queries
          .filter((q) => q.endpointName === 'getTodos')
          .map((q) =>
            dispatch(
              hrmsApi.util.updateQueryData(
                'getTodos',
                q.originalArgs as { view: 'mine' | 'team' | 'assigned' | 'project'; projectId?: string },
                (draft) => {
                  const target = draft.find((t) => t.id === id)
                  if (target) target.status = nextStatus
                },
              ),
            ),
          )
        try {
          await queryFulfilled
        } catch {
          patches.forEach((p) => p.undo())
        }
      },
    },
  },
})
