<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useForm } from 'vee-validate'
import { toTypedSchema } from '@vee-validate/zod'
import { z } from 'zod'
import {
  CalendarPlus,
  CheckCircle2,
  XCircle,
  CalendarCheck2,
  X,
  Calendar,
  Layers,
  Sparkles,
  ShieldAlert,
  Check,
  Building,
  Plus,
  Pencil,
  Trash2,
  Paperclip,
} from '@lucide/vue'
import { hrmsApi } from '@/redux/api/hrmsApi'
import { useApiQuery, useApiMutation, useAppSelector } from '@/redux/vueAdapter'
import type { LeaveRequest, Employee, LeaveTypePolicy, Holiday, LeaveBalance, Grade } from '@/types/hrms'
import FormInput from '@/components/forms/FormInput.vue'
import HalfDayPicker, { type HalfDaySession } from '@/components/leave/HalfDayPicker.vue'
import FormSelect from '@/components/forms/FormSelect.vue'
import FormTextarea from '@/components/forms/FormTextarea.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import LeaveEncashments from '@/components/leave/LeaveEncashments.vue'
import { apiBlob, type ApiError } from '@/services/apiClient'
import { usePermissions } from '@/composables/usePermissions'
import { useConfirmDialog } from '@/composables/useConfirmDialog'
import ListPagination from '@/components/common/ListPagination.vue'
import { usePaged } from '@/composables/usePaged'

const currentUser = useAppSelector((state) => state.auth.user)
// Access from Roles & Permissions: Leave Management row. Approve/Reject
// buttons follow each request's `canAct` (set by the approval workflow).
const { can } = usePermissions()
const canViewAllLeaves = computed(() => can('leaves', 'view'))
const canCreateLeaveSetup = computed(() => can('leaves', 'create'))
const canEditLeaveSetup = computed(() => can('leaves', 'edit'))
const canDeleteLeaveSetup = computed(() => can('leaves', 'delete'))
// Applying on behalf of other employees needs Write on Leave Management.
const canApplyForOthers = computed(() => can('leaves', 'create'))
// Signed-in user's employee record id (empty for admin-only logins).
const currentUserId = computed(() => currentUser.value?.employeeId || '')
const NO_PROFILE_MESSAGE = "Your login isn't linked to an employee profile."

// Redux Queries & Mutations
const { data: leaves } = useApiQuery<LeaveRequest[]>(hrmsApi.endpoints.getLeaveRequests)
const { data: employees } = useApiQuery<Employee[]>(hrmsApi.endpoints.getEmployees)
const { data: policies } = useApiQuery<LeaveTypePolicy[]>(hrmsApi.endpoints.getLeavePolicies)
const { data: holidays } = useApiQuery<Holiday[]>(hrmsApi.endpoints.getHolidays)
const { data: leaveBalances } = useApiQuery<LeaveBalance[]>(hrmsApi.endpoints.getLeaveBalances)
// Salary grades for per-grade leave quotas (e.g. L1 Junior 12 days, L2 Senior 15 days).
const { data: grades } = useApiQuery<Grade[]>(hrmsApi.endpoints.getGrades)
const sortedGrades = computed(() => [...(grades.value || [])].sort((a, b) => (a.level ?? 0) - (b.level ?? 0) || a.name.localeCompare(b.name)))

// Calendar year shown on the holiday tab: from the holidays themselves, else the current year.
const holidayYears = computed(() => {
  const years = new Set((holidays.value || []).map((h) => (h.date || '').slice(0, 4)).filter(Boolean))
  return years.size ? Array.from(years).sort().join(', ') : String(new Date().getFullYear())
})

const [applyLeave, { isLoading: isApplying }] = useApiMutation(hrmsApi.endpoints.applyLeave)
const [cancelLeave] = useApiMutation(hrmsApi.endpoints.cancelLeaveRequest)
const [updateLeaveStatus] = useApiMutation(hrmsApi.endpoints.updateLeaveStatus)

// Leave Policy Mutations (Admin Only)
const [addLeavePolicy, { isLoading: isSavingPolicy }] = useApiMutation(hrmsApi.endpoints.addLeavePolicy)
const [updateLeavePolicy] = useApiMutation(hrmsApi.endpoints.updateLeavePolicy)
const [deleteLeavePolicy] = useApiMutation(hrmsApi.endpoints.deleteLeavePolicy)

// Holiday Mutations (Admin Only)
const [addHoliday, { isLoading: isSavingHoliday }] = useApiMutation(hrmsApi.endpoints.addHoliday)
const [updateHoliday] = useApiMutation(hrmsApi.endpoints.updateHoliday)
const [deleteHoliday] = useApiMutation(hrmsApi.endpoints.deleteHoliday)

// Tab & Filter State
type LeaveTab = 'requests' | 'policies' | 'holidays' | 'encashment'
const activeTab = ref<LeaveTab>('requests')
const activeFilter = ref<'All' | 'Pending' | 'Approved' | 'Rejected' | 'Cancelled'>('All')
const isModalOpen = ref(false)
// Errors from submitting the leave form, shown inside the popup (not behind it).
const leaveFormError = ref('')
const notification = ref('')

const showNotification = (msg: string) => {
  notification.value = msg
  setTimeout(() => {
    notification.value = ''
  }, 3500)
}

const employeeOptions = computed(() => {
  return (employees.value || []).map((e) => ({
    value: e.id,
    label: `${e.firstName} ${e.lastName} (${e.department})`,
  }))
})

// Leave types come from the company's leave policies.
const leaveTypeOptions = computed(() => (policies.value || []).map((p) => ({ value: p.name, label: p.name })))

// Form Setup with VeeValidate + Zod
const leaveFormSchema = z
  .object({
    employeeId: z.string().min(1, 'Please select an employee'),
    leaveType: z.string().min(1, 'Please select a leave type'),
    startDate: z.string().min(1, 'Start date is required'),
    endDate: z.string().min(1, 'End date is required'),
    reason: z.string().min(8, 'Reason must be at least 8 characters explaining the leave'),
  })
  .refine((data) => new Date(data.endDate) >= new Date(data.startDate), {
    message: 'End date cannot be earlier than start date',
    path: ['endDate'],
  })
type LeaveFormValues = z.infer<typeof leaveFormSchema>

const { handleSubmit, resetForm, values: leaveValues } = useForm<LeaveFormValues>({
  validationSchema: toTypedSchema(leaveFormSchema),
  initialValues: {
    employeeId: '',
    leaveType: '',
    startDate: new Date().toISOString().split('T')[0],
    endDate: new Date().toISOString().split('T')[0],
    reason: '',
  },
})

