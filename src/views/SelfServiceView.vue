<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useForm } from 'vee-validate'
import { toTypedSchema } from '@vee-validate/zod'
import { z } from 'zod'
import {
  UserCheck,
  Calendar,
  Clock,
  Banknote,
  Receipt,
  FileText,
  ShieldCheck,
  CheckCircle2,
  ExternalLink,
  CalendarPlus,
  Printer,
  X,
  Eye,
  Check,
  Award,
  Layers,
  MapPin,
  Landmark,
  DoorOpen,
  Home,
} from '@lucide/vue'
import { hrmsApi } from '@/redux/api/hrmsApi'
import { useApiQuery, useApiMutation, useAppSelector } from '@/redux/vueAdapter'
import type { Employee, LeaveRequest, Payslip, AttendanceRecord, LeaveBalance, LeaveTypePolicy } from '@/types/hrms'
import { useMoney } from '@/composables/useMoney'
import FormInput from '@/components/forms/FormInput.vue'
import HalfDayPicker, { type HalfDaySession } from '@/components/leave/HalfDayPicker.vue'
import FormSelect from '@/components/forms/FormSelect.vue'
import FormTextarea from '@/components/forms/FormTextarea.vue'
import AppLogo from '@/components/common/AppLogo.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import { useConfirmDialog } from '@/composables/useConfirmDialog'
import ResignationPanel from '@/components/requests/ResignationPanel.vue'
import RemoteWorkRequests from '@/components/requests/RemoteWorkRequests.vue'
import PunchControl from '@/components/attendance/PunchControl.vue'
import PayslipLines from '@/components/payroll/PayslipLines.vue'
import AnnouncementsPanel from '@/components/updates/AnnouncementsPanel.vue'
import PoliciesPanel from '@/components/updates/PoliciesPanel.vue'
import { usePunch } from '@/composables/usePunch'
import ListPagination from '@/components/common/ListPagination.vue'
import { usePaged } from '@/composables/usePaged'

const router = useRouter()
const currentUser = useAppSelector((state) => state.auth.user)
// The signed-in user's employee record (none for admin-only logins).
const currentUserId = computed(() => currentUser.value?.employeeId || '')
const currentUserName = computed(() => currentUser.value?.name || '')
const hasEmployeeProfile = computed(() => !!currentUserId.value)
const NO_PROFILE_MESSAGE = "Your login isn't linked to an employee profile."

// Redux Queries & Mutations
const { data: employees } = useApiQuery<Employee[]>(hrmsApi.endpoints.getEmployees)
const { data: leaves } = useApiQuery<LeaveRequest[]>(hrmsApi.endpoints.getLeaveRequests)
const { data: payslips } = useApiQuery<Payslip[]>(hrmsApi.endpoints.getPayslips)
const { data: attendance } = useApiQuery<AttendanceRecord[]>(hrmsApi.endpoints.getAttendance)
const { data: leaveBalances } = useApiQuery<LeaveBalance[]>(hrmsApi.endpoints.getLeaveBalances)
const { data: leavePolicies } = useApiQuery<LeaveTypePolicy[]>(hrmsApi.endpoints.getLeavePolicies)
const { company, formatMoney } = useMoney()

// Clock In / Clock Out with a work location (shared control).
const { statusLabel: punchStatus } = usePunch()
const [applyLeave, { isLoading: isApplyingLeave }] = useApiMutation(hrmsApi.endpoints.applyLeave)
const [cancelLeave] = useApiMutation(hrmsApi.endpoints.cancelLeaveRequest)

// Tab & Modal State
type EssTab = 'overview' | 'leaves' | 'payslips' | 'attendance' | 'wfh' | 'resignation' | 'announcements' | 'policies'
// ?tab=wfh (e.g. from the attendance calendar's quick actions) opens that tab.
const route = useRoute()
const ESS_TABS: EssTab[] = ['overview', 'leaves', 'payslips', 'attendance', 'wfh', 'resignation', 'announcements', 'policies']
const tabFromRoute = () => (ESS_TABS.includes(route.query.tab as EssTab) ? (route.query.tab as EssTab) : 'overview')
const activeTab = ref<EssTab>(tabFromRoute())
watch(() => route.query.tab, () => (activeTab.value = tabFromRoute()))
const isLeaveModalOpen = ref(false)
// Errors from submitting the leave form, shown inside the popup (not behind it).
const leaveFormError = ref('')
const selectedPayslip = ref<Payslip | null>(null)
const notification = ref('')

