<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { CheckCircle2, ClipboardList, FileText, LogOut, MessageSquareText, Plus, Trash2, Wallet } from '@lucide/vue'
import { hrmsApi } from '@/redux/api/hrmsApi'
import { useApiMutation, useApiQuery } from '@/redux/vueAdapter'
import { useMoney } from '@/composables/useMoney'
import { apiBlob, type ApiError } from '@/services/apiClient'
import type { ExitChecklistEntry, ExitDetail, ExitInterview, ExitSummary } from '@/types/hrms'
import { formatDay } from '@/components/attendance/time'

// One exit in full: notice terms, letters, clearance checklist, exit interview, settlement.
const props = defineProps<{ id: string }>()
const router = useRouter()
const { formatMoney } = useMoney()
const { data: detail, isFetching: loadingDetail } = useApiQuery<ExitDetail>(hrmsApi.endpoints.getExit, () => props.id)
const current = computed(() => (detail.value?.id === props.id ? detail.value : undefined))

const [updateExit] = useApiMutation(hrmsApi.endpoints.updateExit)
const [addItem] = useApiMutation(hrmsApi.endpoints.addExitChecklistItem)
const [updateItem] = useApiMutation(hrmsApi.endpoints.updateExitChecklistItem)
const [saveInterview, { isLoading: savingInterview }] = useApiMutation(hrmsApi.endpoints.saveExitInterview)
const [calculate, { isLoading: calculating }] = useApiMutation(hrmsApi.endpoints.calculateSettlement)
const [settlementAction, { isLoading: settling }] = useApiMutation(hrmsApi.endpoints.settlementAction)
const [issueLetter, { isLoading: issuing }] = useApiMutation(hrmsApi.endpoints.issueExitLetter)

const message = ref('')
const failure = ref('')
const flash = (text: string, failed = false) => {
  message.value = failed ? '' : text
  failure.value = failed ? text : ''
  setTimeout(() => {
    message.value = ''
    failure.value = ''
  }, 4000)
}
const run = async (call: () => Promise<{ error?: unknown }>, success: string) => {
  const { error: err } = await call()
  if (err) flash((err as ApiError).data || 'Something went wrong', true)
  else flash(success)
}

// ---- Notice terms
const notice = ref({ waiver: 0, buyout: '' as number | '' })
watch(current, (d) => {
  if (!d) return
  notice.value = { waiver: d.noticeWaiverDays, buyout: d.buyoutAmount ?? '' }
  interview.value = { ...(d.interview || {}) }
  extras.value = {
    earnings: (d.settlement?.earnings || []).filter((l) => l.manual).map((l) => ({ name: l.name, amount: l.amount })),
    deductions: (d.settlement?.deductions || []).filter((l) => l.manual).map((l) => ({ name: l.name, amount: l.amount })),
  }
}, { immediate: true })
const saveNotice = () =>
  current.value &&
  run(() => updateExit({ id: current.value!.id, noticeWaiverDays: Number(notice.value.waiver) || 0, buyoutAmount: notice.value.buyout === '' ? null : Number(notice.value.buyout) }), 'Notice terms saved')

// ---- Checklist
const setItem = (item: ExitChecklistEntry, status: ExitChecklistEntry['status']) =>
  current.value && run(() => updateItem({ id: current.value!.id, itemId: item.id, status }), `“${item.title}” marked ${status.toLowerCase()}`)
const newItem = ref('')
const addChecklistItem = async () => {
  if (!current.value || !newItem.value.trim()) return
  await run(() => addItem({ id: current.value!.id, title: newItem.value.trim() }), 'Checklist item added')
  newItem.value = ''
}

// ---- Interview
const interview = ref<ExitInterview>({})
const REASONS = ['Better opportunity', 'Compensation', 'Relocation', 'Higher studies', 'Work-life balance', 'Manager / team', 'Career growth', 'Personal reasons', 'Other']
const submitInterview = () => current.value && run(() => saveInterview({ id: current.value!.id, ...interview.value }), 'Exit interview saved')