// Half day: one working day, First half or Second half (leave types can switch it off).
const halfDay = ref(false)
const halfDaySession = ref<HalfDaySession>('First half')
const halfDayAvailable = computed(
  () =>
    !!leaveValues.startDate && leaveValues.startDate === leaveValues.endDate &&
    (policies.value || []).find((p) => p.name === leaveValues.leaveType)?.allowHalfDay !== false,
)
watch(halfDayAvailable, (ok) => !ok && (halfDay.value = false))
const resetHalfDay = () => {
  halfDay.value = false
  halfDaySession.value = 'First half'
}

const openRequestLeaveModal = () => {
  if (!canApplyForOthers.value && !currentUserId.value) {
    showNotification(NO_PROFILE_MESSAGE)
    return
  }
  const initialEmpId = canApplyForOthers.value ? '' : currentUserId.value
  resetForm({
    values: {
      employeeId: initialEmpId,
      leaveType: '',
      startDate: new Date().toISOString().split('T')[0],
      endDate: new Date().toISOString().split('T')[0],
      reason: '',
    },
  })
  leaveDocument.value = null
  leaveDocumentError.value = ''
  leaveFormError.value = ''
  resetHalfDay()
  isModalOpen.value = true
}

const onSubmit = handleSubmit(async (values) => {
  leaveFormError.value = ''
  const empId = values.employeeId || currentUserId.value
  const emp = (employees.value || []).find((e) => e.id === empId)
  if (!emp) {
    leaveFormError.value = empId ? 'Select a valid employee' : NO_PROFILE_MESSAGE
    return
  }
  const start = new Date(values.startDate)
  const end = new Date(values.endDate)
  const diffTime = Math.abs(end.getTime() - start.getTime())
  const days = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1
  const isHalf = halfDay.value && halfDayAvailable.value

  const { error } = await applyLeave({
    employeeId: empId,
    employeeName: `${emp.firstName} ${emp.lastName}`,
    department: emp.department,
    leaveType: values.leaveType as LeaveRequest['leaveType'],
    startDate: values.startDate,
    endDate: values.endDate,
    daysCount: isHalf ? 0.5 : days,
    ...(isHalf ? { halfDay: true, halfDaySession: halfDaySession.value } : {}),
    reason: values.reason,
    document: leaveDocument.value,
  })
  if (error) {
    leaveFormError.value = error?.data || 'The leave request could not be submitted'
    return
  }

  showNotification('Leave request submitted successfully for approval!')
  leaveDocument.value = null
  resetForm()
  isModalOpen.value = false
})

// Leave Management Read = every request the backend returns; otherwise the
// user's own requests plus any they can approve (e.g. their team's).
const scopedLeaves = computed(() => {
  const all = leaves.value || []
  if (canViewAllLeaves.value) return all
  const myId = currentUserId.value
  return all.filter((l) => (myId && l.employeeId === myId) || l.canAct)
})

const filteredLeaves = computed(() => {
  if (activeFilter.value === 'All') return scopedLeaves.value
  return scopedLeaves.value.filter((l) => l.status === activeFilter.value)
})

const { ask, cancel: cancelConfirm, confirm: confirmAction, dialogProps } = useConfirmDialog()

// The employee (or whoever applied for them) withdraws a pending leave.
const withdrawLeave = (leave: LeaveRequest) => {
  const dates = leave.startDate === leave.endDate ? leave.startDate : `${leave.startDate} to ${leave.endDate}`
  ask({
    title: 'Cancel this leave application?',
    message: `Are you sure you want to cancel the ${leave.leaveType} application for ${dates} (${leave.daysCount} day(s))? This can't be undone.`,
    confirmLabel: 'Yes, cancel it',
    cancelLabel: 'Keep it',
    loadingLabel: 'Cancelling…',
    tone: 'danger',
    fallbackError: 'Could not cancel the leave',
    onConfirm: async () => {
      const res = await cancelLeave(leave.id)
      if (!res.error) showNotification('Leave application cancelled')
      return res
    },
  })
}

const handleStatusChange = (leave: LeaveRequest, status: 'Approved' | 'Rejected') => {
  if (!leave.canAct) {
    showNotification('You are not an approver for this leave request.')
    return
  }
  const isApprove = status === 'Approved'
  ask({
    title: isApprove ? 'Approve leave request?' : 'Reject leave request?',
    message: `${isApprove ? 'Approve' : 'Reject'} ${leave.leaveType} leave for ${leave.employeeName}?`,
    confirmLabel: isApprove ? 'Approve' : 'Reject',
    loadingLabel: isApprove ? 'Approving…' : 'Rejecting…',
    tone: isApprove ? 'success' : 'danger',
    reasonLabel: isApprove ? undefined : 'Reason for rejecting',
    fallbackError: 'The leave request could not be updated',
    onConfirm: async (reason) => {
      const res = await updateLeaveStatus({ id: leave.id, status, remarks: reason || undefined })
      if (!res.error) showNotification(`Leave request marked as ${status}`)
      return res
    },
  })
}

// Summary Metrics
const pendingCount = computed(() => scopedLeaves.value.filter((l) => l.status === 'Pending').length)
const approvedCount = computed(() => scopedLeaves.value.filter((l) => l.status === 'Approved').length)

// ==========================================
// Policy Modal & Form (Admin Only)
// ==========================================
const isPolicyModalOpen = ref(false)
const isEditingPolicy = ref(false)
const policyErrors = ref<{ name?: string; form?: string }>({})
const editingPolicyId = ref<string | null>(null)
const policyForm = ref({
  name: '',
  totalAllowedPerYear: 0,
  maxCarryForwardDays: 0,
  accrualFrequency: 'Monthly' as 'Monthly' | 'Quarterly' | 'Yearly',
  paid: true,
  description: '',
  // gradeId -> days per year ('' = use the default above)
  gradeQuotas: {} as Record<string, number | ''>,
  requiresDocument: false,
  documentAfterDays: 0,
  encashable: false,
  maxEncashDays: '' as number | '',
  approvalFlow: 'Manager, then HR' as NonNullable<LeaveTypePolicy['approvalFlow']>,
  // Who can apply ('' = everyone)
  applicableGender: '' as '' | 'Male' | 'Female',
  applicableMaritalStatus: '' as '' | 'Married',
})
// Settings -> Company settings can turn leave encashment off for the company.
const encashmentEnabled = computed(() => currentUser.value?.features?.leaveEncashment !== false)
const policyRulesPayload = () => ({
  requiresDocument: policyForm.value.requiresDocument,
  documentAfterDays: Number(policyForm.value.documentAfterDays) || 0,
  encashable: policyForm.value.encashable,
  maxEncashDays: policyForm.value.maxEncashDays === '' ? null : Number(policyForm.value.maxEncashDays),
  approvalFlow: policyForm.value.approvalFlow,
  applicableGender: policyForm.value.applicableGender,
  applicableMaritalStatus: policyForm.value.applicableMaritalStatus,
})