const showNotification = (msg: string) => {
  notification.value = msg
  setTimeout(() => {
    notification.value = ''
  }, 3500)
}

const handlePrint = () => {
  window.print()
}

// Current User's Specific Records
const myEmployeeProfile = computed(() => {
  if (!currentUserId.value) return undefined
  return (employees.value || []).find((e) => e.id === currentUserId.value)
})

const myManager = computed(() => {
  const managerId = myEmployeeProfile.value?.reportingManagerId
  return managerId ? (employees.value || []).find((e) => e.id === managerId) : undefined
})

const maskedAccount = computed(() => {
  const number = myEmployeeProfile.value?.bankDetails?.accountNumber || ''
  const digits = number.replace(/\D/g, '')
  return digits ? `•••• ${digits.slice(-4)}` : number
})

const myLeaves = computed(() => {
  return (leaves.value || []).filter((l) => l.employeeId === currentUserId.value)
})

// Own payslips only (matched by employee id), latest first.
const payslipSortKey = (p: Payslip) => p.paymentDate || (Date.parse(`1 ${p.monthYear}`) ? new Date(`1 ${p.monthYear}`).toISOString() : '')
const myPayslips = computed(() => {
  if (!currentUserId.value) return []
  return (payslips.value || [])
    .filter((p) => p.employeeId === currentUserId.value)
    .slice()
    .sort((a, b) => payslipSortKey(b).localeCompare(payslipSortKey(a)))
})

const myAttendance = computed(() => {
  if (!currentUserId.value) return []
  return (attendance.value || []).filter((a) => a.employeeId === currentUserId.value)
})

const todayStr = new Date().toISOString().split('T')[0] ?? ''
const myAttendanceToday = computed(() => {
  if (!currentUserId.value) return undefined
  return (attendance.value || []).find((a) => a.employeeId === currentUserId.value && a.date === todayStr)
})

const currentShift = computed(() => myAttendanceToday.value?.shift || myEmployeeProfile.value?.shift || '—')

// Leave types come from the company's leave policies.
const leaveTypeOptions = computed(() => (leavePolicies.value || []).map((p) => ({ value: p.name, label: p.name })))

const openLeaveModal = () => {
  if (!hasEmployeeProfile.value) {
    showNotification(NO_PROFILE_MESSAGE)
    return
  }
  leaveFormError.value = ''
  halfDay.value = false
  halfDaySession.value = 'First half'
  isLeaveModalOpen.value = true
}

// Leave Application Form (VeeValidate + Zod)
const selfLeaveSchema = z
  .object({
    leaveType: z.string().min(1, 'Please select a leave type'),
    startDate: z.string().min(1, 'Start date is required'),
    endDate: z.string().min(1, 'End date is required'),
    reason: z.string().min(8, 'Reason must be at least 8 characters explaining the leave'),
  })
  .refine((data) => new Date(data.endDate) >= new Date(data.startDate), {
    message: 'End date cannot be earlier than start date',
    path: ['endDate'],
  })
type SelfLeaveValues = z.infer<typeof selfLeaveSchema>

const { handleSubmit, resetForm, values: leaveValues } = useForm<SelfLeaveValues>({
  validationSchema: toTypedSchema(selfLeaveSchema),
  initialValues: {
    leaveType: '',
    startDate: todayStr,
    endDate: todayStr,
    reason: '',
  },
})

// Half day: one working day, First half or Second half (leave types can switch it off).
const halfDay = ref(false)
const halfDaySession = ref<HalfDaySession>('First half')
const halfDayAvailable = computed(
  () =>
    !!leaveValues.startDate && leaveValues.startDate === leaveValues.endDate &&
    (leavePolicies.value || []).find((p) => p.name === leaveValues.leaveType)?.allowHalfDay !== false,
)
watch(halfDayAvailable, (ok) => !ok && (halfDay.value = false))

