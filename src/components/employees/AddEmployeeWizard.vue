<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import {
  X, User, Briefcase, Landmark, FileText, Users, ClipboardCheck, ArrowLeft, ArrowRight, Check,
  Upload, Trash2, CheckCircle2, AlertTriangle, Pencil,
} from '@lucide/vue'
import { hrmsApi } from '@/redux/api/hrmsApi'
import { useApiMutation, useApiQuery, useAppDispatch, useAppSelector } from '@/redux/vueAdapter'
import { usePermissions } from '@/composables/usePermissions'
import { apiRequest, type ApiError } from '@/services/apiClient'
import type { Branch, Department, Employee, Grade, Shift, ApprovalWorkflow, RolePermission } from '@/types/hrms'
import { shiftLabel } from '@/components/attendance/time'
import SearchSelect from '@/components/forms/SearchSelect.vue'

// Without +employee+ this onboards a new employee; with it, the same steps edit
// that employee (documents are managed from the profile; the login's access role
// can be changed, or a login created, on the Team & Login step).
const props = defineProps<{ employee?: Employee }>()
const editing = !!props.employee
const emit = defineEmits<{ close: []; created: [employee: Employee]; saved: [employee: Employee] }>()
const router = useRouter()
const dispatch = useAppDispatch()
const { isSuperAdmin, can, user } = usePermissions()

const { data: departments } = useApiQuery<Department[]>(hrmsApi.endpoints.getDepartments)
const { data: branches } = useApiQuery<Branch[]>(hrmsApi.endpoints.getBranches)
const { data: grades } = useApiQuery<Grade[]>(hrmsApi.endpoints.getGrades)
const { data: employees } = useApiQuery<Employee[]>(hrmsApi.endpoints.getEmployees)
const { data: shifts } = useApiQuery<Shift[]>(hrmsApi.endpoints.getShifts)
const { data: workflows } = useApiQuery<ApprovalWorkflow[]>(hrmsApi.endpoints.getWorkflows)
const { data: roles } = useApiQuery<RolePermission[]>(hrmsApi.endpoints.getRoles)
const [addEmployee, { isLoading: isCreating }] = useApiMutation(hrmsApi.endpoints.addEmployee)
const [updateEmployee, { isLoading: isUpdating }] = useApiMutation(hrmsApi.endpoints.updateEmployee)
const [createEmployeeLogin, { isLoading: isCreatingLogin }] = useApiMutation(hrmsApi.endpoints.createEmployeeLogin)
const [updateAccessRole, { isLoading: isUpdatingRole }] = useApiMutation(hrmsApi.endpoints.updateAccessRole)
const isSaving = computed(() => isCreating.value || isUpdating.value || isCreatingLogin.value || isUpdatingRole.value)

// ---------------------------------------------------------------- form state
const today = new Date().toISOString().split('T')[0] as string
const minimumBirthDate = (() => {
  const d = new Date()
  d.setFullYear(d.getFullYear() - 16)
  return d.toISOString().split('T')[0] as string
})()
const form = reactive({
  // personal
  firstName: '', middleName: '', lastName: '', dateOfBirth: '', gender: '', nationality: '', maritalStatus: '', anniversaryDate: '',
  personalEmail: '', phone: '',
  address: '', city: '', state: '', postalCode: '', country: '',
  permanentSame: 'Yes', permanentLine: '', permanentCity: '', permanentState: '', permanentPostalCode: '', permanentCountry: '',
  emergencyName: '', emergencyRelation: '', emergencyPhone: '',
  // employment
  email: '', department: '', designation: '', branch: '', grade: '', employmentType: 'Full-time', status: 'Active',
  joiningDate: today, probationEndDate: '', noticePeriodDays: '' as string | number, salary: '' as string | number, shift: '', approvalWorkflow: '',
  // bank & statutory
  bankName: '', accountName: '', accountNumber: '', routingCode: '', accountType: 'Savings', panNumber: '', uanNumber: '',
  // team & access
  reportingManagerId: '', createLogin: true, loginRole: 'General Employee',
})

// Edit mode: start from the employee's current details. PAN and the bank
// account number are only shown masked, so those inputs start empty and are
// sent only when a new value is typed.
if (props.employee) {
  const e = props.employee
  const contact = typeof e.emergencyContact === 'object' ? e.emergencyContact : { name: e.emergencyContact || '', relation: '', phone: '' }
  const a = e.addressDetails || {}
  const pa = e.permanentAddress
  Object.assign(form, {
    permanentSame: pa ? 'No' : 'Yes', permanentLine: pa?.line || '', permanentCity: pa?.city || '', permanentState: pa?.state || '',
    permanentPostalCode: pa?.postalCode || '', permanentCountry: pa?.country || '',
    noticePeriodDays: e.noticePeriodDays != null ? String(e.noticePeriodDays) : '',
    firstName: e.firstName || '', middleName: e.middleName || '', lastName: e.lastName || '',
    dateOfBirth: e.dateOfBirth || '', gender: e.gender || '', nationality: e.nationality || '', maritalStatus: e.maritalStatus || '',
    anniversaryDate: e.anniversaryDate || '',
    personalEmail: e.personalEmail || '', phone: e.phone || '',
    address: a.line || e.address || '', city: a.city || '', state: a.state || '', postalCode: a.postalCode || '', country: a.country || '',
    emergencyName: contact?.name || '', emergencyRelation: contact?.relation || '', emergencyPhone: contact?.phone || '',
    email: e.workEmail ?? e.email ?? '', department: e.department || '', designation: e.designation || '', branch: e.branch || '',
    grade: e.grade || '', employmentType: e.employmentType || 'Full-time',
    status: e.status === 'On Leave' ? 'Active' : e.status,
    joiningDate: e.joiningDate || today, probationEndDate: e.probationEndDate || '',
    salary: e.salary ? String(e.salary) : '', shift: e.shift || '', approvalWorkflow: e.approvalWorkflow || '',
    bankName: e.bankDetails?.bankName || '', accountName: e.bankDetails?.accountName || '', accountNumber: '',
    routingCode: e.bankDetails?.routingCode || '', accountType: e.bankDetails?.accountType || 'Savings',
    panNumber: '', uanNumber: e.uanNumber || '',
    reportingManagerId: e.reportingManagerId || '',
    createLogin: false,
  })
}
// New-employee drafts: progress is kept in this browser (per signed-in user) so
// closing the wizard doesn't lose it. Several drafts can be kept at once, one
// per employee being onboarded. Account number and PAN are never stored.
const DRAFT_SKIP = ['accountNumber', 'panNumber'] as const
interface Draft { id: string; form: Partial<typeof form>; step: number; savedAt: string }
const currentUser = useAppSelector((s) => s.auth.user)
const draftScope = computed(() => `${currentUser.value?.companyCode || ''}:${currentUser.value?.id || ''}`)
const draftsKey = computed(() => `agam-hrms:onboard-drafts:${draftScope.value}`)
const blankForm = JSON.stringify(form)
const draftId = ref<string | null>(null)
const draftSavedAt = ref<string | null>(null)
const draftRestored = ref(false)
const draftFields = () => {
  const copy: Record<string, unknown> = { ...form }
  for (const key of DRAFT_SKIP) delete copy[key]
  return copy
}
const readDrafts = (): Draft[] => {
  try {
    const list: Draft[] = JSON.parse(localStorage.getItem(draftsKey.value) || '[]')
    // A draft saved before multiple drafts were possible becomes the first one.
    const legacyKey = `agam-hrms:onboard-draft:${draftScope.value}`
    const legacy = localStorage.getItem(legacyKey)
    if (legacy) {
      const old = JSON.parse(legacy)
      if (old?.form) list.push({ id: `d${Date.now()}`, form: old.form, step: old.step || 0, savedAt: old.savedAt })
      localStorage.removeItem(legacyKey)
      localStorage.setItem(draftsKey.value, JSON.stringify(list))
    }
    return Array.isArray(list) ? list : []
  } catch {
    return []
  }
}
const drafts = ref<Draft[]>(editing ? [] : readDrafts())
const writeDrafts = (list: Draft[]) => {
  drafts.value = list
  try { localStorage.setItem(draftsKey.value, JSON.stringify(list)) } catch { /* storage full or blocked: drafts are best-effort */ }
}
const clearDraft = () => {
  if (draftId.value) writeDrafts(drafts.value.filter((d) => d.id !== draftId.value))
  draftId.value = null
  draftSavedAt.value = null
}
const draftName = (d: Draft) =>
  [d.form.firstName, d.form.lastName].filter(Boolean).join(' ') || 'Unnamed employee'