// Supporting document for the leave being applied (e.g. a medical certificate).
const leaveDocument = ref<File | null>(null)
const leaveDocumentError = ref('')
const onLeaveDocument = (event: Event) => {
  const file = (event.target as HTMLInputElement).files?.[0] || null
  leaveDocumentError.value = ''
  if (file && !['application/pdf', 'image/jpeg', 'image/png'].includes(file.type)) {
    leaveDocumentError.value = 'Only PDF, JPG or PNG files are allowed'
    leaveDocument.value = null
    return
  }
  if (file && file.size > 10 * 1048576) {
    leaveDocumentError.value = 'The file must be smaller than 10 MB'
    leaveDocument.value = null
    return
  }
  leaveDocument.value = file
}
const openLeaveDocument = async (id: string) => {
  const tab = window.open('', '_blank')
  try {
    const blob = await apiBlob(`/app/leave_requests/${id}/document`)
    const url = URL.createObjectURL(blob)
    if (tab) tab.location.href = url
    else window.location.href = url
  } catch (err) {
    tab?.close()
    showNotification((err as ApiError).data || 'Could not open the document')
  }
}
const gradeQuotaPayload = () =>
  Object.entries(policyForm.value.gradeQuotas)
    .filter(([, quota]) => quota !== '' && quota !== null && quota !== undefined)
    .map(([gradeId, quota]) => ({ gradeId, quota: Number(quota) }))

const openAddPolicyModal = () => {
  if (!canCreateLeaveSetup.value) return
  isEditingPolicy.value = false
  editingPolicyId.value = null
  policyForm.value = {
    name: '',
    totalAllowedPerYear: 0,
    maxCarryForwardDays: 0,
    accrualFrequency: 'Monthly',
    paid: true,
    description: '',
    gradeQuotas: {},
    requiresDocument: false,
    documentAfterDays: 0,
    encashable: false,
    maxEncashDays: '',
    approvalFlow: 'Manager, then HR',
    applicableGender: '',
    applicableMaritalStatus: '',
  }
  policyErrors.value = {}
  isPolicyModalOpen.value = true
}

const openEditPolicyModal = (p: LeaveTypePolicy) => {
  if (!canEditLeaveSetup.value) return
  isEditingPolicy.value = true
  editingPolicyId.value = p.id
  policyForm.value = {
    name: p.name,
    totalAllowedPerYear: p.totalAllowedPerYear,
    maxCarryForwardDays: p.maxCarryForwardDays,
    accrualFrequency: p.accrualFrequency,
    paid: p.paid ?? (p.name !== 'Unpaid'),
    description: p.description || '',
    gradeQuotas: Object.fromEntries((p.gradeQuotas || []).map((q) => [q.gradeId, q.quota])),
    requiresDocument: !!p.requiresDocument,
    documentAfterDays: p.documentAfterDays || 0,
    encashable: !!p.encashable,
    maxEncashDays: p.maxEncashDays ?? '',
    approvalFlow: p.approvalFlow || 'Manager, then HR',
    applicableGender: p.applicableGender || '',
    applicableMaritalStatus: p.applicableMaritalStatus || '',
  }
  policyErrors.value = {}
  isPolicyModalOpen.value = true
}

const handleSavePolicy = async () => {
  if (!(isEditingPolicy.value ? canEditLeaveSetup.value : canCreateLeaveSetup.value)) return
  policyErrors.value = policyForm.value.name.trim() ? {} : { name: 'Enter the policy name' }
  if (policyErrors.value.name) return

  let res: { error?: unknown }
  if (isEditingPolicy.value && editingPolicyId.value) {
    res = await updateLeavePolicy({
      id: editingPolicyId.value,
      updates: {
        name: policyForm.value.name.trim(),
        totalAllowedPerYear: Number(policyForm.value.totalAllowedPerYear),
        maxCarryForwardDays: Number(policyForm.value.maxCarryForwardDays),
        accrualFrequency: policyForm.value.accrualFrequency,
        paid: policyForm.value.paid,
        carryForwardAllowed: Number(policyForm.value.maxCarryForwardDays) > 0,
        description: policyForm.value.description.trim(),
        gradeQuotas: gradeQuotaPayload(),
        ...policyRulesPayload(),
      },
    })
  } else {
    res = await addLeavePolicy({
      name: policyForm.value.name.trim(),
      totalAllowedPerYear: Number(policyForm.value.totalAllowedPerYear),
      maxCarryForwardDays: Number(policyForm.value.maxCarryForwardDays),
      accrualFrequency: policyForm.value.accrualFrequency,
      paid: policyForm.value.paid,
      carryForwardAllowed: Number(policyForm.value.maxCarryForwardDays) > 0,
      description: policyForm.value.description.trim(),
      gradeQuotas: gradeQuotaPayload(),
      ...policyRulesPayload(),
    })
  }
  if (res.error) {
    policyErrors.value = { form: (res.error as ApiError).data || 'The policy could not be saved' }
    return
  }
  showNotification(`Leave policy "${policyForm.value.name}" ${isEditingPolicy.value ? 'updated' : 'added'}`)
  isPolicyModalOpen.value = false
}

const handleDeletePolicy = (p: LeaveTypePolicy) => {
  if (!canDeleteLeaveSetup.value) return
  ask({
    title: 'Delete leave policy?',
    message: `Are you sure you want to delete leave policy "${p.name}"?`,
    confirmLabel: 'Delete policy',
    loadingLabel: 'Deleting…',
    tone: 'danger',
    fallbackError: 'Could not delete leave policy',
    onConfirm: async () => {
      const res = await deleteLeavePolicy(p.id)
      if (!res.error) showNotification(`Leave policy "${p.name}" deleted.`)
      return res
    },
  })
}

// ==========================================
// Holiday Modal & Form (Admin Only)
// ==========================================
const isHolidayModalOpen = ref(false)
// Shown inside the form, in red, next to the field (not as the page banner).
const holidayErrors = ref<{ name?: string; date?: string; form?: string }>({})
const isEditingHoliday = ref(false)
const editingHolidayId = ref<string | null>(null)
const holidayForm = ref({
  name: '',
  date: new Date().toISOString().split('T')[0] ?? '',
  type: 'National' as 'Public' | 'National' | 'Optional',
})

const openAddHolidayModal = () => {
  if (!canCreateLeaveSetup.value) return
  isEditingHoliday.value = false
  editingHolidayId.value = null
  holidayForm.value = {
    name: '',
    date: new Date().toISOString().split('T')[0] ?? '',
    type: 'National',
  }
  holidayErrors.value = {}
  isHolidayModalOpen.value = true
}

const openEditHolidayModal = (h: Holiday) => {
  if (!canEditLeaveSetup.value) return
  isEditingHoliday.value = true
  editingHolidayId.value = h.id
  holidayForm.value = {
    name: h.name,
    date: h.date,
    type: (h.type as any) || 'National',
  }
  holidayErrors.value = {}
  isHolidayModalOpen.value = true
}