const onLeaveSubmit = handleSubmit(async (values) => {
  leaveFormError.value = ''
  if (!hasEmployeeProfile.value || !myEmployeeProfile.value) {
    leaveFormError.value = NO_PROFILE_MESSAGE
    return
  }
  const start = new Date(values.startDate)
  const end = new Date(values.endDate)
  const diffTime = Math.abs(end.getTime() - start.getTime())
  const days = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1
  const isHalf = halfDay.value && halfDayAvailable.value

  const { error } = await applyLeave({
    employeeId: currentUserId.value,
    employeeName: currentUserName.value,
    department: myEmployeeProfile.value.department,
    leaveType: values.leaveType as LeaveRequest['leaveType'],
    startDate: values.startDate,
    endDate: values.endDate,
    daysCount: isHalf ? 0.5 : days,
    ...(isHalf ? { halfDay: true, halfDaySession: halfDaySession.value } : {}),
    reason: values.reason,
  })
  if (error) {
    leaveFormError.value = error?.data || 'The leave request could not be submitted'
    return
  }

  showNotification('Leave application submitted for approval.')
  resetForm()
  isLeaveModalOpen.value = false
})

const formatCurrency = (val: number) => formatMoney(val)

// Withdraw a pending leave application, after confirming.
const { ask, cancel: cancelConfirm, confirm: confirmAction, dialogProps } = useConfirmDialog()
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

// Pagination (MOM #24)
const { page: pageLeaves, pageItems: pageItemsLeaves, total: totalLeaves, pageSize: pageSizeLeaves, needed: neededLeaves } = usePaged(myLeaves, 10)
const { page: pagePayslips, pageItems: pageItemsPayslips, total: totalPayslips, pageSize: pageSizePayslips, needed: neededPayslips } = usePaged(myPayslips, 10)
const { page: pageAttendance, pageItems: pageItemsAttendance, total: totalAttendance, pageSize: pageSizeAttendance, needed: neededAttendance } = usePaged(myAttendance, 15)
</script>