const draftDetail = (d: Draft) =>
  [d.form.designation, d.form.department].filter(Boolean).join(' · ')
const draftTime = (d: Draft) => new Date(d.savedAt).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
// With saved drafts, the wizard opens on a list to pick one or start fresh.
const choosingDraft = ref(drafts.value.length > 0)
const deleteDraft = (id: string) => {
  writeDrafts(drafts.value.filter((d) => d.id !== id))
  if (!drafts.value.length) choosingDraft.value = false
}

const keepHint = (masked?: string) => (masked ? `Leave blank to keep ${masked}` : 'Leave blank to keep the current value')

interface PendingDocument { file: File; title: string; category: string }
const documents = ref<PendingDocument[]>([])
const docCategory = ref('ID Proof')
const docError = ref('')

// ---------------------------------------------------------------- options
const opt = (values: string[]) => values.map((v) => ({ value: v, label: v }))
const departmentOptions = computed(() => (departments.value || []).map((d) => ({ value: d.name, label: d.name })))
const branchOptions = computed(() => (branches.value || []).map((b) => ({ value: b.name, label: b.name })))
const gradeOptions = computed(() => (grades.value || []).map((g) => ({ value: g.name, label: g.name })))
const shiftOptions = computed(() => (shifts.value || []).map((s) => ({ value: s.name, label: shiftLabel(s) })))
const workflowOptions = computed(() => (workflows.value || []).map((w) => ({ value: w.workflowName, label: w.workflowName })))
const peopleOptions = computed(() =>
  (employees.value || [])
    .filter((e) => e.isCurrent !== false)
    .map((e) => ({ value: e.id, label: `${e.firstName} ${e.lastName} — ${e.designation}` }))
    .filter((o) => o.value !== props.employee?.id),
)
// Access roles come from HR Administration -> Roles & Permissions.
// 'General Employee' = self-service only (no module access).
// A role named "General Employee" in Roles & Permissions replaces the built-in option.
// When editing, a built-in role the person already has (e.g. HR Manager) stays listed.
const KEEP_ROLE = 'keep'
const roleOptions = computed(() => {
  const list = roles.value || []
  const hasOwnEmployeeRole = list.some((r) => r.roleName.trim().toLowerCase() === 'general employee')
  return [
    ...(hasOwnEmployeeRole ? [] : [{ value: 'General Employee', label: 'Employee (self-service only)' }]),
    ...list.map((r) => ({ value: r.id, label: r.roleName })),
    ...(isSuperAdmin.value || form.loginRole === 'Super Admin' ? [{ value: 'Super Admin', label: 'Super Admin (full access)' }] : []),
    ...(form.loginRole === KEEP_ROLE ? [{ value: KEEP_ROLE, label: `${props.employee?.role} (current)` }] : []),
  ]
})

// Edit mode: the login's current access role, once Roles & Permissions has loaded.
const hasLogin = !!props.employee?.hasLogin
const isOwnRecord = !!props.employee && String(user.value?.employeeId) === String(props.employee.id)
const canManageLogin = computed(() => can('admin', 'create') && !isOwnRecord && (!props.employee || props.employee.role !== 'Super Admin' || isSuperAdmin.value))
const initialLoginRole = ref('')
if (editing) {
  form.createLogin = false
  watch(roles, (list) => {
    if (initialLoginRole.value || !list) return
    const e = props.employee!
    const own = (e.roleIds || []).find((id) => list.some((r) => r.id === id))
    const value = !hasLogin ? 'General Employee'
      : own ? own
      : e.role === 'Super Admin' ? 'Super Admin'
      : !e.role || e.role === 'General Employee' ? 'General Employee'
      : KEEP_ROLE
    form.loginRole = value
    initialLoginRole.value = value
  }, { immediate: true })
}
const loginRoleLabel = computed(() => roleOptions.value.find((o) => o.value === form.loginRole)?.label || form.loginRole)

// ---------------------------------------------------------------- steps
type FieldType = 'text' | 'email' | 'tel' | 'date' | 'number' | 'select' | 'search'
interface Field {
  key: keyof typeof form
  label: string
  type?: FieldType
  // 'bank': required once any bank detail is filled in (bank details are optional)
  required?: boolean | 'bank'
  placeholder?: string
  options?: () => { value: string; label: string }[]
  wide?: boolean
  visible?: () => boolean
  validate?: (value: string) => string | null
  // select: leave out the empty "None" choice
  noBlank?: boolean
}

const NEW_STATUSES = ['Active', 'Probation', 'Offer Released']
const EDIT_STATUSES = ['Active', 'Confirmed', 'Probation', 'Notice Period', 'Offer Released', 'Resigned', 'Relieved', 'Terminated', 'Retired', 'Inactive']
// A value no longer offered (e.g. an old Pre-Joining status) stays listed for the record that has it.
const withCurrent = (values: string[], current?: string) => (current && !values.includes(current) ? [...values, current] : values)
const GENDERS = ['Male', 'Female', 'Prefer not to say']
const permanentPayload = () =>
  form.permanentSame === 'No'
    ? { line: form.permanentLine.trim(), city: form.permanentCity.trim(), state: form.permanentState.trim(), postalCode: form.permanentPostalCode.trim(), country: form.permanentCountry.trim() }
    : { line: '', city: '', state: '', postalCode: '', country: '' }
