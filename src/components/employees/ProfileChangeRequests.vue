<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { ArrowRight, Check, Pencil, UserPen, X } from '@lucide/vue'
import { hrmsApi } from '@/redux/api/hrmsApi'
import { useApiMutation, useApiQuery } from '@/redux/vueAdapter'
import type { ApiError } from '@/services/apiClient'
import type { Employee, ProfileChangeRequest } from '@/types/hrms'
import { formatDay } from '@/components/attendance/time'

// Profile edits that need approval (Meeting 30 Dec).
// mode "own": on the employee's own profile — ask for changes, see and cancel them.
// mode "approvals": for reporting managers and HR — requests waiting for them.
const props = defineProps<{ mode: 'own' | 'approvals'; employee?: Employee }>()
const emit = defineEmits<{ message: [text: string] }>()

const { data: requests } = useApiQuery<ProfileChangeRequest[]>(hrmsApi.endpoints.getProfileChanges)
const [requestChange, { isLoading: sending }] = useApiMutation(hrmsApi.endpoints.requestProfileChange)
const [decide, { isLoading: deciding }] = useApiMutation(hrmsApi.endpoints.decideProfileChange)
const [cancel] = useApiMutation(hrmsApi.endpoints.cancelProfileChange)

const own = computed(() => (requests.value || []).filter((r) => r.own).slice(0, 5))
const pendingOwn = computed(() => own.value.find((r) => r.status === 'Pending'))
const toApprove = computed(() => (requests.value || []).filter((r) => r.canAct && r.status === 'Pending'))

// ---- request form (own profile)
type FieldKey =
  | 'firstName' | 'middleName' | 'lastName' | 'dateOfBirth' | 'gender' | 'maritalStatus' | 'anniversaryDate' | 'nationality'
  | 'phone' | 'personalEmail' | 'address' | 'city' | 'state' | 'postalCode' | 'country'
  | 'permanentAddress' | 'permanentCity' | 'permanentState' | 'permanentPostalCode' | 'permanentCountry'
  | 'emergencyContactName' | 'emergencyContactRelation' | 'emergencyContactPhone'
  | 'bankName' | 'bankAccountName' | 'bankAccountNumber' | 'bankIfscCode' | 'bankAccountType' | 'panNumber' | 'uanNumber'
interface FormField { key: FieldKey; label: string; type?: 'date' | 'email' | 'tel'; options?: string[]; wide?: boolean; placeholder?: string; show?: () => boolean }