<template>
  <div class="space-y-6 max-w-7xl mx-auto">
    <!-- Header Banner -->
    <div class="p-6 md:p-8 rounded-3xl bg-gradient-to-r from-[#044663] via-[#095f87] to-[#1989d9] text-white shadow-xl shadow-indigo-600/10 flex flex-col md:flex-row md:items-center justify-between gap-6 relative overflow-hidden">
      <div class="absolute -right-12 -bottom-12 w-64 h-64 bg-white/10 rounded-full blur-2xl pointer-events-none"></div>

      <div class="flex items-center gap-4 relative">
        <div class="w-16 h-16 rounded-2xl bg-white/20 backdrop-blur-md flex items-center justify-center font-black text-2xl border border-white/20 shadow-md">
          {{ currentUserName.split(' ').filter(Boolean).map(n => n[0]).join('') }}
        </div>
        <div>
          <div class="flex flex-wrap items-center gap-2">
            <h1 class="text-2xl font-black">{{ currentUserName }}</h1>
            <span class="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-white/20 uppercase tracking-wider">
              {{ myEmployeeProfile?.status || '—' }}
            </span>
          </div>
          <p v-if="myEmployeeProfile" class="text-xs text-indigo-100 mt-1">
            {{ myEmployeeProfile.role || myEmployeeProfile.designation }} • {{ myEmployeeProfile.department }} • Code: <span class="font-bold">{{ myEmployeeProfile.employeeCode }}</span>
          </p>
          <p v-else class="text-xs text-indigo-100 mt-1">{{ NO_PROFILE_MESSAGE }}</p>
        </div>
      </div>

      <div class="flex flex-col sm:flex-row sm:items-start gap-3 self-stretch md:self-auto relative">
        <PunchControl button-class="bg-white text-indigo-700 hover:bg-indigo-50" @punched="showNotification" />
      </div>
    </div>

    <!-- Alert Banner -->
    <div
      v-if="notification"
      class="flex items-center gap-2 p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-sm font-medium animate-fadeIn"
    >
      <CheckCircle2 class="w-5 h-5 text-emerald-500 shrink-0" />
      <span>{{ notification }}</span>
    </div>

    <!-- Leave balances (from the backend) -->
    <div class="grid grid-cols-2 md:grid-cols-4 gap-4">
      <div
        v-for="balance in leaveBalances || []"
        :key="balance.policyId"
        class="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs"
      >
        <div class="flex items-center justify-between text-slate-400">
          <span class="text-xs font-semibold">{{ balance.leaveType }}</span>
          <Calendar class="w-4 h-4 text-indigo-500" />
        </div>
        <p class="text-2xl font-black text-slate-900 dark:text-white mt-1">{{ balance.available }} Days</p>
        <p class="text-[10px] text-slate-400 mt-0.5">
          {{ balance.used }} used of {{ balance.allocated }}<span v-if="balance.pending > 0"> • {{ balance.pending }} pending</span>
        </p>
      </div>
      <div
        v-if="hasEmployeeProfile && !(leaveBalances || []).length"
        class="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs text-xs text-slate-400 flex items-center"
      >
        No leave balances yet
      </div>

      <div class="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs">
        <div class="flex items-center justify-between text-slate-400">
          <span class="text-xs font-semibold">Latest Net Pay</span>
          <Banknote class="w-4 h-4 text-emerald-500" />
        </div>
        <p class="text-2xl font-black font-mono text-emerald-600 dark:text-emerald-400 mt-1">
          {{ myPayslips.length ? formatCurrency(myPayslips[0]!.breakdown.netPay) : '—' }}
        </p>
        <p class="text-[10px] text-slate-400 mt-0.5">
          {{ myPayslips.length ? `${myPayslips[0]!.monthYear} • ${myPayslips[0]!.paymentStatus}` : 'No payslips yet' }}
        </p>
      </div>

      <div class="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs">
        <div class="flex items-center justify-between text-slate-400">
          <span class="text-xs font-semibold">Shift Status</span>
          <CheckCircle2 class="w-4 h-4 text-purple-500" />
        </div>
        <p class="text-base font-extrabold text-slate-900 dark:text-white mt-2">
          {{ !hasEmployeeProfile ? '—' : punchStatus }}
        </p>
        <p class="text-[10px] text-slate-400 mt-0.5">{{ currentShift }}</p>
      </div>
    </div>

    <!-- Navigation Tabs -->
    <div class="scroll-row items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
      <button
        @click="activeTab = 'overview'"
        :class="[
          'px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2',
          activeTab === 'overview'
            ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-600/30'
            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800'
        ]"
      >
        <UserCheck class="w-4 h-4" />
        <span>My ESS Overview</span>
      </button>

      <button
        @click="activeTab = 'leaves'"
        :class="[
          'px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2',
          activeTab === 'leaves'
            ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-600/30'
            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800'
        ]"
      >
        <CalendarPlus class="w-4 h-4" />
        <span>My Time-off ({{ myLeaves.length }})</span>
      </button>

      <button
        @click="activeTab = 'payslips'"
        :class="[
          'px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2',
          activeTab === 'payslips'
            ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-600/30'
            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800'
        ]"
      >
        <Banknote class="w-4 h-4" />
        <span>My Payslips ({{ myPayslips.length }})</span>
      </button>

      <button
        @click="activeTab = 'attendance'"
        :class="[
          'px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2',
          activeTab === 'attendance'
            ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-600/30'
            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800'
        ]"
      >
        <Clock class="w-4 h-4" />
        <span>My Shifts ({{ myAttendance.length }})</span>
      </button>

      <button
        @click="activeTab = 'wfh'"
        :class="[
          'px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 whitespace-nowrap shrink-0',
          activeTab === 'wfh'
            ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-600/30'
            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800'
        ]"
      >
        <Home class="w-4 h-4" />
        <span>Work From Home</span>
      </button>

      <button
        @click="activeTab = 'resignation'"
        :class="[
          'px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 whitespace-nowrap',
          activeTab === 'resignation'
            ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-600/30'
            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800'
        ]"
      >
        <DoorOpen class="w-4 h-4" />
        <span>Resignation</span>
      </button>
      <button
        v-for="t in ([{ id: 'announcements', label: 'Announcements' }, { id: 'policies', label: 'Policies' }] as const)" :key="t.id"
        @click="activeTab = t.id"
        :class="[
          'px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 whitespace-nowrap',
          activeTab === t.id
            ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-600/30'
            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800'
        ]"
      >
        <span>{{ t.label }}</span>
      </button>
    </div>

    <AnnouncementsPanel v-if="activeTab === 'announcements'" />
    <PoliciesPanel v-if="activeTab === 'policies'" />

    <!-- TAB 1: OVERVIEW -->
    <div v-if="activeTab === 'overview'" class="grid grid-cols-1 md:grid-cols-3 gap-6">
      <div class="p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-4">
        <h3 class="text-xs font-bold uppercase tracking-wider text-slate-400">Reporting Structure</h3>
        <div class="p-4 rounded-2xl bg-indigo-50/60 dark:bg-indigo-950/30 border border-indigo-100 dark:border-indigo-900/50">
          <span class="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">Direct Manager</span>
          <p class="text-sm font-bold text-slate-900 dark:text-white mt-0.5">
            {{ myEmployeeProfile?.reportingManagerName || 'Not assigned' }}
          </p>
          <p v-if="myManager?.email" class="text-xs text-slate-500 mt-0.5">{{ myManager.email }}</p>
        </div>

        <div class="space-y-2 pt-2 text-xs">
          <div class="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
            <span class="text-slate-500">Employment Type</span>
            <span class="font-bold text-slate-800 dark:text-slate-200">{{ myEmployeeProfile?.employmentType || '—' }}</span>
          </div>
          <div class="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
            <span class="text-slate-500">Assigned Branch</span>
            <span class="font-bold text-slate-800 dark:text-slate-200">{{ myEmployeeProfile?.branch || '—' }}</span>
          </div>
          <div class="flex justify-between py-1">
            <span class="text-slate-500">Joining Date</span>
            <span class="font-bold text-slate-800 dark:text-slate-200">{{ myEmployeeProfile?.joiningDate || '—' }}</span>
          </div>
        </div>
      </div>

      <div class="p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-4">
        <h3 class="text-xs font-bold uppercase tracking-wider text-slate-400">Salary Account</h3>
        <div
          v-if="myEmployeeProfile?.bankDetails"
          class="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/60 dark:border-slate-800 space-y-1"
        >
          <span class="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">Bank Account on File</span>
          <p class="text-xs font-bold text-slate-900 dark:text-white">{{ myEmployeeProfile.bankDetails.bankName || '—' }}</p>
          <p class="text-[11px] text-slate-400 font-mono">
            Account: {{ maskedAccount || '—' }}<span v-if="myEmployeeProfile.bankDetails.accountType"> ({{ myEmployeeProfile.bankDetails.accountType }})</span>
          </p>
        </div>
        <p v-else class="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/60 dark:border-slate-800 text-xs text-slate-400">
          No bank details on file
        </p>
      </div>

      <div class="p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-4">
        <h3 class="text-xs font-bold uppercase tracking-wider text-slate-400">Quick Actions</h3>
        <div class="space-y-2.5">
          <button
            @click="openLeaveModal"
            class="w-full text-left p-3.5 rounded-2xl bg-indigo-50/60 dark:bg-indigo-950/20 hover:bg-indigo-100/60 border border-indigo-100 dark:border-indigo-900/40 transition-colors flex items-center justify-between"
          >
            <div>
              <p class="text-xs font-bold text-slate-900 dark:text-white">Apply for Leave</p>
              <p class="text-[11px] text-slate-400">Submit planned or sick time off</p>
            </div>
            <CalendarPlus class="w-4 h-4 text-indigo-500" />
          </button>

          <button
            @click="activeTab = 'wfh'"
            class="w-full text-left p-3.5 rounded-2xl bg-sky-50/60 dark:bg-sky-950/20 hover:bg-sky-100/60 border border-sky-100 dark:border-sky-900/40 transition-colors flex items-center justify-between"
          >
            <div>
              <p class="text-xs font-bold text-slate-900 dark:text-white">Apply Work From Home</p>
              <p class="text-[11px] text-slate-400">Shows as WFH in your attendance once approved</p>
            </div>
            <Home class="w-4 h-4 text-sky-500" />
          </button>

          <button
            @click="activeTab = 'resignation'"
            class="w-full text-left p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/40 hover:bg-slate-100 border border-slate-200/60 dark:border-slate-800 transition-colors flex items-center justify-between"
          >
            <div>
              <p class="text-xs font-bold text-slate-900 dark:text-white">Resignation</p>
              <p class="text-[11px] text-slate-400">Submit or track your resignation</p>
            </div>
            <DoorOpen class="w-4 h-4 text-slate-400" />
          </button>

          <button
            @click="activeTab = 'payslips'"
            class="w-full text-left p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/40 hover:bg-slate-100 border border-slate-200/60 dark:border-slate-800 transition-colors flex items-center justify-between"
          >
            <div>
              <p class="text-xs font-bold text-slate-900 dark:text-white">View Latest Payslip</p>
              <p class="text-[11px] text-slate-400">Inspect statutory monthly breakdown</p>
            </div>
            <Banknote class="w-4 h-4 text-slate-400" />
          </button>

        </div>
      </div>
    </div>

    <!-- WORK FROM HOME -->
    <div v-if="activeTab === 'wfh'">
      <RemoteWorkRequests only-mine :apply-date="typeof route.query.date === 'string' ? route.query.date : undefined" />
    </div>

    <!-- RESIGNATION -->
    <div v-if="activeTab === 'resignation'">
      <ResignationPanel />
    </div>

    <!-- TAB 2: MY LEAVES -->
    <div v-if="activeTab === 'leaves'" class="space-y-4">
      <div class="flex items-center justify-between">
        <div>
          <h2 class="text-base font-bold text-slate-900 dark:text-white">My Time-Off Applications</h2>
          <p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">History of submitted vacation and casual leave requests</p>
        </div>
        <button
          @click="openLeaveModal"
          class="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs shadow-md shadow-indigo-600/20 transition-all"
        >
          <CalendarPlus class="w-4 h-4" />
          <span>Apply for Time Off</span>
        </button>
      </div>

      <div class="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs overflow-hidden">
        <div class="overflow-x-auto">
          <table class="w-full text-left border-collapse text-xs">
            <thead>
              <tr class="border-b border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 text-[11px] font-semibold uppercase text-slate-400">
                <th class="py-3.5 px-6">Leave Type</th>
                <th class="py-3.5 px-6">Duration</th>
                <th class="py-3.5 px-6">Days</th>
                <th class="py-3.5 px-6">Reason</th>
                <th class="py-3.5 px-6 text-right">Status</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100 dark:divide-slate-800/80">
              <tr v-if="myLeaves.length === 0">
                <td colspan="5" class="py-12 text-center text-slate-400">
                  No personal leave requests submitted yet.
                </td>
              </tr>
              <tr
                v-for="leave in pageItemsLeaves"
                :key="leave.id"
                class="hover:bg-slate-50/60 dark:hover:bg-slate-800/40 transition-colors"
              >
                <td class="py-4 px-6 font-bold text-slate-900 dark:text-white">
                  {{ leave.leaveType }}
                </td>
                <td class="py-4 px-6 font-mono text-slate-600 dark:text-slate-300">
                  {{ leave.startDate }} &rarr; {{ leave.endDate }}
                </td>
                <td class="py-4 px-6 font-mono font-bold text-indigo-600 dark:text-indigo-400">
                  {{ leave.daysCount }} days<span v-if="leave.halfDay" class="block text-[10px] font-semibold text-slate-400">{{ leave.halfDaySession }}</span>
                </td>
                <td class="py-4 px-6 text-slate-500 dark:text-slate-400 max-w-xs">
                  <p class="truncate">{{ leave.reason }}</p>
                  <p v-if="leave.rejectionReason" class="mt-1 text-rose-600 dark:text-rose-400 break-words" data-rejection-reason>Rejected: {{ leave.rejectionReason }}</p>
                </td>
                <td class="py-4 px-6 text-right">
                  <span
                    :class="[
                      'px-2.5 py-0.5 rounded-full text-[10px] font-bold',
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
                  <button
                    v-if="leave.canCancel" type="button" data-cancel-leave
                    class="ml-1.5 px-2.5 py-0.5 rounded-full border border-slate-200 dark:border-slate-700 text-[10px] font-bold text-slate-600 dark:text-slate-300 hover:bg-rose-50 hover:text-rose-600 hover:border-rose-200 dark:hover:bg-rose-950/40 cursor-pointer"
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

    <!-- TAB 3: MY PAYSLIPS -->
    <div v-if="activeTab === 'payslips'" class="space-y-4">
      <div>
        <h2 class="text-base font-bold text-slate-900 dark:text-white">My Monthly Payslips</h2>
        <p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Click any statement to inspect and print official salary voucher</p>
      </div>

      <div class="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs overflow-hidden">
        <div class="overflow-x-auto">
          <table class="w-full text-left border-collapse text-xs">
            <thead>
              <tr class="border-b border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 text-[11px] font-semibold uppercase text-slate-400">
                <th class="py-3.5 px-6">Voucher #</th>
                <th class="py-3.5 px-6">Pay Period</th>
                <th class="py-3.5 px-6">Gross Pay</th>
                <th class="py-3.5 px-6">Deductions</th>
                <th class="py-3.5 px-6">Net Take-Home</th>
                <th class="py-3.5 px-6">Status</th>
                <th class="py-3.5 px-6 text-right">Actions</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100 dark:divide-slate-800/80">
              <tr v-if="myPayslips.length === 0">
                <td colspan="7" class="py-12 text-center text-slate-400">
                  No payslips generated for your profile yet.
                </td>
              </tr>
              <tr
                v-for="slip in pageItemsPayslips"
                :key="slip.id"
                @click="selectedPayslip = slip"
                class="hover:bg-slate-50/60 dark:hover:bg-slate-800/40 transition-colors cursor-pointer"
              >
                <td class="py-4 px-6 font-mono font-bold text-indigo-600 dark:text-indigo-400">
                  {{ slip.payslipNumber }}
                </td>
                <td class="py-4 px-6 text-slate-700 dark:text-slate-300 font-medium">
                  {{ slip.monthYear }}
                </td>
                <td class="py-4 px-6 font-mono text-slate-600 dark:text-slate-300">
                  {{ formatCurrency(slip.breakdown.grossEarnings) }}
                </td>
                <td class="py-4 px-6 font-mono text-rose-600 dark:text-rose-400">
                  -{{ formatCurrency(slip.breakdown.totalDeductions) }}
                </td>
                <td class="py-4 px-6 font-mono font-extrabold text-emerald-600 dark:text-emerald-400 text-sm">
                  {{ formatCurrency(slip.breakdown.netPay) }}
                </td>
                <td class="py-4 px-6">
                  <span class="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800">
                    {{ slip.paymentStatus }}
                  </span>
                </td>
                <td class="py-4 px-6 text-right">
                  <button
                    @click.stop="selectedPayslip = slip"
                    class="p-1.5 rounded-lg text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950 transition-colors"
                  >
                    <Eye class="w-4 h-4" />
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <ListPagination v-if="neededPayslips" v-model:page="pagePayslips" :total="totalPayslips" :page-size="pageSizePayslips" />
      </div>
    </div>

    <!-- TAB 4: MY ATTENDANCE -->
    <div v-if="activeTab === 'attendance'" class="space-y-4">
      <div>
        <h2 class="text-base font-bold text-slate-900 dark:text-white">My Attendance & Punch History</h2>
        <p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Personal check-in and check-out ledger</p>
      </div>

      <div class="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs overflow-hidden">
        <div class="overflow-x-auto">
          <table class="w-full text-left border-collapse text-xs">
            <thead>
              <tr class="border-b border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 text-[11px] font-semibold uppercase text-slate-400">
                <th class="py-3.5 px-6">Date</th>
                <th class="py-3.5 px-6">Shift</th>
                <th class="py-3.5 px-6">Check In</th>
                <th class="py-3.5 px-6">Check Out</th>
                <th class="py-3.5 px-6">Hours</th>
                <th class="py-3.5 px-6 text-right">Status</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100 dark:divide-slate-800/80">
              <tr v-if="myAttendance.length === 0">
                <td colspan="6" class="py-12 text-center text-slate-400">
                  No attendance punches recorded yet.
                </td>
              </tr>
              <tr
                v-for="rec in pageItemsAttendance"
                :key="rec.id"
                class="hover:bg-slate-50/60 dark:hover:bg-slate-800/40 transition-colors"
              >
                <td class="py-4 px-6 font-mono font-medium text-slate-900 dark:text-white">
                  {{ rec.date }}
                </td>
                <td class="py-4 px-6 text-slate-500 dark:text-slate-400">
                  {{ rec.shift }}
                </td>
                <td class="py-4 px-6 font-mono font-medium text-slate-800 dark:text-slate-200">
                  {{ rec.checkIn }}
                </td>
                <td class="py-4 px-6 font-mono text-slate-500 dark:text-slate-400">
                  {{ rec.checkOut || 'In progress' }}
                </td>
                <td class="py-4 px-6 font-mono text-slate-800 dark:text-slate-200">
                  {{ rec.workHours ? `${rec.workHours} hrs` : 'Active' }}
                </td>
                <td class="py-4 px-6 text-right">
                  <span class="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400">
                    {{ rec.status }}
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <ListPagination v-if="neededAttendance" v-model:page="pageAttendance" :total="totalAttendance" :page-size="pageSizeAttendance" />
      </div>
    </div>

    <!-- Modal 1: Quick Leave Application -->
    <div
      v-if="isLeaveModalOpen"
      class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs"
    >
      <div class="w-full max-w-lg bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl p-6 md:p-8 animate-scaleUp">
        <div class="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h2 class="text-lg font-bold text-slate-900 dark:text-white">Apply for Time Off</h2>
            <p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Submitted for approval through your company's leave workflow</p>
          </div>
          <button
            @click="isLeaveModalOpen = false"
            class="p-2 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X class="w-5 h-5" />
          </button>
        </div>

        <form @submit="onLeaveSubmit" class="space-y-4 mt-6">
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
            placeholder="Please specify reasons for this leave request..."
            required
          />

          <p v-if="leaveFormError" role="alert" data-leave-form-error class="px-3 py-2 rounded-xl text-xs font-semibold bg-rose-50 text-rose-600 border border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-900/60">{{ leaveFormError }}</p>

          <div class="flex items-center justify-end gap-3 pt-4 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              @click="isLeaveModalOpen = false"
              class="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              :disabled="isApplyingLeave"
              class="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs shadow-md shadow-indigo-600/20 active:scale-95 transition-all disabled:opacity-50"
            >
              {{ isApplyingLeave ? 'Submitting...' : 'Submit Request' }}
            </button>
          </div>
        </form>
      </div>
    </div>

    <!-- Modal 2: Payslip Voucher Inspector -->
    <div
      v-if="selectedPayslip"
      class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs"
    >
      <div class="w-full max-w-2xl bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl p-6 md:p-8 overflow-y-auto max-h-[92vh] animate-scaleUp print:p-0 print:border-none print:shadow-none">
        <div class="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800 print:hidden">
          <div class="flex items-center gap-2 text-indigo-600 dark:text-indigo-400 text-xs font-bold">
            <FileText class="w-4 h-4" />
            <span>Salary Statement</span>
          </div>
          <div class="flex items-center gap-2">
            <button
              @click="handlePrint"
              class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-700 dark:text-slate-200 text-xs font-semibold"
            >
              <Printer class="w-3.5 h-3.5" />
              <span>Print / Export</span>
            </button>
            <button
              @click="selectedPayslip = null"
              class="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X class="w-5 h-5" />
            </button>
          </div>
        </div>

        <div class="mt-6 space-y-6">
          <div class="flex items-start justify-between pb-6 border-b border-slate-200 dark:border-slate-800">
            <div>
              <div class="flex items-center gap-2">
                <AppLogo variant="full" className="h-8 w-auto max-w-[170px]" />
              </div>
              <p class="text-[11px] font-semibold text-slate-700 dark:text-slate-300 mt-2">{{ company?.legalName || company?.name || '—' }}</p>
              <p v-if="company?.headquarters" class="text-[11px] text-slate-500">{{ company.headquarters }}</p>
            </div>
            <div class="text-right">
              <span class="text-xs font-bold uppercase tracking-wider text-slate-400">Statement</span>
              <p class="text-sm font-extrabold text-[#0e6db3] dark:text-[#38a5e4] font-mono mt-0.5">{{ selectedPayslip.payslipNumber }}</p>
            </div>
          </div>

          <PayslipLines :payslip="selectedPayslip" />

          <div class="p-5 rounded-2xl bg-gradient-to-r from-emerald-50 to-teal-50 dark:from-emerald-950/40 dark:to-teal-950/30 border border-emerald-200 dark:border-emerald-800 flex items-center justify-between">
            <div>
              <span class="text-xs font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">Net Take-Home Pay</span>
              <p class="text-2xl font-black font-mono text-emerald-600 dark:text-emerald-400 mt-0.5">
                {{ formatCurrency(selectedPayslip.breakdown.netPay) }}
              </p>
            </div>
            <span class="px-3 py-1 rounded-full text-xs font-bold bg-emerald-600 text-white shadow-xs">
              {{ selectedPayslip.paymentStatus }}
            </span>
          </div>
        </div>
      </div>
    </div>
    <ConfirmDialog v-bind="dialogProps" @cancel="cancelConfirm" @confirm="confirmAction" />
  </div>
</template>