// ---- Settlement
const extras = ref<{ earnings: { name: string; amount: number }[]; deductions: { name: string; amount: number }[] }>({ earnings: [], deductions: [] })
const recalc = () =>
  current.value &&
  run(() => calculate({ id: current.value!.id, extraEarnings: extras.value.earnings, extraDeductions: extras.value.deductions }), 'Settlement calculated')
const approve = () => current.value && confirm('Approve this settlement? It can no longer be recalculated.') && run(() => settlementAction({ id: current.value!.id, action: 'approve' }), 'Settlement approved')
const pay = () => current.value && run(() => settlementAction({ id: current.value!.id, action: 'pay' }), 'Settlement marked paid')

// ---- Letters
const letter = (kind: 'relieving' | 'experience') =>
  current.value && run(() => issueLetter({ id: current.value!.id, kind }), `${kind === 'relieving' ? 'Relieving letter' : 'Experience certificate'} issued`)
const openLetter = async (docId: string) => {
  if (!current.value) return
  const tab = window.open('', '_blank')
  try {
    const blob = await apiBlob(`/employees/employees/${current.value.employeeId}/documents/${docId}/download`, { disposition: 'inline' })
    const url = URL.createObjectURL(blob)
    if (tab) tab.location.href = url
    else window.location.href = url
  } catch (err) {
    tab?.close()
    flash((err as ApiError).data || 'Could not open the letter', true)
  }
}
const lettersOpen = computed(() => !!current.value && current.value.daysLeft <= 0)

const STATUS_CLS: Record<string, string> = {
  Pending: 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300',
  Done: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
  'Not applicable': 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400',
  Draft: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
  Approved: 'bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300',
  Paid: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
}
const card = 'rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 space-y-4'
const input = 'w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs focus:outline-none focus:ring-2 focus:ring-[#1989d9]/30'
const label = 'block text-[10px] font-semibold uppercase tracking-wide text-slate-400 mb-1'
const dueText = (e: ExitSummary) => (e.status === 'Exited' ? 'Exited' : e.daysLeft > 0 ? `${e.daysLeft} day(s) left` : e.daysLeft === 0 ? 'Last day today' : 'Notice served')
</script>