const handleSaveHoliday = async () => {
  if (!(isEditingHoliday.value ? canEditLeaveSetup.value : canCreateLeaveSetup.value)) return
  holidayErrors.value = {
    name: holidayForm.value.name.trim() ? undefined : 'Enter the holiday name',
    date: holidayForm.value.date ? undefined : 'Pick the holiday date',
  }
  if (holidayErrors.value.name || holidayErrors.value.date) return
  const dayOfWeek = new Date(holidayForm.value.date).toLocaleDateString('en-US', { weekday: 'long' })

  let res: { error?: unknown }
  if (isEditingHoliday.value && editingHolidayId.value) {
    res = await updateHoliday({
      id: editingHolidayId.value,
      updates: {
        name: holidayForm.value.name.trim(),
        date: holidayForm.value.date,
        type: holidayForm.value.type,
        dayOfWeek,
      },
    })
  } else {
    res = await addHoliday({
      name: holidayForm.value.name.trim(),
      date: holidayForm.value.date,
      type: holidayForm.value.type,
      dayOfWeek,
    })
  }
  if (res.error) {
    holidayErrors.value = { form: (res.error as ApiError).data || 'The holiday could not be saved' }
    return
  }
  showNotification(`Holiday "${holidayForm.value.name}" ${isEditingHoliday.value ? 'updated' : 'added to calendar'}`)
  isHolidayModalOpen.value = false
}

const handleDeleteHoliday = (h: Holiday) => {
  if (!canDeleteLeaveSetup.value) return
  ask({
    title: 'Delete holiday?',
    message: `Are you sure you want to delete holiday "${h.name}"?`,
    confirmLabel: 'Delete holiday',
    loadingLabel: 'Deleting…',
    tone: 'danger',
    fallbackError: 'Could not delete holiday',
    onConfirm: async () => {
      const res = await deleteHoliday(h.id)
      if (!res.error) showNotification(`Holiday "${h.name}" removed from calendar.`)
      return res
    },
  })
}

// /leaves?apply=YYYY-MM-DD (from the attendance calendar) opens the form for
// the signed-in employee on that day.
const route = useRoute()
const router = useRouter()
watch(
  () => route.query.apply,
  (date) => {
    if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return
    router.replace({ query: { ...route.query, apply: undefined } })
    if (!currentUserId.value) return showNotification(NO_PROFILE_MESSAGE)
    resetForm({ values: { employeeId: currentUserId.value, leaveType: '', startDate: date, endDate: date, reason: '' } })
    leaveDocument.value = null
    leaveDocumentError.value = ''
    leaveFormError.value = ''
    resetHalfDay()
    isModalOpen.value = true
  },
  { immediate: true },
)

// Pagination (MOM #24)
const { page: pageLeaves, pageItems: pageItemsLeaves, total: totalLeaves, pageSize: pageSizeLeaves, needed: neededLeaves } = usePaged(filteredLeaves, 15)
const { page: pageHolidays, pageItems: pageItemsHolidays, total: totalHolidays, pageSize: pageSizeHolidays, needed: neededHolidays } = usePaged(holidays, 15)
</script>