const open = ref(false)
const reason = ref('')
const formError = ref('')
const form = reactive({} as Record<FieldKey, string>)
const fill = () => {
  const e = props.employee
  const contact = e && typeof e.emergencyContact === 'object' ? e.emergencyContact : null
  const a = e?.addressDetails || {}
  const pa = e?.permanentAddress || {}
  Object.assign(form, {
    firstName: e?.firstName || '', middleName: e?.middleName || '', lastName: e?.lastName || '',
    dateOfBirth: e?.dateOfBirth || '', gender: e?.gender || '', maritalStatus: e?.maritalStatus || '',
    anniversaryDate: e?.anniversaryDate || '', nationality: e?.nationality || '',
    phone: e?.phone || '', personalEmail: e?.personalEmail || '',
    address: a.line || '', city: a.city || '', state: a.state || '', postalCode: a.postalCode || '', country: a.country || '',
    permanentAddress: pa.line || '', permanentCity: pa.city || '', permanentState: pa.state || '',
    permanentPostalCode: pa.postalCode || '', permanentCountry: pa.country || '',
    emergencyContactName: contact?.name || '', emergencyContactRelation: contact?.relation || '', emergencyContactPhone: contact?.phone || '',
    bankName: e?.bankDetails?.bankName || '', bankAccountName: e?.bankDetails?.accountName || '', bankAccountNumber: '',
    bankIfscCode: e?.bankDetails?.routingCode || '', bankAccountType: e?.bankDetails?.accountType || '',
    panNumber: '', uanNumber: e?.uanNumber || '',
  })
}
const groups: { title: string; fields: FormField[] }[] = [
  { title: 'Personal', fields: [
    { key: 'firstName', label: 'First name' }, { key: 'middleName', label: 'Middle name' }, { key: 'lastName', label: 'Last name' },
    { key: 'dateOfBirth', label: 'Date of birth', type: 'date' },
    { key: 'gender', label: 'Gender', options: ['Male', 'Female', 'Prefer not to say'] },
    { key: 'maritalStatus', label: 'Marital status', options: ['Single', 'Married', 'Divorced', 'Widowed', 'Prefer not to say'] },
    { key: 'anniversaryDate', label: 'Wedding anniversary', type: 'date', show: () => form.maritalStatus === 'Married' },
    { key: 'nationality', label: 'Nationality' },
  ] },
  { title: 'Contact', fields: [
    { key: 'phone', label: 'Mobile phone', type: 'tel' }, { key: 'personalEmail', label: 'Personal email', type: 'email' },
  ] },
  { title: 'Residential address', fields: [
    { key: 'address', label: 'Address line', wide: true }, { key: 'city', label: 'City' }, { key: 'state', label: 'State' },
    { key: 'postalCode', label: 'Postal code' }, { key: 'country', label: 'Country' },
  ] },
  { title: 'Permanent address', fields: [
    { key: 'permanentAddress', label: 'Address line', wide: true, placeholder: 'Blank = same as residential' },
    { key: 'permanentCity', label: 'City' }, { key: 'permanentState', label: 'State' },
    { key: 'permanentPostalCode', label: 'Postal code' }, { key: 'permanentCountry', label: 'Country' },
  ] },
  { title: 'Emergency contact', fields: [
    { key: 'emergencyContactName', label: 'Name' }, { key: 'emergencyContactRelation', label: 'Relationship' },
    { key: 'emergencyContactPhone', label: 'Phone', type: 'tel' },
  ] },
  { title: 'Bank & statutory', fields: [
    { key: 'bankName', label: 'Bank name' }, { key: 'bankAccountName', label: 'Account holder' },
    { key: 'bankAccountNumber', label: 'Account number', placeholder: 'Leave blank to keep the current one' },
    { key: 'bankIfscCode', label: 'IFSC / routing code' },
    { key: 'bankAccountType', label: 'Account type', options: ['Savings', 'Current', 'Checking'] },
    { key: 'panNumber', label: 'PAN', placeholder: 'Leave blank to keep the current one' }, { key: 'uanNumber', label: 'UAN' },
  ] },
]
const startRequest = () => {
  fill()
  reason.value = ''
  formError.value = ''
  open.value = true
}
const submit = async () => {
  formError.value = ''
  if (form.personalEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.personalEmail)) return (formError.value = 'Enter a valid personal email')
  if (form.phone && !/^\+?[\d\s()-]{10,}$/.test(form.phone)) return (formError.value = 'Enter a valid mobile number')
  if (form.bankAccountNumber && !/^\d{6,20}$/.test(form.bankAccountNumber.replace(/[\s-]/g, ''))) return (formError.value = 'Account number must be 6–20 digits')
  if (form.panNumber && !/^[A-Za-z]{5}\d{4}[A-Za-z]$/.test(form.panNumber)) return (formError.value = 'PAN format is ABCDE1234F')
  const changes = { ...form } as Record<string, string>
  if (form.maritalStatus !== 'Married') changes.anniversaryDate = ''
  const { error } = await requestChange({ changes, reason: reason.value.trim() || undefined })
  if (error) return (formError.value = (error as ApiError).data || 'Could not send the request')
  open.value = false
  emit('message', 'Changes sent for approval to your reporting manager / HR')
}
const withdraw = async (r: ProfileChangeRequest) => {
  const { error } = await cancel(r.id)
  emit('message', error ? (error as ApiError).data || 'Could not cancel' : 'Change request cancelled')
}