<template>
  <div class="space-y-5">
    <p v-if="message" class="px-3 py-2 rounded-xl text-xs font-semibold bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300">{{ message }}</p>
    <p v-if="failure" class="px-3 py-2 rounded-xl text-xs font-semibold bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">{{ failure }}</p>
      <div v-if="!current" class="h-40 rounded-3xl bg-slate-100 dark:bg-slate-800" :class="loadingDetail ? 'animate-pulse' : ''"></div>
    <template v-else>
      <div :class="card" data-section="exit-header">
        <div class="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div class="flex items-center gap-3">
            <div class="w-11 h-11 rounded-2xl bg-rose-500/10 text-rose-600 flex items-center justify-center"><LogOut class="w-5 h-5" /></div>
            <div>
              <button type="button" class="text-lg font-bold text-slate-900 dark:text-white hover:text-[#1989d9] cursor-pointer" @click="router.push(`/employees/${current.employeeId}`)">{{ current.employeeName }}</button>
              <p class="text-xs text-slate-500">{{ current.employeeCode }} · {{ current.accessRole || current.designation }} · {{ current.department }}</p>
            </div>
          </div>
          <div class="grid grid-cols-3 gap-2 text-xs">
            <div class="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50"><p class="text-[10px] uppercase font-semibold text-slate-400">Resigned</p><p class="font-bold">{{ formatDay(current.submittedOn) }}</p></div>
            <div class="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50"><p class="text-[10px] uppercase font-semibold text-slate-400">Last day</p><p class="font-bold">{{ formatDay(current.lastWorkingDay) }}</p></div>
            <div class="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50"><p class="text-[10px] uppercase font-semibold text-slate-400">Status</p><p class="font-bold">{{ dueText(current) }}</p></div>
          </div>
        </div>
        <p class="text-xs text-slate-600 dark:text-slate-300">“{{ current.reason }}”</p>
      </div>

      <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <!-- Notice -->
        <div :class="card">
          <h2 class="text-sm font-bold text-slate-900 dark:text-white">Notice period</h2>
          <div class="grid grid-cols-3 gap-2 text-xs">
            <div class="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50"><p class="text-[10px] uppercase font-semibold text-slate-400">Required</p><p class="font-bold">{{ current.requiredNoticeDays }} days</p></div>
            <div class="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50"><p class="text-[10px] uppercase font-semibold text-slate-400">Waived</p><p class="font-bold">{{ current.noticeWaiverDays }} days</p></div>
            <div class="p-2.5 rounded-xl" :class="current.noticeShortfallDays ? 'bg-amber-50 dark:bg-amber-950/40' : 'bg-slate-50 dark:bg-slate-800/50'"><p class="text-[10px] uppercase font-semibold text-slate-400">Shortfall</p><p class="font-bold">{{ current.noticeShortfallDays }} days</p></div>
          </div>
          <form v-if="current.canManage" class="grid grid-cols-2 gap-2 items-end" @submit.prevent="saveNotice">
            <div><label :class="label" for="waiver">Waive days</label><input id="waiver" v-model="notice.waiver" type="number" min="0" :class="input" /></div>
            <div><label :class="label" for="buyout">Buyout amount</label><input id="buyout" v-model="notice.buyout" type="number" min="0" placeholder="None" :class="input" /></div>
            <p class="col-span-2 text-[11px] text-slate-400">A buyout amount replaces the shortfall recovery in the settlement.</p>
            <button type="submit" class="col-span-2 px-3 py-2 rounded-xl text-xs font-bold border border-slate-200 dark:border-slate-700 cursor-pointer">Save notice terms</button>
          </form>
        </div>

        <!-- Letters -->
        <div :class="card">
          <h2 class="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white"><FileText class="w-4 h-4 text-indigo-500" /> Letters</h2>
          <div v-if="current.canManage" class="flex flex-wrap gap-2">
            <button type="button" :disabled="!lettersOpen || issuing" class="px-3 py-2 rounded-xl text-xs font-bold bg-[#1989d9] text-white disabled:opacity-50 cursor-pointer" @click="letter('relieving')">Issue relieving letter</button>
            <button type="button" :disabled="!lettersOpen || issuing" class="px-3 py-2 rounded-xl text-xs font-bold border border-slate-200 dark:border-slate-700 disabled:opacity-50 cursor-pointer" @click="letter('experience')">Issue experience certificate</button>
          </div>
          <p v-if="!lettersOpen" class="text-[11px] text-slate-400">Letters can be issued from the last working day.</p>
          <ul class="space-y-1.5">
            <li v-for="l in current.letters" :key="l.id" class="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 text-xs">
              <span class="truncate"><b>{{ l.kind }}</b> · issued {{ formatDay(l.uploadDate) }}</span>
              <button type="button" class="text-[#1989d9] font-semibold hover:underline cursor-pointer" @click="openLetter(l.id)">View</button>
            </li>
            <li v-if="!current.letters.length" class="text-xs text-slate-400">No letters issued yet.</li>
          </ul>
        </div>
      </div>

      <!-- Checklist -->
      <div :class="card" data-section="exit-checklist">
        <h2 class="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white"><ClipboardList class="w-4 h-4 text-emerald-500" /> Clearance checklist ({{ current.checklistDone }} / {{ current.checklistTotal }})</h2>
        <ul class="divide-y divide-slate-100 dark:divide-slate-800">
          <li v-for="item in current.checklist" :key="item.id" class="py-2.5 flex flex-col sm:flex-row sm:items-center gap-2" :data-item="item.id">
            <div class="flex-1 min-w-0">
              <p class="text-sm font-semibold text-slate-800 dark:text-slate-100">{{ item.title }}</p>
              <p class="text-[11px] text-slate-500">{{ item.category }}<template v-if="item.owner"> · {{ item.owner }}</template><template v-if="item.completedBy"> · by {{ item.completedBy }}</template></p>
              <p v-if="item.notes" class="text-[11px] text-slate-500 italic">{{ item.notes }}</p>
            </div>
            <div v-if="item.canUpdate" class="flex gap-1.5 shrink-0">
              <button
                v-for="s in (['Done', 'Not applicable', 'Pending'] as const)" :key="s" type="button"
                class="px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer"
                :class="item.status === s ? STATUS_CLS[s] + ' border-transparent' : 'border-slate-200 dark:border-slate-700 text-slate-500'"
                @click="item.status !== s && setItem(item, s)"
              >
                {{ s }}
              </button>
            </div>
            <span v-else class="px-2.5 py-1 rounded-lg text-[11px] font-bold shrink-0" :class="STATUS_CLS[item.status]">{{ item.status }}</span>
          </li>
        </ul>
        <form v-if="current.canManage" class="flex gap-2" @submit.prevent="addChecklistItem">
          <input v-model="newItem" :class="input" placeholder="Add a clearance item, e.g. Return parking pass" maxlength="200" />
          <button type="submit" class="flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-bold border border-slate-200 dark:border-slate-700 shrink-0 cursor-pointer"><Plus class="w-3.5 h-3.5" /> Add</button>
        </form>
      </div>

      <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <!-- Interview -->
        <div :class="card" data-section="exit-interview">
          <h2 class="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white"><MessageSquareText class="w-4 h-4 text-sky-500" /> Exit interview</h2>
          <form v-if="current.canManage" class="space-y-3" @submit.prevent="submitInterview">
            <div class="grid grid-cols-2 gap-2">
              <div>
                <label :class="label" for="reason">Main reason</label>
                <select id="reason" v-model="interview.primaryReason" :class="input"><option :value="undefined">Choose…</option><option v-for="r in REASONS" :key="r" :value="r">{{ r }}</option></select>
              </div>
              <div>
                <label :class="label" for="rating">Overall experience (1–5)</label>
                <input id="rating" v-model.number="interview.rating" type="number" min="1" max="5" :class="input" />
              </div>
            </div>
            <div class="flex flex-wrap gap-4 text-xs">
              <label class="flex items-center gap-2"><input v-model="interview.wouldRejoin" type="checkbox" class="rounded" /> Would rejoin</label>
              <label class="flex items-center gap-2"><input v-model="interview.wouldRecommend" type="checkbox" class="rounded" /> Would recommend us</label>
            </div>
            <div><label :class="label" for="liked">What they liked most</label><textarea id="liked" v-model="interview.likedMost" rows="2" :class="input"></textarea></div>
            <div><label :class="label" for="improve">What we can improve</label><textarea id="improve" v-model="interview.improve" rows="2" :class="input"></textarea></div>
            <div><label :class="label" for="fb">Other feedback</label><textarea id="fb" v-model="interview.feedback" rows="2" :class="input"></textarea></div>
            <div class="flex items-center justify-between gap-2">
              <p class="text-[11px] text-slate-400"><template v-if="current.interview?.conductedBy">Recorded by {{ current.interview.conductedBy }} on {{ current.interview.conductedOn }}</template></p>
              <button type="submit" :disabled="savingInterview" class="px-3 py-2 rounded-xl text-xs font-bold bg-[#1989d9] text-white disabled:opacity-50 cursor-pointer">Save interview</button>
            </div>
          </form>
          <p v-else class="text-xs text-slate-500">{{ current.interview ? 'Completed with HR.' : 'HR will schedule your exit interview.' }}</p>
        </div>

        <!-- Settlement -->
        <div :class="card" data-section="exit-settlement">
          <div class="flex items-center justify-between gap-2">
            <h2 class="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white"><Wallet class="w-4 h-4 text-amber-500" /> Full &amp; final settlement</h2>
            <span v-if="current.settlement" class="px-2 py-1 rounded-lg text-[11px] font-bold" :class="STATUS_CLS[current.settlement.status]">{{ current.settlement.status }}</span>
          </div>
          <template v-if="current.settlement">
            <table class="w-full text-xs">
              <tbody>
                <tr v-for="(l, i) in current.settlement.earnings" :key="`e${i}`"><td class="py-1 text-slate-600 dark:text-slate-300">{{ l.name }}</td><td class="py-1 text-right tabular-nums">{{ formatMoney(l.amount) }}</td></tr>
                <tr class="border-t border-slate-100 dark:border-slate-800 font-bold"><td class="py-1">Total earnings</td><td class="py-1 text-right tabular-nums">{{ formatMoney(current.settlement.totalEarnings) }}</td></tr>
                <tr v-for="(l, i) in current.settlement.deductions" :key="`d${i}`"><td class="py-1 text-slate-600 dark:text-slate-300">{{ l.name }}</td><td class="py-1 text-right tabular-nums text-rose-600">− {{ formatMoney(l.amount) }}</td></tr>
                <tr class="border-t-2 border-slate-200 dark:border-slate-700 font-extrabold text-sm"><td class="pt-2">Net payable</td><td class="pt-2 text-right tabular-nums">{{ formatMoney(current.settlement.netAmount) }}</td></tr>
              </tbody>
            </table>
            <p v-if="current.settlement.paidOn" class="text-xs text-emerald-600 font-semibold flex items-center gap-1"><CheckCircle2 class="w-4 h-4" /> Paid on {{ formatDay(current.settlement.paidOn) }}</p>
          </template>
          <p v-else class="text-xs text-slate-500">Not calculated yet.</p>

          <template v-if="current.canManage && (!current.settlement || current.settlement.status === 'Draft')">
            <div v-for="side in (['earnings', 'deductions'] as const)" :key="side" class="space-y-1.5">
              <p :class="label">Other {{ side }}</p>
              <div v-for="(l, i) in extras[side]" :key="i" class="flex gap-2">
                <input v-model="l.name" :class="input" placeholder="Description" />
                <input v-model.number="l.amount" type="number" min="0" :class="[input, 'w-28']" placeholder="Amount" />
                <button type="button" class="p-2 text-rose-500 cursor-pointer" aria-label="Remove line" @click="extras[side].splice(i, 1)"><Trash2 class="w-4 h-4" /></button>
              </div>
              <button type="button" class="flex items-center gap-1 text-[11px] font-semibold text-[#1989d9] cursor-pointer" @click="extras[side].push({ name: '', amount: 0 })"><Plus class="w-3 h-3" /> Add {{ side === 'earnings' ? 'earning' : 'deduction' }}</button>
            </div>
          </template>

          <div v-if="current.canManage" class="flex flex-wrap gap-2 pt-1">
            <button v-if="!current.settlement || current.settlement.status === 'Draft'" type="button" :disabled="calculating" class="px-3 py-2 rounded-xl text-xs font-bold border border-slate-200 dark:border-slate-700 disabled:opacity-50 cursor-pointer" @click="recalc">
              {{ current.settlement ? 'Recalculate' : 'Calculate settlement' }}
            </button>
            <button v-if="current.settlement?.status === 'Draft'" type="button" :disabled="settling" class="px-3 py-2 rounded-xl text-xs font-bold bg-[#1989d9] text-white disabled:opacity-50 cursor-pointer" @click="approve">Approve</button>
            <button v-if="current.settlement?.status === 'Approved'" type="button" :disabled="settling" class="px-3 py-2 rounded-xl text-xs font-bold bg-emerald-600 text-white disabled:opacity-50 cursor-pointer" @click="pay">Mark as paid</button>
          </div>
          <p v-if="current.canManage" class="text-[11px] text-slate-400">Includes unpaid salary to the last day, encashable leave, gratuity after 5 years, and notice recovery or buyout.</p>
        </div>
      </div>
    </template>
  </div>
</template>