<template>
  <div class="space-y-6 max-w-7xl mx-auto">
    <!-- Header -->
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div>
        <h1 class="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
          Leave Management
        </h1>
        <p class="text-xs text-slate-500 dark:text-slate-400 mt-1">
          Review time-off balances, request absences, manage leave policies, and view the holiday calendar
        </p>
      </div>

      <button
        @click="openRequestLeaveModal"
        class="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#1989d9] hover:bg-[#0e6db3] text-white font-semibold text-xs shadow-md shadow-[#1989d9]/20 active:scale-95 transition-all self-start cursor-pointer"
      >
        <CalendarPlus class="w-4 h-4" />
        <span>Request Leave</span>
      </button>
    </div>

    <!-- Alert Message -->
    <div
      v-if="notification"
      class="flex items-center gap-2 p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-sm font-medium animate-fadeIn"
    >
      <CheckCircle2 class="w-5 h-5 text-emerald-500 shrink-0" />
      <span>{{ notification }}</span>
    </div>

    <!-- Leave Balance KPI Cards -->
    <div class="grid grid-cols-2 md:grid-cols-4 gap-4">
      <!-- My leave balances (from the backend) -->
      <div
        v-for="balance in leaveBalances || []"
        :key="balance.policyId"
        class="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs"
      >
        <div class="flex items-center justify-between text-slate-400">
          <span class="text-xs font-semibold">{{ balance.leaveType }}</span>
          <CalendarCheck2 class="w-4 h-4 text-[#1989d9]" />
        </div>
        <p class="text-2xl font-black text-slate-900 dark:text-white mt-1">{{ balance.available }} Days</p>
        <p class="text-[10px] text-slate-400 mt-0.5">
          {{ balance.used }} taken • {{ balance.allocated }} allowance<span v-if="balance.pending > 0"> • {{ balance.pending }} pending</span>
        </p>
      </div>
      <div
        v-if="currentUserId && !(leaveBalances || []).length"
        class="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs flex items-center text-xs text-slate-400"
      >
        No leave balances yet
      </div>
      <div
        v-else-if="!currentUserId"
        class="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 flex items-center text-xs text-slate-500"
      >
        Your login isn't linked to an employee profile, so there's no personal leave balance to show.
      </div>

      <div class="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs">
        <div class="flex items-center justify-between text-slate-400">
          <span class="text-xs font-semibold">Pending Approvals</span>
          <ShieldAlert class="w-4 h-4 text-amber-500" />
        </div>
        <p class="text-2xl font-black text-amber-600 dark:text-amber-400 mt-1">{{ pendingCount }}</p>
        <p class="text-[10px] text-slate-400 mt-0.5">Awaiting manager action</p>
      </div>

      <div class="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs">
        <div class="flex items-center justify-between text-slate-400">
          <span class="text-xs font-semibold">Total Approved</span>
          <CheckCircle2 class="w-4 h-4 text-[#1989d9]" />
        </div>
        <p class="text-2xl font-black text-[#0e6db3] dark:text-[#38a5e4] mt-1">{{ approvedCount }}</p>
        <p class="text-[10px] text-slate-400 mt-0.5">All approved requests shown</p>
      </div>
    </div>

    <!-- Section + status filter as dropdowns (one compact row) -->
    <div class="flex flex-wrap items-end gap-3 border-b border-slate-200 dark:border-slate-800 pb-3" data-section="leave-nav">
      <label class="text-[11px] font-bold uppercase tracking-wide text-slate-400">
        Show
        <select v-model="activeTab" aria-label="Leave section" class="mt-1 block w-60 normal-case tracking-normal px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 cursor-pointer focus:outline-hidden focus:border-[#1989d9]">
          <option value="requests">Applications & Requests ({{ scopedLeaves?.length || 0 }})</option>
          <option value="policies">Leave Policies ({{ policies?.length || 0 }})</option>
          <option value="holidays">Holiday Calendar ({{ holidays?.length || 0 }})</option>
          <option v-if="encashmentEnabled" value="encashment">Encashment</option>
        </select>
      </label>
      <label v-if="activeTab === 'requests'" class="text-[11px] font-bold uppercase tracking-wide text-slate-400">
        Status
        <select v-model="activeFilter" aria-label="Status" class="mt-1 block w-36 normal-case tracking-normal px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 cursor-pointer focus:outline-hidden focus:border-[#1989d9]">
          <option v-for="filter in ['All', 'Pending', 'Approved', 'Rejected', 'Cancelled'] as const" :key="filter" :value="filter">{{ filter }}</option>
        </select>
      </label>
    </div>

    <LeaveEncashments v-if="activeTab === 'encashment' && encashmentEnabled" />

    <!-- TAB 1: LEAVE APPLICATIONS -->
    <div v-if="activeTab === 'requests'" class="space-y-4">
      <!-- Requests Table -->
      <div class="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs overflow-hidden">
        <div class="overflow-x-auto">
          <table class="w-full text-left border-collapse">
            <thead>
              <tr class="border-b border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <th class="py-3.5 px-6">Employee</th>
                <th class="py-3.5 px-6">Leave Type</th>
                <th class="py-3.5 px-6">Duration</th>
                <th class="py-3.5 px-6">Days</th>
                <th class="py-3.5 px-6">Reason</th>
                <th class="py-3.5 px-6">Status</th>
                <th class="py-3.5 px-6 text-right">Actions</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
              <tr v-if="filteredLeaves.length === 0">
                <td colspan="7" class="py-12 text-center text-slate-400 text-xs">
                  No leave requests found for this filter.
                </td>
              </tr>
              <tr
                v-for="leave in pageItemsLeaves"
                :key="leave.id"
                class="hover:bg-slate-50/60 dark:hover:bg-slate-800/40 transition-colors"
              >
                <td class="py-4 px-6 font-semibold text-slate-900 dark:text-white text-xs">
                  <div>
                    <p>{{ leave.employeeName }}</p>
                    <p class="text-[11px] text-slate-400 font-normal">{{ leave.department }}</p>
                  </div>
                </td>
                <td class="py-4 px-6 text-xs text-slate-700 dark:text-slate-300 font-medium">
                  {{ leave.leaveType }}
                </td>
                <td class="py-4 px-6 text-xs text-slate-500 dark:text-slate-400 font-mono">
                  {{ leave.startDate }} &rarr; {{ leave.endDate }}
                </td>
                <td class="py-4 px-6 text-xs font-bold text-slate-800 dark:text-slate-200 font-mono">
                  {{ leave.daysCount }} days<span v-if="leave.halfDay" class="block text-[10px] font-semibold text-slate-400">{{ leave.halfDaySession }}</span>
                </td>
                <td class="py-4 px-6 text-xs text-slate-600 dark:text-slate-300 max-w-xs">
                  <p class="truncate">{{ leave.reason }}</p>
                  <p v-if="leave.rejectionReason" class="mt-1 text-rose-600 dark:text-rose-400 break-words" data-rejection-reason>Rejected: {{ leave.rejectionReason }}</p>
                  <p v-if="leave.waitingFor" class="text-xs text-amber-600 dark:text-amber-400" data-waiting-for>Waiting for: {{ leave.waitingFor }}</p>
                  <button v-if="leave.hasDocument" type="button" class="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-[#1989d9] hover:underline cursor-pointer" @click="openLeaveDocument(leave.id)">
                    <Paperclip class="w-3 h-3" /> View document
                  </button>
                </td>
                <td class="py-4 px-6">
                  <span
                    :class="[
                      'px-2.5 py-1 rounded-md text-xs font-semibold',
                      leave.status === 'Approved'
                        ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400'
                        : leave.status === 'Pending'
                        ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400'
                        : leave.status === 'Cancelled'
                        ? 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                        : 'bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400'
                    ]"
                  >
                    {{ leave.status }}
                  </span>
                </td>
                <td class="py-4 px-6 text-right">
                  <div v-if="leave.status === 'Pending' && leave.canAct" class="flex items-center justify-end gap-1.5">
                    <button
                      @click="handleStatusChange(leave, 'Approved')"
                      title="Approve Leave"
                      class="p-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 hover:bg-emerald-100 transition-colors cursor-pointer"
                    >
                      <Check class="w-4 h-4" />
                    </button>
                    <button
                      @click="handleStatusChange(leave, 'Rejected')"
                      title="Reject Leave"
                      class="p-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/60 text-rose-600 hover:bg-rose-100 transition-colors cursor-pointer"
                    >
                      <XCircle class="w-4 h-4" />
                    </button>
                  </div>
                  <span v-else-if="leave.status === 'Pending' && !leave.canCancel" class="text-xs text-amber-500 font-medium">Awaiting Approval</span>
                  <span v-else-if="leave.status !== 'Pending'" class="text-xs text-slate-400">Archived</span>
                  <button
                    v-if="leave.canCancel" type="button" data-cancel-leave
                    class="ml-1.5 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-rose-50 hover:text-rose-600 hover:border-rose-200 dark:hover:bg-rose-950/40 cursor-pointer"
                    @click="withdrawLeave(leave)"
                  >Cancel</button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <ListPagination v-if="neededLeaves" v-model:page="pageLeaves" :total="totalLeaves" :page-size="pageSizeLeaves" />
      </div>
    </div>

    <!-- TAB 2: LEAVE POLICIES -->
    <div v-if="activeTab === 'policies'" class="space-y-4">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
        <div>
          <h2 class="text-base font-bold text-slate-900 dark:text-white">Company Leave Policies</h2>
          <p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Accrual rules, carry-forward allowances, and entitlement quotas</p>
        </div>

        <button
          v-if="canCreateLeaveSetup"
          @click="openAddPolicyModal"
          class="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#1989d9] hover:bg-[#0e6db3] text-white font-semibold text-xs shadow-md shadow-[#1989d9]/20 active:scale-95 transition-all cursor-pointer"
        >
          <Plus class="w-4 h-4" />
          <span>Add Leave Policy</span>
        </button>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div
          v-for="policy in policies"
          :key="policy.id"
          class="p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-4 hover:border-[#1989d9]/40 transition-colors relative group"
        >
          <div class="flex items-center justify-between">
            <span class="p-2.5 rounded-xl bg-[#1989d9]/10 text-[#0e6db3] dark:text-[#38a5e4]">
              <Layers class="w-5 h-5" />
            </span>
            <div class="flex items-center gap-1.5">
              <span class="text-[11px] font-bold px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400">
                {{ policy.paid !== false && policy.name !== 'Unpaid' ? 'Paid Time-Off' : 'Unpaid' }}
              </span>
              <div v-if="canEditLeaveSetup || canDeleteLeaveSetup" class="flex items-center gap-1 opacity-80 group-hover:opacity-100 transition-opacity">
                <button
                  v-if="canEditLeaveSetup"
                  @click="openEditPolicyModal(policy)"
                  title="Edit Policy"
                  class="p-1 rounded-lg text-slate-400 hover:text-[#0e6db3] dark:hover:text-[#38a5e4] hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Pencil class="w-3.5 h-3.5" />
                </button>
                <button
                  v-if="canDeleteLeaveSetup"
                  @click="handleDeletePolicy(policy)"
                  title="Delete Policy"
                  class="p-1 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Trash2 class="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          <div>
            <h3 class="text-base font-bold text-slate-900 dark:text-white">{{ policy.name }} Leave</h3>
            <p v-if="policy.applicableGender || policy.applicableMaritalStatus" class="text-[11px] font-semibold text-violet-600 dark:text-violet-300 mt-0.5" data-eligibility>
              Only {{ [policy.applicableMaritalStatus, policy.applicableGender].filter(Boolean).join(' ').toLowerCase() }} employees
            </p>
            <p class="text-2xl font-black text-[#0e6db3] dark:text-[#38a5e4] mt-1 font-mono">
              {{ policy.totalAllowedPerYear }} Days <span class="text-xs font-normal text-slate-400">/ year</span>
            </p>
            <div v-if="policy.gradeQuotas?.length" class="flex flex-wrap gap-1.5 mt-2">
              <span
                v-for="q in policy.gradeQuotas" :key="q.gradeId"
                class="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-[#1989d9]/10 text-[#0e6db3] dark:text-[#38a5e4]"
              >{{ q.grade }}: {{ q.quota }} days</span>
            </div>
          </div>

          <div class="space-y-2 pt-3 border-t border-slate-100 dark:border-slate-800/80 text-xs">
            <div class="flex justify-between py-1">
              <span class="text-slate-400">Carry Forward Limit</span>
              <span class="font-bold text-slate-800 dark:text-slate-200">{{ policy.maxCarryForwardDays }} Days</span>
            </div>
            <div class="flex justify-between py-1">
              <span class="text-slate-400">Accrual Frequency</span>
              <span class="font-bold text-slate-800 dark:text-slate-200">{{ policy.accrualFrequency }}</span>
            </div>
            <p class="text-[11px] text-slate-400 pt-1 border-t border-slate-100 dark:border-slate-800/60">
              {{ policy.description || '—' }}
            </p>
          </div>
        </div>
      </div>
    </div>

    <!-- TAB 3: HOLIDAY CALENDAR -->
    <div v-if="activeTab === 'holidays'" class="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs overflow-hidden">
      <div class="p-6 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 class="text-base font-bold text-slate-900 dark:text-white">Corporate Holiday Calendar ({{ holidayYears }})</h2>
          <p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Official company-wide non-working holidays and national observances</p>
        </div>

        <button
          v-if="canCreateLeaveSetup"
          @click="openAddHolidayModal"
          class="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#1989d9] hover:bg-[#0e6db3] text-white font-semibold text-xs shadow-md shadow-[#1989d9]/20 active:scale-95 transition-all self-start sm:self-auto cursor-pointer"
        >
          <Plus class="w-4 h-4" />
          <span>Add Holiday</span>
        </button>
      </div>

      <div class="overflow-x-auto">
        <table class="w-full text-left border-collapse">
          <thead>
            <tr class="border-b border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <th class="py-3.5 px-6">Holiday Name</th>
              <th class="py-3.5 px-6">Date</th>
              <th class="py-3.5 px-6">Day of Week</th>
              <th class="py-3.5 px-6">Classification</th>
              <th class="py-3.5 px-6">Attendance</th>
              <th v-if="canEditLeaveSetup || canDeleteLeaveSetup" class="py-3.5 px-6 text-right">Actions</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
            <tr
              v-for="holiday in pageItemsHolidays"
              :key="holiday.id"
              class="hover:bg-slate-50/60 dark:hover:bg-slate-800/40 transition-colors"
            >
              <td class="py-4 px-6 font-semibold text-slate-900 dark:text-white text-xs">
                {{ holiday.name }}
              </td>
              <td class="py-4 px-6 text-xs text-slate-600 dark:text-slate-300 font-mono">
                {{ holiday.date }}
              </td>
              <td class="py-4 px-6 text-xs text-slate-500 dark:text-slate-400">
                {{ holiday.dayOfWeek || new Date(holiday.date).toLocaleDateString('en-US', { weekday: 'long' }) }}
              </td>
              <td class="py-4 px-6">
                <span class="px-2 py-0.5 rounded text-[11px] font-semibold bg-[#1989d9]/10 text-[#0e6db3] dark:text-[#38a5e4] border border-[#1989d9]/20">
                  {{ holiday.type }}
                </span>
              </td>
              <td class="py-4 px-6">
                <span
                  :class="[
                    'px-2.5 py-0.5 rounded-full text-[10px] font-bold',
                    (holiday.type || '').toLowerCase() === 'optional'
                      ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400'
                      : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400'
                  ]"
                >
                  {{ (holiday.type || '').toLowerCase() === 'optional' ? 'Optional holiday' : 'Company holiday' }}
                </span>
              </td>
              <td v-if="canEditLeaveSetup || canDeleteLeaveSetup" class="py-4 px-6 text-right">
                <div class="flex items-center justify-end gap-1.5">
                  <button
                    v-if="canEditLeaveSetup"
                    @click="openEditHolidayModal(holiday)"
                    title="Edit Holiday"
                    class="p-1.5 rounded-lg text-slate-400 hover:text-[#0e6db3] dark:hover:text-[#38a5e4] hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <Pencil class="w-3.5 h-3.5" />
                  </button>
                  <button
                    v-if="canDeleteLeaveSetup"
                    @click="handleDeleteHoliday(holiday)"
                    title="Delete Holiday"
                    class="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <Trash2 class="w-3.5 h-3.5" />
                  </button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <ListPagination v-if="neededHolidays" v-model:page="pageHolidays" :total="totalHolidays" :page-size="pageSizeHolidays" />
    </div>

    <!-- Modal: Request Leave Dialog -->
    <div
      v-if="isModalOpen"
      class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-fadeIn"
    >
      <div class="w-full max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain max-w-lg bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl p-6 md:p-8 animate-scaleUp">
        <div class="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h2 class="text-lg font-bold text-slate-900 dark:text-white">Apply for Time Off</h2>
            <!-- <p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Submit request verified by Zod schema</p> -->
          </div>
          <button
            @click="isModalOpen = false"
            class="p-2 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X class="w-5 h-5" />
          </button>
        </div>

        <form @submit="onSubmit" class="space-y-4 mt-4">
          <FormSelect
            v-if="canApplyForOthers"
            name="employeeId"
            label="Employee"
            :options="employeeOptions"
            required
          />

          <FormSelect
            name="leaveType"
            label="Leave Type"
            :options="leaveTypeOptions"
            required
          />

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormInput name="startDate" type="date" label="Start Date" required />
            <FormInput name="endDate" type="date" label="End Date" required />
          </div>
          <HalfDayPicker v-model:half-day="halfDay" v-model:session="halfDaySession" :available="halfDayAvailable" />

          <FormTextarea
            name="reason"
            label="Reason for Absence"
            placeholder="Brief reason for your time-off request..."
            required
          />

          <div>
            <label class="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5" for="leaveDocument">
              Supporting document <span class="font-normal text-slate-400">(PDF/JPG/PNG — needed for some leave types, e.g. long sick leave)</span>
            </label>
            <input id="leaveDocument" type="file" accept="application/pdf,image/jpeg,image/png" class="block w-full text-xs text-slate-600 dark:text-slate-300 file:mr-3 file:px-3 file:py-2 file:rounded-xl file:border-0 file:bg-slate-100 dark:file:bg-slate-800 file:text-xs file:font-semibold" @change="onLeaveDocument" />
            <p v-if="leaveDocumentError" class="mt-1 text-[11px] font-semibold text-rose-600">{{ leaveDocumentError }}</p>
          </div>

          <p v-if="leaveFormError" role="alert" data-leave-form-error class="px-3 py-2 rounded-xl text-xs font-semibold bg-rose-50 text-rose-600 border border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-900/60">{{ leaveFormError }}</p>

          <div class="flex items-center justify-end gap-3 pt-4 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              @click="isModalOpen = false"
              class="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              :disabled="isApplying"
              class="px-5 py-2.5 rounded-xl bg-[#1989d9] hover:bg-[#0e6db3] text-white font-semibold text-xs shadow-md shadow-[#1989d9]/20 active:scale-95 transition-all disabled:opacity-50 cursor-pointer"
            >
              {{ isApplying ? 'Submitting...' : 'Submit Leave Application' }}
            </button>
          </div>
        </form>
      </div>
    </div>

    <!-- Modal: Add / Edit Policy Dialog (Admin Only) -->
    <div
      v-if="isPolicyModalOpen"
      class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-fadeIn"
    >
      <div class="w-full max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain max-w-lg bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl p-6 md:p-8 animate-scaleUp">
        <div class="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h2 class="text-lg font-bold text-slate-900 dark:text-white">
              {{ isEditingPolicy ? 'Edit Leave Policy' : 'Create Leave Policy' }}
            </h2>
            <p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Configure annual entitlement quotas and accrual rules
            </p>
          </div>
          <button
            @click="isPolicyModalOpen = false"
            class="p-2 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X class="w-5 h-5" />
          </button>
        </div>

        <div class="space-y-4 mt-6">
          <div>
            <label class="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Policy / Leave Type Name <span class="text-rose-500">*</span>
            </label>
            <input
              v-model="policyForm.name"
              type="text"
              placeholder="e.g. Parental, Bereavement, Sabbatical"
              class="w-full px-3.5 py-2.5 text-xs bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-hidden focus:border-[#1989d9] text-slate-800 dark:text-slate-200"
              :class="policyErrors.name && '!border-rose-400 dark:!border-rose-500 !bg-rose-50/60 dark:!bg-rose-950/20'"
              :aria-invalid="!!policyErrors.name"
            />
            <p v-if="policyErrors.name" class="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400" role="alert">{{ policyErrors.name }}</p>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label class="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Total Allowed / Year (Days) <span class="text-rose-500">*</span>
              </label>
              <input
                v-model.number="policyForm.totalAllowedPerYear"
                type="number"
                min="0"
                class="w-full px-3.5 py-2.5 text-xs bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-hidden focus:border-[#1989d9] text-slate-800 dark:text-slate-200"
              />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Carry Forward Limit (Days)
              </label>
              <input
                v-model.number="policyForm.maxCarryForwardDays"
                type="number"
                min="0"
                class="w-full px-3.5 py-2.5 text-xs bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-hidden focus:border-[#1989d9] text-slate-800 dark:text-slate-200"
              />
            </div>
          </div>
          <!-- Yearly quota per salary grade -->
          <div v-if="sortedGrades.length" class="space-y-2">
            <div>
              <p class="text-xs font-semibold text-slate-700 dark:text-slate-300">Quota by salary grade <span class="font-normal text-slate-400">(optional)</span></p>
              <p class="text-[11px] text-slate-400 mt-0.5">Leave a grade blank to use the default of {{ policyForm.totalAllowedPerYear || 0 }} days.</p>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <label
                v-for="g in sortedGrades" :key="g.id"
                class="flex items-center justify-between gap-3 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700"
              >
                <span class="text-xs font-semibold text-slate-700 dark:text-slate-200 truncate">{{ g.name }}</span>
                <span class="flex items-center gap-1.5 shrink-0">
                  <input
                    v-model="policyForm.gradeQuotas[g.id]" type="number" min="0" max="366" step="0.5"
                    :placeholder="String(policyForm.totalAllowedPerYear || 0)" :aria-label="`${g.name} days per year`"
                    class="w-20 px-2.5 py-1.5 text-xs text-right bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-hidden focus:border-[#1989d9]"
                  />
                  <span class="text-[11px] text-slate-400">days</span>
                </span>
              </label>
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label class="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Accrual Frequency
              </label>
              <select
                v-model="policyForm.accrualFrequency"
                class="w-full px-3.5 py-2.5 text-xs bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-hidden text-slate-700 dark:text-slate-200"
              >
                <option value="Monthly">Monthly</option>
                <option value="Quarterly">Quarterly</option>
                <option value="Yearly">Yearly</option>
              </select>
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Paid / Unpaid Status
              </label>
              <select
                v-model="policyForm.paid"
                class="w-full px-3.5 py-2.5 text-xs bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-hidden text-slate-700 dark:text-slate-200"
              >
                <option :value="true">Paid Leave</option>
                <option :value="false">Unpaid Leave</option>
              </select>
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div class="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2">
              <label class="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                <input v-model="policyForm.requiresDocument" type="checkbox" class="rounded" /> Needs supporting document
              </label>
              <label v-if="policyForm.requiresDocument" class="flex items-center gap-2 text-[11px] text-slate-500">
                For leave longer than
                <input v-model="policyForm.documentAfterDays" type="number" min="0" step="0.5" aria-label="Document after days" class="w-16 px-2 py-1 text-xs text-right bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg" />
                day(s)
              </label>
            </div>
            <div v-if="encashmentEnabled" class="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2">
              <label class="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                <input v-model="policyForm.encashable" type="checkbox" class="rounded" /> Can be encashed
              </label>
              <label v-if="policyForm.encashable" class="flex items-center gap-2 text-[11px] text-slate-500">
                Max per year
                <input v-model="policyForm.maxEncashDays" type="number" min="0.5" step="0.5" placeholder="No limit" aria-label="Max encash days" class="w-20 px-2 py-1 text-xs text-right bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg" />
                day(s)
              </label>
            </div>
          </div>

          <div class="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2" data-policy-eligibility>
            <p class="text-xs font-semibold text-slate-700 dark:text-slate-200">Who can apply</p>
            <div class="grid grid-cols-2 gap-2">
              <label class="text-[11px] text-slate-500">
                Gender
                <select v-model="policyForm.applicableGender" aria-label="Applicable gender" class="mt-1 w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg">
                  <option value="">Everyone</option>
                  <option value="Female">Female only</option>
                  <option value="Male">Male only</option>
                </select>
              </label>
              <label class="text-[11px] text-slate-500">
                Marital status
                <select v-model="policyForm.applicableMaritalStatus" aria-label="Applicable marital status" class="mt-1 w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg">
                  <option value="">Anyone</option>
                  <option value="Married">Married only</option>
                </select>
              </label>
            </div>
            <p class="text-[10px] text-slate-400">e.g. Maternity leave: Female only + Married only. Others don't see this leave type when applying.</p>
          </div>

          <div class="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1.5">
            <label for="policyApprovalFlow" class="block text-xs font-semibold text-slate-700 dark:text-slate-200">Who approves</label>
            <select id="policyApprovalFlow" v-model="policyForm.approvalFlow" class="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg">
              <option value="Manager, then HR">Two levels — reporting manager, then HR</option>
              <option value="Manager only">Reporting manager only</option>
              <option value="HR only">HR only</option>
            </select>
            <p class="text-[11px] text-slate-500">Employees without a reporting manager always go to HR. An active Leave workflow in HR Administration → Approval Workflows takes priority over this.</p>
          </div>

          <div>
            <label class="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Policy Description
            </label>
            <textarea
              v-model="policyForm.description"
              rows="3"
              placeholder="Guidelines and entitlement terms..."
              class="w-full px-3.5 py-2 text-xs bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-hidden focus:border-[#1989d9] text-slate-800 dark:text-slate-200"
            ></textarea>
          </div>

          <p v-if="policyErrors.form" class="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 text-xs font-medium text-rose-700 dark:text-rose-300" role="alert">{{ policyErrors.form }}</p>
          <div class="flex items-center justify-end gap-3 pt-4 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              @click="isPolicyModalOpen = false"
              class="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              @click="handleSavePolicy"
              :disabled="isSavingPolicy"
              class="px-5 py-2.5 rounded-xl bg-[#1989d9] hover:bg-[#0e6db3] text-white font-semibold text-xs shadow-md shadow-[#1989d9]/20 active:scale-95 transition-all disabled:opacity-50 cursor-pointer"
            >
              {{ isSavingPolicy ? 'Saving...' : (isEditingPolicy ? 'Update Policy' : 'Create Policy') }}
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- Modal: Add / Edit Holiday Dialog (Admin Only) -->
    <div
      v-if="isHolidayModalOpen"
      class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-fadeIn"
    >
      <div class="w-full max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain max-w-md bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl p-6 md:p-8 animate-scaleUp">
        <div class="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h2 class="text-lg font-bold text-slate-900 dark:text-white">
              {{ isEditingHoliday ? 'Edit Calendar Holiday' : 'Add Calendar Holiday' }}
            </h2>
            <p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Official company-wide non-working calendar event
            </p>
          </div>
          <button
            @click="isHolidayModalOpen = false"
            class="p-2 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X class="w-5 h-5" />
          </button>
        </div>

        <div class="space-y-4 mt-6">
          <div>
            <label class="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Holiday Name <span class="text-rose-500">*</span>
            </label>
            <input
              v-model="holidayForm.name"
              type="text"
              placeholder="e.g. Diwali, Independence Day, Thanksgiving"
              class="w-full px-3.5 py-2.5 text-xs bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-hidden focus:border-[#1989d9] text-slate-800 dark:text-slate-200"
              :class="holidayErrors.name && '!border-rose-400 dark:!border-rose-500 !bg-rose-50/60 dark:!bg-rose-950/20'"
              :aria-invalid="!!holidayErrors.name"
            />
            <p v-if="holidayErrors.name" class="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400" role="alert">{{ holidayErrors.name }}</p>
          </div>

          <div>
            <label class="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Holiday Date <span class="text-rose-500">*</span>
            </label>
            <input
              v-model="holidayForm.date"
              type="date"
              class="w-full px-3.5 py-2.5 text-xs bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-hidden focus:border-[#1989d9] text-slate-800 dark:text-slate-200"
              :class="holidayErrors.date && '!border-rose-400 dark:!border-rose-500 !bg-rose-50/60 dark:!bg-rose-950/20'"
              :aria-invalid="!!holidayErrors.date"
            />
            <p v-if="holidayErrors.date" class="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400" role="alert">{{ holidayErrors.date }}</p>
          </div>

          <div>
            <label class="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Holiday Classification
            </label>
            <select
              v-model="holidayForm.type"
              class="w-full px-3.5 py-2.5 text-xs bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-hidden text-slate-700 dark:text-slate-200"
            >
              <option value="National">National Holiday</option>
              <option value="Public">Public / Gazetted Holiday</option>
              <option value="Optional">Optional / Festive Holiday</option>
            </select>
          </div>

          <p v-if="holidayErrors.form" class="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 text-xs font-medium text-rose-700 dark:text-rose-300" role="alert">{{ holidayErrors.form }}</p>
          <div class="flex items-center justify-end gap-3 pt-4 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              @click="isHolidayModalOpen = false"
              class="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              @click="handleSaveHoliday"
              :disabled="isSavingHoliday"
              class="px-5 py-2.5 rounded-xl bg-[#1989d9] hover:bg-[#0e6db3] text-white font-semibold text-xs shadow-md shadow-[#1989d9]/20 active:scale-95 transition-all disabled:opacity-50 cursor-pointer"
            >
              {{ isSavingHoliday ? 'Saving...' : (isEditingHoliday ? 'Update Holiday' : 'Add Holiday') }}
            </button>
          </div>
        </div>
      </div>
    </div>

    <ConfirmDialog v-bind="dialogProps" @cancel="cancelConfirm" @confirm="confirmAction" />
  </div>
</template>