// ---- approvals
const rejecting = ref<ProfileChangeRequest | null>(null)
const rejectReason = ref('')
const decideError = ref('')
const approve = async (r: ProfileChangeRequest) => {
  decideError.value = ''
  const { error } = await decide({ id: r.id, status: 'Approved' })
  if (error) decideError.value = (error as ApiError).data || 'Could not approve'
  else emit('message', `Profile changes for ${r.employeeName} approved`)
}
const reject = async () => {
  if (!rejecting.value) return
  if (!rejectReason.value.trim()) return (decideError.value = 'Please give a reason')
  const { error } = await decide({ id: rejecting.value.id, status: 'Rejected', remarks: rejectReason.value.trim() })
  if (error) return (decideError.value = (error as ApiError).data || 'Could not reject')
  emit('message', `Profile changes for ${rejecting.value.employeeName} rejected`)
  rejecting.value = null
}
const STATUS_CLS: Record<string, string> = {
  Pending: 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300',
  Approved: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300',
  Rejected: 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300',
  Cancelled: 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400',
}
const input = 'w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm focus:outline-none focus:ring-2 focus:ring-[#1989d9]/30'
</script>

<template>
  <!-- Own profile: ask for changes -->
  <div v-if="mode === 'own'" class="space-y-3" data-profile-changes="own">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <p class="text-xs text-slate-500">Changes to your details are applied once your reporting manager or HR approves them.</p>
      <button
        v-if="!pendingOwn" type="button" data-request-changes
        class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1989d9] hover:bg-[#0e6db3] text-white text-xs font-semibold"
        @click="startRequest"
      >
        <Pencil class="w-3.5 h-3.5" /> Request changes
      </button>
    </div>
    <ul v-if="own.length" class="divide-y divide-slate-100 dark:divide-slate-800 rounded-2xl border border-slate-200 dark:border-slate-800">
      <li v-for="r in own" :key="r.id" class="p-3.5 space-y-1.5" :data-profile-change="r.status">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <p class="text-xs text-slate-500">Sent {{ formatDay(r.submittedOn) }}<template v-if="r.waitingFor"> · waiting for {{ r.waitingFor }}</template></p>
          <div class="flex items-center gap-2">
            <span class="px-2 py-0.5 rounded-md text-[11px] font-bold" :class="STATUS_CLS[r.status]">{{ r.status }}</span>
            <button v-if="r.status === 'Pending'" type="button" class="text-xs font-semibold text-rose-600 hover:underline" @click="withdraw(r)">Cancel</button>
          </div>
        </div>
        <ul class="text-xs text-slate-600 dark:text-slate-300 space-y-0.5">
          <li v-for="c in r.changes" :key="c.field" class="flex flex-wrap items-center gap-1.5">
            <span class="font-semibold">{{ c.field }}:</span> <span class="line-through text-slate-400">{{ c.from }}</span>
            <ArrowRight class="w-3 h-3 text-slate-400" /> <span>{{ c.to }}</span>
          </li>
        </ul>
        <p v-if="r.rejectionReason" class="text-xs text-rose-600">Reason: {{ r.rejectionReason }}</p>
      </li>
    </ul>

    <div v-if="open" class="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs sm:p-4" @click.self="open = false">
      <form class="w-full sm:max-w-3xl bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl p-6 space-y-4 max-h-[92vh] overflow-y-auto" role="dialog" aria-label="Request profile changes" @submit.prevent="submit">
        <div class="flex items-start justify-between">
          <div>
            <h3 class="text-lg font-bold text-slate-900 dark:text-white">Request changes to my details</h3>
            <p class="text-xs text-slate-500">Edit what has changed. Only changed fields are sent for approval.</p>
          </div>
          <button type="button" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800" aria-label="Close" @click="open = false"><X class="w-5 h-5" /></button>
        </div>
        <section v-for="g in groups" :key="g.title">
          <h4 class="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">{{ g.title }}</h4>
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <template v-for="f in g.fields" :key="f.key">
              <label v-if="!f.show || f.show()" class="text-xs font-semibold text-slate-600 dark:text-slate-300" :class="f.wide ? 'sm:col-span-3' : ''">
                {{ f.label }}
                <select v-if="f.options" v-model="form[f.key]" :class="[input, 'mt-1']" :data-field="f.key">
                  <option value="">—</option>
                  <option v-for="o in f.options" :key="o" :value="o">{{ o }}</option>
                </select>
                <input v-else v-model="form[f.key]" :type="f.type || 'text'" :placeholder="f.placeholder" :class="[input, 'mt-1']" :data-field="f.key" />
              </label>
            </template>
          </div>
        </section>
        <label class="block text-xs font-semibold text-slate-600 dark:text-slate-300">
          Note for the approver (optional)
          <input v-model="reason" maxlength="300" :class="[input, 'mt-1']" placeholder="e.g. Moved to a new house" />
        </label>
        <p v-if="formError" class="text-xs font-semibold text-rose-600" role="alert">{{ formError }}</p>
        <div class="flex justify-end gap-2">
          <button type="button" class="px-4 py-2.5 rounded-xl text-xs font-semibold text-slate-600" @click="open = false">Cancel</button>
          <button type="submit" :disabled="sending" class="px-5 py-2.5 rounded-xl bg-[#1989d9] text-white text-xs font-semibold disabled:opacity-50">
            {{ sending ? 'Sending…' : 'Send for approval' }}
          </button>
        </div>
      </form>
    </div>
  </div>

  <!-- Approvers: requests waiting for me -->
  <section
    v-else-if="toApprove.length" data-profile-changes="approvals"
    class="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden"
  >
    <div class="p-4 sm:p-5 flex items-center gap-3 border-b border-slate-100 dark:border-slate-800">
      <div class="w-10 h-10 rounded-2xl bg-amber-500/10 text-amber-600 flex items-center justify-center shrink-0"><UserPen class="w-5 h-5" /></div>
      <div>
        <h2 class="text-base font-bold text-slate-900 dark:text-white">Profile changes to approve</h2>
        <p class="text-xs text-slate-500">{{ toApprove.length }} request{{ toApprove.length === 1 ? '' : 's' }} from employees</p>
      </div>
    </div>
    <p v-if="decideError" class="mx-5 mt-3 text-xs font-semibold text-rose-600">{{ decideError }}</p>
    <ul class="divide-y divide-slate-100 dark:divide-slate-800">
      <li v-for="r in toApprove" :key="r.id" class="p-4 sm:px-5 space-y-2" :data-approve-profile-change="r.id">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <p class="text-sm font-bold text-slate-900 dark:text-white">{{ r.employeeName }}
            <span class="ml-1 text-xs font-normal text-slate-400">sent {{ formatDay(r.submittedOn) }}</span>
          </p>
          <div class="flex gap-2">
            <button type="button" :disabled="deciding" class="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold disabled:opacity-50" @click="approve(r)">
              <Check class="w-3.5 h-3.5" /> Approve
            </button>
            <button type="button" class="px-3 py-1.5 rounded-lg border border-rose-200 text-rose-600 text-xs font-semibold" @click="rejecting = r; rejectReason = ''; decideError = ''">
              Reject
            </button>
          </div>
        </div>
        <ul class="text-xs text-slate-600 dark:text-slate-300 space-y-0.5">
          <li v-for="c in r.changes" :key="c.field" class="flex flex-wrap items-center gap-1.5">
            <span class="font-semibold">{{ c.field }}:</span> <span class="line-through text-slate-400">{{ c.from }}</span>
            <ArrowRight class="w-3 h-3 text-slate-400" /> <span>{{ c.to }}</span>
          </li>
        </ul>
        <p v-if="r.reason" class="text-xs text-slate-500 italic">“{{ r.reason }}”</p>
        <div v-if="rejecting?.id === r.id" class="flex flex-wrap gap-2">
          <input v-model="rejectReason" :class="[input, 'flex-1 min-w-[200px]']" placeholder="Reason for rejecting" aria-label="Reason for rejecting" />
          <button type="button" class="px-3 py-2 rounded-lg bg-rose-600 text-white text-xs font-semibold" @click="reject">Reject</button>
          <button type="button" class="px-3 py-2 rounded-lg text-xs font-semibold text-slate-500" @click="rejecting = null">Cancel</button>
        </div>
      </li>
    </ul>
  </section>
</template>