const noticePayload = () => (String(form.noticePeriodDays).trim() === '' ? '' : Number(form.noticePeriodDays))
const emailRule = (v: string) =>
  v.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? 'Enter a valid email address' : null
// Letters in any script plus space . ' -
const nameRule = (max = 50) => (v: string) =>
  v.length > max ? `Must be ${max} characters or fewer`
    : !/^\p{L}[\p{L}\p{M} .'-]*$/u.test(v) ? 'Use letters only (spaces, . \' - allowed)' : null
const placeRule = (v: string) =>
  v.length > 50 ? 'Must be 50 characters or fewer' : !/^\p{L}[\p{L}\p{M} .'-]*$/u.test(v) ? 'Use letters only' : null
const maxLength = (max: number) => (v: string) => (v.length > max ? `Must be ${max} characters or fewer` : null)
// Indian mobile (10 digits starting 6-9, optional +91 / 0 prefix); other
// countries must start with + and the country code (10-15 digits).
const mobileRule = (v: string) => {
  if (!/^\+?[\d\s()-]+$/.test(v)) return 'Enter a valid mobile number'
  const digits = v.replace(/\D/g, '')
  if (v.startsWith('+') && !v.startsWith('+91')) return digits.length >= 10 && digits.length <= 15 ? null : 'Enter a valid mobile number'
  const local = digits.replace(/^(91|0)(?=\d{10}$)/, '')
  return /^[6-9]\d{9}$/.test(local) ? null : 'Enter a valid 10-digit mobile number'
}
const isRealDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v))
const yearsAfter = (date: string, years: number) => `${Number(date.slice(0, 4)) + years}${date.slice(4)}`
const postalRule = (country: () => string) => (v: string) =>
  /india/i.test(country() || 'India')
    ? (/^[1-9]\d{5}$/.test(v) ? null : 'Enter a 6-digit PIN code')
    : (/^[A-Za-z0-9][A-Za-z0-9 -]{1,8}[A-Za-z0-9]$/.test(v) ? null : 'Enter a valid postal code')
const MAX_SALARY = 1_000_000_000

const sections: { title: string; fields: Field[] }[][] = [
  [
    {
      title: 'Basic details',
      fields: [
        { key: 'firstName', label: 'First Name', required: true, placeholder: 'Enter your first name', validate: nameRule() },
        { key: 'middleName', label: 'Middle Name', placeholder: 'Enter your middle name', validate: nameRule() },
        { key: 'lastName', label: 'Last Name', required: true, placeholder: 'Enter your last name', validate: nameRule() },
        { key: 'dateOfBirth', label: 'Date of Birth', type: 'date', required: !editing,
          validate: (v) => (!isRealDate(v) || v < '1900-01-01' ? 'Enter a valid date of birth'
            : v > minimumBirthDate ? 'Employee must be at least 16 years old' : null) },
        { key: 'gender', label: 'Gender', type: 'select', required: !editing, options: () => opt(withCurrent(GENDERS, props.employee?.gender)) },
        { key: 'maritalStatus', label: 'Marital Status', type: 'select', options: () => opt(['Single', 'Married', 'Divorced', 'Widowed', 'Prefer not to say']) },
        { key: 'anniversaryDate', label: 'Wedding Anniversary', type: 'date', visible: () => form.maritalStatus === 'Married',
          validate: (v) => (!isRealDate(v) || v > today ? 'Enter a valid anniversary date'
            : form.dateOfBirth && v <= form.dateOfBirth ? 'Must be after the date of birth' : null) },
        { key: 'nationality', label: 'Nationality', placeholder: 'e.g. Indian', validate: placeRule },
        { key: 'phone', label: 'Mobile Phone', type: 'tel', required: !editing, placeholder: '+91 98765 43210',
          validate: mobileRule },
        { key: 'personalEmail', label: 'Personal Email', type: 'email', required: !editing, placeholder: 'name@gmail.com', validate: emailRule },
      ],
    },
    {
      title: 'Residential address',
      fields: [
        { key: 'address', label: 'Address Line', required: !editing, placeholder: 'House / street / area', wide: true, validate: maxLength(500) },
        { key: 'city', label: 'City', required: !editing, validate: placeRule },
        { key: 'state', label: 'State / Province', validate: placeRule },
        { key: 'postalCode', label: 'Postal Code', validate: postalRule(() => form.country) },
        { key: 'country', label: 'Country', required: !editing, placeholder: 'e.g. India', validate: placeRule },
      ],
    },
    {
      title: 'Permanent address',
      fields: [
        { key: 'permanentSame', label: 'Same as residential address?', type: 'select', noBlank: true, options: () => opt(['Yes', 'No']) },
        { key: 'permanentLine', label: 'Address Line', wide: true, required: true, visible: () => form.permanentSame === 'No', validate: maxLength(500) },
        { key: 'permanentCity', label: 'City', visible: () => form.permanentSame === 'No', validate: placeRule },
        { key: 'permanentState', label: 'State / Province', visible: () => form.permanentSame === 'No', validate: placeRule },
        { key: 'permanentPostalCode', label: 'Postal Code', visible: () => form.permanentSame === 'No',
          validate: postalRule(() => form.permanentCountry || form.country) },
        { key: 'permanentCountry', label: 'Country', visible: () => form.permanentSame === 'No', validate: placeRule },
      ],
    },
    {
      title: 'Emergency contact',
      fields: [
        { key: 'emergencyName', label: 'Contact Name', validate: nameRule(100) },
        { key: 'emergencyRelation', label: 'Relationship', placeholder: 'e.g. Spouse', validate: placeRule },
        { key: 'emergencyPhone', label: 'Contact Phone', type: 'tel', placeholder: '+91 98765 43210',
          validate: (v) => mobileRule(v) || (v.replace(/\D/g, '').slice(-10) === form.phone.replace(/\D/g, '').slice(-10)
            ? 'Use a different number from the employee\'s own mobile' : null) },
      ],
    },
  ],
  [
    {
      title: 'Role & placement',
      fields: [
        { key: 'email', label: 'Work Email', type: 'email', placeholder: 'Optional — add once issued', validate: emailRule },
        { key: 'department', label: 'Department', type: 'select', required: true, options: () => departmentOptions.value },
        { key: 'designation', label: 'Designation', required: true, placeholder: 'e.g. Software Engineer', validate: maxLength(100) },
        { key: 'branch', label: 'Branch / Location', type: 'select', required: true, options: () => branchOptions.value },
        { key: 'grade', label: 'Grade', type: 'select', options: () => gradeOptions.value },
        { key: 'employmentType', label: 'Employment Type', type: 'select', required: true, options: () => opt(['Full-time', 'Part-time', 'Contract', 'Intern']) },
      ],
    },
    {
      title: 'Dates & compensation',
      fields: [
        { key: 'status', label: 'Status', type: 'select', required: true, options: () => opt(editing ? withCurrent(EDIT_STATUSES, props.employee?.status) : NEW_STATUSES) },
        { key: 'joiningDate', label: 'Joining Date', type: 'date', required: true,
          validate: (v) => (!isRealDate(v) || v < '1950-01-01' || v > yearsAfter(today, 1) ? 'Enter a valid joining date'
            : form.dateOfBirth && isRealDate(form.dateOfBirth) && v < yearsAfter(form.dateOfBirth, 14) ? 'Joining date must be after the employee turns 14' : null) },
        { key: 'probationEndDate', label: 'Probation End Date', type: 'date', visible: () => form.status === 'Probation',
          validate: (v) => (!isRealDate(v) ? 'Enter a valid date' : v <= form.joiningDate ? 'Must be after the joining date'
            : form.joiningDate && v > yearsAfter(form.joiningDate, 5) ? 'Must be within 5 years of joining' : null) },
        { key: 'noticePeriodDays', label: 'Notice Period (days)', type: 'number', placeholder: 'Company default',
          validate: (v) => (Number(v) < 0 || Number(v) > 365 || !Number.isInteger(Number(v)) ? 'Enter 0 to 365 days' : null) },
        { key: 'salary', label: 'Annual Salary', type: 'number', required: !editing, placeholder: 'e.g. 600000',
          validate: (v) => (!Number.isFinite(Number(v)) || Number(v) < 1000 ? 'Enter the annual salary (at least 1,000)'
            : Number(v) > MAX_SALARY ? `Annual salary cannot exceed ${MAX_SALARY.toLocaleString('en-IN')}` : null) },
        { key: 'shift', label: 'Work Shift', type: 'select', options: () => shiftOptions.value },
        { key: 'approvalWorkflow', label: 'Approval Workflow', type: 'select', options: () => workflowOptions.value },
      ],
    },
  ],
  [
    {
      title: 'Salary account (optional)',
      fields: [
        { key: 'bankName', label: 'Bank Name', required: 'bank', placeholder: 'e.g. HDFC Bank', validate: maxLength(100) },
        { key: 'accountName', label: 'Account Holder Name', required: 'bank', validate: maxLength(100) },
        { key: 'accountNumber', label: 'Account Number', required: 'bank',
          placeholder: editing ? keepHint(props.employee?.bankDetails?.accountNumber) : undefined,
          validate: (v) => (!/^\d{6,20}$/.test(v.replace(/[\s-]/g, '')) ? 'Account number must be 6–20 digits' : null) },
        { key: 'routingCode', label: 'IFSC / Routing Code', required: 'bank', placeholder: 'e.g. HDFC0001234',
          validate: (v) => (!/^[A-Za-z0-9]{4,20}$/.test(v.replace(/[\s-]/g, '')) ? 'Enter a valid IFSC or routing code' : null) },
        { key: 'accountType', label: 'Account Type', type: 'select', noBlank: true, options: () => opt(['Savings', 'Checking', 'Current']) },
      ],
    },
    {
      title: 'Statutory (optional)',
      fields: [
        { key: 'panNumber', label: 'PAN Number', placeholder: editing ? keepHint(props.employee?.panNumber) : 'ABCDE1234F',
          validate: (v) => (v && !/^[A-Za-z]{5}\d{4}[A-Za-z]$/.test(v) ? 'PAN format is ABCDE1234F' : null) },
        { key: 'uanNumber', label: 'UAN (PF) Number', placeholder: '12 digits', validate: (v) => (/^\d{12}$/.test(v) ? null : 'UAN must be 12 digits') },
      ],
    },
  ],
  [],
  [
    {
      title: 'Reporting line (optional)',
      fields: [
        { key: 'reportingManagerId', label: 'Reporting to', type: 'search', placeholder: 'Search by name', options: () => peopleOptions.value },
      ],
    },
  ],
]

const steps = [
  { title: 'Personal', icon: User },
  { title: 'Employment', icon: Briefcase },
  { title: 'Bank', icon: Landmark },
  { title: 'Documents', icon: FileText, optional: true },
  { title: 'Team & Login', icon: Users, optional: true },
  { title: 'Review', icon: ClipboardCheck },
]
const step = ref(0)
const errors = reactive<Record<string, string>>({})
const submitError = ref('')

// New employees: bank details are optional, but a started account must be complete.
// Edit: blank account number keeps the stored one.
const bankStarted = () => !!(form.bankName.trim() || form.accountName.trim() || form.accountNumber.trim() || form.routingCode.trim())
const isRequired = (field: Field) =>
  field.required === 'bank' ? bankStarted() && !(editing && field.key === 'accountNumber') : !!field.required

const visibleFields = (index: number) =>
  (sections[index] || []).flatMap((s) => s.fields).filter((f) => !f.visible || f.visible())

// New hires often have no work email yet: the login uses the personal email until then.
const loginEmail = computed(() => form.email.trim() || form.personalEmail.trim())

const validateStep = (index: number): boolean => {
  let ok = true
  for (const field of visibleFields(index)) {
    const value = String(form[field.key] ?? '').trim()
    const message = isRequired(field) && !value ? `${field.label} is required` : value && field.validate ? field.validate(value) : null
    if (message) {
      errors[field.key] = message
      ok = false
    } else {
      delete errors[field.key]
    }
  }
  if (index === 4 && form.createLogin && !loginEmail.value) {
    errors.email = 'A work or personal email is needed to create a login'
    ok = false
  }
  return ok
}

const fieldByKey = Object.fromEntries(sections.flat().flatMap((s) => s.fields).map((f) => [f.key, f])) as Record<string, Field>
watch(
  () => ({ ...form }),
  (current, previous) => {
    for (const key of Object.keys(current) as (keyof typeof form)[]) {
      if (current[key] === previous[key] || !errors[key]) continue
      const field = fieldByKey[key]
      const value = String(current[key] ?? '').trim()
      const message = field && isRequired(field) && !value ? `${field.label} is required` : value && field?.validate ? field.validate(value) : null
      if (message) errors[key] = message
      else delete errors[key]
    }
  },
)

const next = () => {
  if (!validateStep(step.value)) return
  step.value = Math.min(step.value + 1, steps.length - 1)
}
const back = () => (step.value = Math.max(step.value - 1, 0))
// Keep saving the open draft as the HR user types.
const openDraft = (d: Draft | null) => {
  Object.assign(form, JSON.parse(blankForm))
  for (const key of Object.keys(errors)) delete errors[key]
  draftId.value = d?.id ?? null
  draftSavedAt.value = d?.savedAt ?? null
  draftRestored.value = !!d
  step.value = 0
  if (d?.form) {
    const saved = { ...d.form } as Record<string, unknown>
    for (const key of DRAFT_SKIP) delete saved[key]
    delete saved.teamLeadId
    Object.assign(form, saved)
    step.value = Math.min(Math.max(Number(d.step) || 0, 0), steps.length - 1)
  }
  choosingDraft.value = false
}
if (!editing) {
  watch([() => ({ ...form }), step], () => {
    if (result.value || choosingDraft.value) return
    if (JSON.stringify(form) === blankForm && step.value === 0) return clearDraft()
    const savedAt = new Date().toISOString()
    draftId.value ??= `d${Date.now()}`
    const entry: Draft = { id: draftId.value, form: draftFields() as Partial<typeof form>, step: step.value, savedAt }
    const others = readDrafts().filter((d) => d.id !== entry.id)
    writeDrafts([entry, ...others])
    draftSavedAt.value = savedAt
  })
}
const discardDraft = () => {
  clearDraft()
  openDraft(null)
}
const savedTime = computed(() =>
  draftSavedAt.value ? new Date(draftSavedAt.value).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '',
)

const goTo = (index: number) => {
  // Allow jumping back freely; forward only through validated steps.
  for (let i = 0; i < index; i++) {
    if (!validateStep(i)) {
      step.value = i
      return
    }
  }
  step.value = index
}

// ---------------------------------------------------------------- documents
const ALLOWED = ['application/pdf', 'image/jpeg', 'image/png']
const humanSize = (bytes: number) => (bytes > 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`)
const onFiles = (event: Event) => {
  docError.value = ''
  const input = event.target as HTMLInputElement
  for (const file of Array.from(input.files || [])) {
    if (!ALLOWED.includes(file.type)) {
      docError.value = `${file.name}: only PDF, JPG or PNG files are allowed`
      continue
    }
    if (file.size > 10 * 1048576) {
      docError.value = `${file.name}: files must be smaller than 10 MB`
      continue
    }
    documents.value.push({ file, title: file.name, category: docCategory.value })
  }
  input.value = ''
}
const removeDocument = (index: number) => documents.value.splice(index, 1)

const initialPasswordPreview = computed(() => {
  const prefix = (loginEmail.value.split('@')[0] || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 4)
  if (!loginEmail.value) return 'xxxx@123'
  return prefix.length === 4 ? `${prefix}@123` : 'a random password (email name is too short)'
})
const copiedPassword = ref(false)
const copyPassword = async (value?: string) => {
  if (!value) return
  try {
    await navigator.clipboard.writeText(value)
    copiedPassword.value = true
  } catch {
    copiedPassword.value = false
  }
}

// ---------------------------------------------------------------- submit
const nameOf = (id: string) => peopleOptions.value.find((p) => p.value === id)?.label.split(' — ')[0] || '—'
const result = ref<{ employee: Employee; uploaded: number; failedUploads: string[] } | null>(null)

const submit = async () => {
  submitError.value = ''
  for (let i = 0; i < steps.length - 1; i++) {
    if (!validateStep(i)) {
      step.value = i
      return
    }
  }

  if (editing) return saveChanges()

  const payload = {
    firstName: form.firstName.trim(), middleName: form.middleName.trim(), lastName: form.lastName.trim(),
    dateOfBirth: form.dateOfBirth, gender: form.gender, nationality: form.nationality.trim(),
    maritalStatus: form.maritalStatus, anniversaryDate: form.maritalStatus === 'Married' ? form.anniversaryDate : '',
    personalEmail: form.personalEmail.trim(), phone: form.phone.trim(),
    address: form.address.trim(), city: form.city.trim(), state: form.state.trim(), postalCode: form.postalCode.trim(),
    country: form.country.trim(), permanentAddress: permanentPayload(), noticePeriodDays: noticePayload(),
    emergencyContact: form.emergencyName ? { name: form.emergencyName, relation: form.emergencyRelation, phone: form.emergencyPhone } : undefined,
    email: form.email.trim(), department: form.department, designation: form.designation.trim(), branch: form.branch,
    grade: form.grade, employmentType: form.employmentType, status: form.status, joiningDate: form.joiningDate,
    probationEndDate: form.status === 'Probation' ? form.probationEndDate : '', salary: Number(form.salary),
    shift: form.shift, approvalWorkflow: form.approvalWorkflow,
    bankDetails: bankStarted()
      ? { bankName: form.bankName, accountName: form.accountName, accountNumber: form.accountNumber,
          routingCode: form.routingCode, accountType: form.accountType }
      : undefined,
    panNumber: form.panNumber.toUpperCase(), uanNumber: form.uanNumber,
    reportingManagerId: form.reportingManagerId,
    createLogin: form.createLogin,
    // Roles from Roles & Permissions are sent by id; the built-in options by name.
    ...(/^\d+$/.test(form.loginRole) ? { loginRoleId: form.loginRole } : { loginRole: form.loginRole }),
    employeeCode: '',
  }

  const { data, error } = await addEmployee(payload as unknown as Omit<Employee, 'id'>)
  if (error || !data) {
    submitError.value = (error as ApiError)?.data || 'The employee could not be saved'
    return
  }
  const employee = data as Employee
  clearDraft()

  // Documents are uploaded after the employee exists; failures don't undo the employee.
  let uploaded = 0
  const failedUploads: string[] = []
  {
    for (const doc of documents.value) {
      const body = new FormData()
      body.append('doc[title]', doc.title)
      body.append('doc[category]', doc.category)
      body.append('doc[fileSize]', humanSize(doc.file.size))
      body.append('file', doc.file)
      try {
        await apiRequest(`/app/employees/${employee.id}/documents`, { method: 'POST', body })
        uploaded++
      } catch (err) {
        failedUploads.push(`${doc.title}: ${(err as ApiError).data}`)
      }
    }
    if (uploaded) dispatch(hrmsApi.util.invalidateTags(['Employees']))
  }

  result.value = { employee, uploaded, failedUploads }
  emit('created', employee)
}

// Edit mode: sends the changed details. PAN / account number only when retyped,
// salary and bank details only when filled in, so nothing is cleared by accident.
const saveChanges = async () => {
  const e = props.employee!
  const updates: Record<string, unknown> = {
    firstName: form.firstName.trim(), middleName: form.middleName.trim(), lastName: form.lastName.trim(),
    dateOfBirth: form.dateOfBirth, gender: form.gender, nationality: form.nationality.trim(),
    maritalStatus: form.maritalStatus, anniversaryDate: form.maritalStatus === 'Married' ? form.anniversaryDate : '',
    personalEmail: form.personalEmail.trim(), phone: form.phone.trim(),
    address: form.address.trim(), city: form.city.trim(), state: form.state.trim(), postalCode: form.postalCode.trim(),
    country: form.country.trim(), permanentAddress: permanentPayload(), noticePeriodDays: noticePayload(),
    emergencyContact: { name: form.emergencyName.trim(), relation: form.emergencyRelation.trim(), phone: form.emergencyPhone.trim() },
    email: form.email.trim(), department: form.department, designation: form.designation.trim(), branch: form.branch,
    grade: form.grade, employmentType: form.employmentType, status: form.status, joiningDate: form.joiningDate,
    probationEndDate: form.status === 'Probation' ? form.probationEndDate : '',
    shift: form.shift, approvalWorkflow: form.approvalWorkflow, uanNumber: form.uanNumber,
    reportingManagerId: form.reportingManagerId,
  }
  if (String(form.salary).trim()) updates.salary = Number(form.salary)
  if (form.panNumber.trim()) updates.panNumber = form.panNumber.trim().toUpperCase()
  if (form.bankName.trim()) {
    updates.bankDetails = {
      bankName: form.bankName.trim(), accountName: form.accountName.trim(), routingCode: form.routingCode.trim(),
      accountType: form.accountType, ...(form.accountNumber.trim() ? { accountNumber: form.accountNumber.trim() } : {}),
    }
  }
  const { data, error } = await updateEmployee({ id: e.id, updates: updates as Partial<Employee> })
  if (error || !data) {
    submitError.value = (error as ApiError)?.data || 'The changes could not be saved'
    return
  }
  let saved = data as Employee
  if (canManageLogin.value) {
    const login = hasLogin
      ? (form.loginRole !== initialLoginRole.value && form.loginRole !== KEEP_ROLE ? updateAccessRole({ employeeId: e.id, role: form.loginRole }) : null)
      : (form.createLogin ? createEmployeeLogin({ employeeId: e.id, role: form.loginRole }) : null)
    if (login) {
      const res = await login
      if (res.error) {
        submitError.value = `Details saved, but the login could not be updated: ${(res.error as ApiError)?.data || 'please try again'}`
        return
      }
      saved = (res.data as Employee) || saved
    }
  }
  emit('saved', saved)
  emit('close')
}

const viewProfile = () => {
  if (result.value) router.push(`/employees/${result.value.employee.id}`)
  emit('close')
}

const inputClass = (key: string) => [
  'block w-full rounded-lg border px-3.5 py-2.5 text-sm transition-colors focus:outline-hidden focus:ring-2',
  errors[key]
    ? 'border-rose-300 dark:border-rose-600/60 bg-rose-50/30 dark:bg-rose-950/20 focus:ring-rose-500/20'
    : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:border-[#1989d9] focus:ring-[#1989d9]/20',
]
const displayValue = (field: Field) => {
  const raw = String(form[field.key] ?? '')
  if (!raw && editing && field.key === 'accountNumber') return props.employee?.bankDetails?.accountNumber || '—'
  if (!raw && editing && field.key === 'panNumber') return props.employee?.panNumber || '—'
  if (!raw) return '—'
  if (field.key === 'reportingManagerId') return nameOf(raw)
  if (field.key === 'accountNumber') return `•••• ${raw.slice(-4)}`
  if (field.key === 'salary') return Number(raw).toLocaleString()
  return raw
}
</script>

<template>
  <div class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
    <div class="w-full max-w-6xl bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col max-h-[92vh] animate-scaleUp">
      <!-- Header -->
      <div class="flex items-center justify-between px-6 md:px-8 pt-6 pb-4 border-b border-slate-100 dark:border-slate-800">
        <div>
          <h2 class="text-xl font-bold text-slate-900 dark:text-white">
            {{ editing ? `Edit ${props.employee?.firstName} ${props.employee?.lastName}` : 'Onboard New Employee' }}
          </h2>
          <p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {{ result ? 'Employee created' : choosingDraft ? 'Continue a saved draft or start a new employee' : `Step ${step + 1} of ${steps.length} — ${steps[step]?.title}` }}
          </p>
        </div>
        <button class="p-2 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800" @click="emit('close')">
          <X class="w-5 h-5" />
        </button>
      </div>

      <!-- Stepper -->
      <div v-if="!result && !choosingDraft" class="px-6 md:px-8 pt-4">
        <!-- Phones: a compact progress bar (the header already names the step) -->
        <div class="sm:hidden flex gap-1" aria-hidden="true" data-mobile-steps>
          <span
            v-for="(s, i) in steps" :key="s.title" class="h-1.5 flex-1 rounded-full"
            :class="i < step ? 'bg-emerald-500' : i === step ? 'bg-[#1989d9]' : 'bg-slate-200 dark:bg-slate-700'"
          ></span>
        </div>
        <ol class="hidden sm:flex flex-wrap items-center gap-1 pb-1">
          <li v-for="(s, i) in steps" :key="s.title" class="flex items-center gap-1 shrink-0">
            <button
              type="button"
              class="flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors"
              :class="i === step ? 'bg-[#1989d9] text-white shadow-md shadow-[#1989d9]/25'
                : i < step ? 'bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-400'
                : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'"
              @click="goTo(i)"
            >
              <Check v-if="i < step" class="w-3.5 h-3.5" />
              <component :is="s.icon" v-else class="w-3.5 h-3.5" />
              {{ s.title }}
              <span v-if="s.optional" class="text-[10px] font-normal opacity-75">(optional)</span>
            </button>
            <span v-if="i < steps.length - 1" class="w-4 h-px bg-slate-200 dark:bg-slate-700"></span>
          </li>
        </ol>
        <div
          v-if="draftRestored && !editing"
          class="mt-3 flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 text-xs text-amber-800 dark:text-amber-300"
        >
          <span>
            Continuing the draft for {{ [form.firstName, form.lastName].filter(Boolean).join(' ') || 'an unnamed employee' }}. For security, the bank account number, PAN and attached files aren't saved, so please re-enter them.
          </span>
          <button class="font-semibold underline underline-offset-2 hover:text-amber-950 dark:hover:text-amber-100" @click="discardDraft">
            Discard this draft &amp; start over
          </button>
        </div>
      </div>

      <!-- Body -->
      <div class="flex-1 overflow-y-auto px-6 md:px-8 py-5">
        <!-- Saved drafts -->
        <div v-if="choosingDraft && !result" class="space-y-4" data-drafts>
          <p class="text-sm text-slate-500">You have {{ drafts.length }} saved draft{{ drafts.length === 1 ? '' : 's' }}. Continue one, or start a new employee.</p>
          <ul class="divide-y divide-slate-100 dark:divide-slate-800 rounded-2xl border border-slate-200 dark:border-slate-800">
            <li v-for="d in drafts" :key="d.id" class="flex flex-wrap items-center gap-3 px-4 py-3" data-draft>
              <User class="w-4 h-4 text-slate-400 shrink-0" />
              <div class="flex-1 min-w-0">
                <p class="text-sm font-semibold text-slate-800 dark:text-slate-100 truncate">{{ draftName(d) }}</p>
                <p class="text-xs text-slate-500 truncate">
                  <span v-if="draftDetail(d)">{{ draftDetail(d) }} · </span>Step {{ (d.step || 0) + 1 }} of {{ steps.length }} · saved {{ draftTime(d) }}
                </p>
              </div>
              <button class="px-3 py-1.5 rounded-lg text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30" @click="deleteDraft(d.id)">
                <Trash2 class="w-4 h-4 inline -mt-0.5" /> Delete
              </button>
              <button class="px-4 py-1.5 rounded-lg bg-[#1989d9] hover:bg-[#0e6db3] text-white text-xs font-semibold" data-continue @click="openDraft(d)">
                Continue
              </button>
            </li>
          </ul>
          <button
            class="flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
            data-new-draft @click="openDraft(null)"
          >
            <ArrowRight class="w-4 h-4" /> Start a new employee
          </button>
        </div>

        <!-- Result -->
        <div v-else-if="result" class="text-center space-y-4 py-6">
          <CheckCircle2 class="w-12 h-12 text-emerald-600 mx-auto" />
          <div>
            <p class="text-lg font-bold text-slate-900 dark:text-white">{{ result.employee.firstName }} {{ result.employee.lastName }} has been added</p>
            <p class="text-sm text-slate-500">Employee code {{ result.employee.employeeCode }}</p>
          </div>
          <div class="max-w-md mx-auto text-left text-sm space-y-2">
            <div v-if="result.employee.account?.temporaryPassword" class="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 space-y-1.5">
              <p class="text-xs text-slate-500">Login for {{ result.employee.account.email }}</p>
              <div class="flex items-center gap-2">
                <code class="flex-1 px-3 py-2 rounded-lg bg-white dark:bg-slate-900 font-mono text-base">{{ result.employee.account.temporaryPassword }}</code>
                <button class="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold" @click="copyPassword(result.employee.account?.temporaryPassword)">
                  {{ copiedPassword ? 'Copied' : 'Copy' }}
                </button>
              </div>
              <p class="text-xs text-slate-500">They must set their own password at first sign-in.</p>
            </div>
            <p v-if="result.employee.account?.linked" class="flex gap-2 text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 class="w-4 h-4 shrink-0 mt-0.5" /> Linked to the existing login {{ result.employee.account.email }}.
            </p>
            <p v-if="result.employee.account?.created && result.employee.account.emailSent" class="flex gap-2 text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 class="w-4 h-4 shrink-0 mt-0.5" /> Login details emailed to {{ result.employee.account.email }}.
            </p>
            <p v-else-if="result.employee.account?.created" class="flex gap-2 text-amber-700">
              <AlertTriangle class="w-4 h-4 shrink-0 mt-0.5" /> The login was created but the email could not be sent. Use “Resend login details” on the profile.
            </p>
            <p v-if="result.uploaded" class="flex gap-2 text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 class="w-4 h-4 shrink-0 mt-0.5" /> {{ result.uploaded }} document(s) uploaded for verification.
            </p>
            <p v-for="failure in result.failedUploads" :key="failure" class="flex gap-2 text-rose-600">
              <AlertTriangle class="w-4 h-4 shrink-0 mt-0.5" /> {{ failure }}
            </p>
          </div>
        </div>

        <!-- Field steps -->
        <div v-else-if="step !== 3 && step !== 5" class="space-y-6">
          <section v-for="section in sections[step]" :key="section.title">
            <h3 class="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3">{{ section.title }}</h3>
            <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
              <template v-for="field in section.fields" :key="field.key">
                <div v-if="!field.visible || field.visible()" class="flex flex-col gap-1.5" :class="field.wide ? 'md:col-span-3' : ''">
                  <label :for="field.key" class="text-sm font-medium text-slate-700 dark:text-slate-200">
                    {{ field.label }} <span v-if="isRequired(field)" class="text-rose-500">*</span>
                  </label>
                  <select
                    v-if="field.type === 'select'" :id="field.key" v-model="(form[field.key] as string)" :class="inputClass(field.key)"
                  >
                    <option v-if="!field.noBlank" value="">{{ isRequired(field) ? 'Select…' : 'None' }}</option>
                    <option v-for="o in field.options?.() || []" :key="o.value" :value="o.value">{{ o.label }}</option>
                  </select>
                  <SearchSelect
                    v-else-if="field.type === 'search'" :id="field.key" v-model="(form[field.key] as string)"
                    :options="(field.options?.() || []).map((o) => ({ value: o.value, label: o.label.split(' — ')[0] || o.label, hint: o.label.split(' — ')[1] }))"
                    :placeholder="field.placeholder" :invalid="!!errors[field.key]"
                  />
                  <input
                    v-else :id="field.key" v-model="(form[field.key] as string)" :type="field.type || 'text'"
                    :placeholder="field.placeholder" :class="inputClass(field.key)"
                  />
                  <p v-if="errors[field.key]" class="text-xs font-medium text-rose-600 dark:text-rose-400">{{ errors[field.key] }}</p>
                </div>
              </template>
            </div>
          </section>

          <!-- Login account (Team & Login step) -->
          <section v-if="step === 4 && !editing" class="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3">
            <label class="flex items-center gap-3 cursor-pointer">
              <input v-model="form.createLogin" type="checkbox" class="rounded border-slate-300 text-[#1989d9] focus:ring-[#1989d9]" />
              <span class="text-sm font-semibold text-slate-800 dark:text-slate-100">Create a login for this employee</span>
            </label>
            <p class="text-xs text-slate-500">
              Login email: <strong>{{ loginEmail || 'their work or personal email' }}</strong><span v-if="!form.email.trim() && loginEmail"> (personal — no work email yet)</span>. First password:
              <strong class="font-mono">{{ initialPasswordPreview }}</strong> — the first 4 characters of the email + <span class="font-mono">@123</span>.
              It's emailed to them and must be changed at first sign-in; it expires in 7 days.
            </p>
            <div v-if="form.createLogin" class="max-w-xs flex flex-col gap-1.5">
              <label for="loginRole" class="text-sm font-medium text-slate-700 dark:text-slate-200">Access role</label>
              <select id="loginRole" v-model="form.loginRole" :class="inputClass('loginRole')">
                <option v-for="o in roleOptions" :key="o.value" :value="o.value">{{ o.label }}</option>
              </select>
            </div>
            <p v-if="errors.email && step === 4" class="text-xs font-medium text-rose-600">{{ errors.email }}</p>
          </section>

          <!-- Edit: change the login's access role, or create a login -->
          <section v-if="step === 4 && editing" data-edit-login class="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3">
            <p class="text-sm font-semibold text-slate-800 dark:text-slate-100">Login &amp; access role</p>
            <p v-if="!canManageLogin" class="text-xs text-slate-500">
              {{ isOwnRecord ? "You can't change your own access role." : "Only HR administrators can change logins." }}
              Current role: <strong>{{ props.employee?.role || 'No login' }}</strong>
            </p>
            <template v-else>
              <p v-if="hasLogin" class="text-xs text-slate-500">Signs in as <strong>{{ props.employee?.email }}</strong>. Roles come from HR Administration → Roles &amp; Permissions.</p>
              <label v-else class="flex items-center gap-3 cursor-pointer">
                <input v-model="form.createLogin" type="checkbox" class="rounded border-slate-300 text-[#1989d9] focus:ring-[#1989d9]" />
                <span class="text-sm text-slate-700 dark:text-slate-200">Create a login for this employee (password emailed to {{ loginEmail || 'their work or personal email' }})</span>
              </label>
              <div v-if="hasLogin || form.createLogin" class="max-w-xs flex flex-col gap-1.5">
                <label for="editLoginRole" class="text-sm font-medium text-slate-700 dark:text-slate-200">Access role</label>
                <select id="editLoginRole" v-model="form.loginRole" :class="inputClass('loginRole')">
                  <option v-for="o in roleOptions" :key="o.value" :value="o.value">{{ o.label }}</option>
                </select>
              </div>
            </template>
          </section>
        </div>

        <!-- Documents -->
        <div v-else-if="step === 3 && editing" class="p-6 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 text-sm text-slate-500">
          Documents are managed on the employee's profile, in the <strong>Documents</strong> tab (upload, view and verify).
        </div>
        <div v-else-if="step === 3" class="space-y-4">
          <p class="text-sm text-slate-500">Optional — attach ID proof, contracts or certificates now, or upload them later from the profile. PDF, JPG or PNG up to 10 MB.</p>
          <div class="flex flex-wrap items-end gap-3">
            <div class="flex flex-col gap-1.5">
              <label for="docCategory" class="text-sm font-medium text-slate-700 dark:text-slate-200">Category</label>
              <select id="docCategory" v-model="docCategory" :class="inputClass('docCategory')">
                <option v-for="c in ['ID Proof', 'Educational', 'Contract', 'Tax', 'Certification']" :key="c" :value="c">{{ c }}</option>
              </select>
            </div>
            <label class="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#1989d9] text-white text-xs font-semibold cursor-pointer hover:bg-[#0e6db3]">
              <Upload class="w-4 h-4" /> Choose files
              <input type="file" multiple accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" class="hidden" @change="onFiles" />
            </label>
          </div>
          <p v-if="docError" class="text-xs font-medium text-rose-600">{{ docError }}</p>
          <ul v-if="documents.length" class="divide-y divide-slate-100 dark:divide-slate-800 rounded-2xl border border-slate-200 dark:border-slate-800">
            <li v-for="(doc, i) in documents" :key="i" class="flex items-center gap-3 px-4 py-3">
              <FileText class="w-4 h-4 text-slate-400 shrink-0" />
              <input v-model="doc.title" class="flex-1 min-w-0 text-sm bg-transparent border-b border-transparent focus:border-slate-300 focus:outline-hidden" />
              <select v-model="doc.category" class="text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1">
                <option v-for="c in ['ID Proof', 'Educational', 'Contract', 'Tax', 'Certification']" :key="c" :value="c">{{ c }}</option>
              </select>
              <span class="text-xs text-slate-400 w-16 text-right">{{ humanSize(doc.file.size) }}</span>
              <button class="p-1.5 rounded-lg text-slate-400 hover:text-rose-600" @click="removeDocument(i)"><Trash2 class="w-4 h-4" /></button>
            </li>
          </ul>
          <p v-else class="text-sm text-slate-400 italic">No documents added.</p>
        </div>

        <!-- Review -->
        <div v-else class="space-y-5">
          <section v-for="(stepSections, i) in sections" :key="i" v-show="stepSections.length">
            <div class="flex items-center justify-between mb-2">
              <h3 class="text-sm font-bold text-slate-900 dark:text-white">{{ steps[i]?.title }}</h3>
              <button class="flex items-center gap-1 text-xs font-semibold text-[#0e6db3]" @click="step = i"><Pencil class="w-3.5 h-3.5" /> Edit</button>
            </div>
            <dl class="grid grid-cols-2 md:grid-cols-4 gap-x-6 gap-y-3 text-sm">
              <template v-for="section in stepSections" :key="section.title">
                <template v-for="field in section.fields" :key="field.key">
                  <div v-if="!field.visible || field.visible()">
                    <dt class="text-xs text-slate-400">{{ field.label }}</dt>
                    <dd class="font-semibold text-slate-800 dark:text-slate-200 truncate">{{ displayValue(field) }}</dd>
                  </div>
                </template>
              </template>
            </dl>
          </section>
          <section v-if="!editing">
            <div class="flex items-center justify-between mb-2">
              <h3 class="text-sm font-bold text-slate-900 dark:text-white">Documents & login</h3>
              <button class="flex items-center gap-1 text-xs font-semibold text-[#0e6db3]" @click="step = 3"><Pencil class="w-3.5 h-3.5" /> Edit</button>
            </div>
            <p class="text-sm text-slate-600 dark:text-slate-300">{{ documents.length }} document(s) to upload.</p>
            <p class="text-sm text-slate-600 dark:text-slate-300">
              {{ form.createLogin ? `Login (${loginRoleLabel}) — credentials emailed to ${loginEmail}` : 'No login will be created now.' }}
            </p>
          </section>
          <p v-if="submitError" class="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 text-sm text-rose-700 dark:text-rose-300" role="alert">{{ submitError }}</p>
        </div>
      </div>

      <!-- Footer -->
      <div class="flex items-center justify-between gap-3 px-6 md:px-8 py-4 border-t border-slate-100 dark:border-slate-800">
        <template v-if="result">
          <button class="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold" @click="emit('close')">Close</button>
          <button class="px-5 py-2.5 rounded-xl bg-[#1989d9] text-white text-xs font-semibold" @click="viewProfile">View profile</button>
        </template>
        <template v-else-if="choosingDraft">
          <button class="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold" @click="emit('close')">Close</button>
        </template>
        <template v-else>
          <button
            class="flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 disabled:opacity-40"
            :disabled="step === 0" @click="back"
          >
            <ArrowLeft class="w-4 h-4" /> Back
          </button>
          <div class="flex items-center gap-2">
            <span v-if="!editing && draftSavedAt" class="hidden sm:inline text-[11px] text-slate-400 mr-1">
              Draft saved {{ savedTime }} — you can close and continue later, or onboard someone else meanwhile
            </span>
            <button
              v-if="steps[step]?.optional" class="px-4 py-2.5 rounded-xl text-xs font-semibold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              @click="step++"
            >
              Skip
            </button>
            <button
              v-if="step < steps.length - 1"
              class="flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#1989d9] hover:bg-[#0e6db3] text-white text-xs font-semibold shadow-md shadow-[#1989d9]/20"
              @click="next"
            >
              Next <ArrowRight class="w-4 h-4" />
            </button>
            <button
              v-else :disabled="isSaving"
              class="flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-md disabled:opacity-50"
              @click="submit"
            >
              <Check class="w-4 h-4" /> {{ isSaving ? 'Saving…' : editing ? 'Save changes' : 'Create employee' }}
            </button>
          </div>
        </template>
      </div>
    </div>
  </div>
</template>
