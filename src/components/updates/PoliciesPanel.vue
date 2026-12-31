<script setup lang="ts">
import { computed, ref } from 'vue'
import { BookOpenCheck, CheckCircle2, FileText, Pencil, Plus, Trash2, Users, X } from '@lucide/vue'
import { hrmsApi } from '@/redux/api/hrmsApi'
import { useApiMutation, useApiQuery } from '@/redux/vueAdapter'
import { usePermissions } from '@/composables/usePermissions'
import { apiBlob, apiRequest, type ApiError } from '@/services/apiClient'
import type { CompanyPolicy } from '@/types/hrms'
import { formatDay } from '@/components/attendance/time'
import ListPagination from '@/components/common/ListPagination.vue'
import { usePaged } from '@/composables/usePaged'

// Company policies: read the PDF and acknowledge it; HR uploads policies and
// sees who has acknowledged the current version.
const { can, user, hasEmployeeProfile } = usePermissions()
const canPublish = computed(() => user.value?.dataScope === 'all' && (can('employees', 'edit') || can('admin', 'edit')))

const { data: policies, isLoading, error } = useApiQuery<CompanyPolicy[]>(hrmsApi.endpoints.getPolicies)
const [save, { isLoading: saving }] = useApiMutation(hrmsApi.endpoints.savePolicy)
const [remove] = useApiMutation(hrmsApi.endpoints.deletePolicy)
const [acknowledge, { isLoading: acking }] = useApiMutation(hrmsApi.endpoints.acknowledgePolicy)

const message = ref('')
const flash = (t: string) => {
  message.value = t
  setTimeout(() => (message.value = ''), 3500)
}
const pending = computed(() => (policies.value || []).filter((p) => p.active && p.requiresAcknowledgement && !p.acknowledgedAt).length)

const open = async (p: CompanyPolicy) => {
  const tab = window.open('', '_blank')
  try {
    const url = URL.createObjectURL(await apiBlob(`/app/policies/${p.id}/file`))
    if (tab) tab.location.href = url
    else window.location.href = url
  } catch (err) {
    tab?.close()
    flash((err as ApiError).data || 'Could not open the policy')
  }
}
const ack = async (p: CompanyPolicy) => {
  const { error: err } = await acknowledge(p.id)
  flash(err ? (err as ApiError).data || 'Could not record your acknowledgement' : `You acknowledged “${p.title}”`)
}

// ---- HR: upload / edit
const editing = ref<{ id?: string; title: string; category: string; summary: string; versionLabel: string; effectiveFrom: string; requiresAcknowledgement: boolean; active: boolean } | null>(null)
const file = ref<File | null>(null)
const formError = ref('')
const startNew = () => {
  formError.value = ''
  file.value = null
  editing.value = { title: '', category: 'HR', summary: '', versionLabel: '1.0', effectiveFrom: '', requiresAcknowledgement: true, active: true }
}
const startEdit = (p: CompanyPolicy) => {
  formError.value = ''
  file.value = null
  editing.value = { id: p.id, title: p.title, category: p.category, summary: p.summary || '', versionLabel: p.versionLabel,
    effectiveFrom: p.effectiveFrom || '', requiresAcknowledgement: p.requiresAcknowledgement, active: p.active }
}
const onFile = (e: Event) => {
  const f = (e.target as HTMLInputElement).files?.[0] || null
  formError.value = ''
  if (f && f.type !== 'application/pdf') return (formError.value = 'Upload the policy as a PDF')
  if (f && f.size > 10 * 1048576) return (formError.value = 'The PDF must be smaller than 10 MB')
  file.value = f
}
const submit = async () => {
  const p = editing.value
  if (!p?.title.trim()) return (formError.value = 'Give the policy a title')
  if (!p.id && !file.value) return (formError.value = 'Attach the policy PDF')
  const { id, ...fields } = p
  const { error: err } = await save({ id, fields: { ...fields, title: fields.title.trim() }, file: file.value })
  if (err) return (formError.value = (err as ApiError).data || 'Could not save the policy')
  editing.value = null
  flash(id ? 'Policy updated' : 'Policy published')
}
const del = async (p: CompanyPolicy) => {
  if (!confirm(`Delete "${p.title}"? Acknowledgements are removed too.`)) return
  const { error: err } = await remove(p.id)
  flash(err ? (err as ApiError).data || 'Could not delete' : 'Policy deleted')
}

// ---- HR: acknowledgement list
const ackList = ref<{ policy: CompanyPolicy; rows: { employeeId: string; employeeName: string; department: string; acknowledgedAt?: string }[] } | null>(null)
const showAcks = async (p: CompanyPolicy) => {
  try {
    ackList.value = { policy: p, rows: await apiRequest(`/app/policies/${p.id}/acknowledgements`) }
  } catch (err) {
    flash((err as ApiError).data || 'Could not load acknowledgements')
  }
}
const input = 'w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm focus:outline-none focus:ring-2 focus:ring-[#1989d9]/30'

// Pagination (MOM #24)
const { page, pageItems, total, pageSize, needed } = usePaged(policies, 10)
</script>

<template>
  <div class="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden" data-section="policies">
    <div class="p-4 sm:p-5 flex items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800">
      <div class="flex items-center gap-3">
        <div class="w-10 h-10 rounded-2xl bg-amber-500/10 text-amber-600 flex items-center justify-center shrink-0"><BookOpenCheck class="w-5 h-5" /></div>
        <div>
          <h2 class="text-base font-bold text-slate-900 dark:text-white">Company Policies</h2>
          <p class="text-xs text-slate-500 dark:text-slate-400">
            <template v-if="hasEmployeeProfile && pending">{{ pending }} waiting for your acknowledgement · </template>Read the policies that apply to you
          </p>
        </div>
      </div>
      <button v-if="canPublish" type="button" class="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-[#1989d9] text-white cursor-pointer" @click="startNew"><Plus class="w-4 h-4" /> Add policy</button>
    </div>
    <p v-if="message" class="mx-4 sm:mx-5 mt-3 px-3 py-2 rounded-xl text-xs font-semibold bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300">{{ message }}</p>
    <div v-if="error" class="p-8 text-center text-sm text-rose-600">{{ (error as ApiError)?.data || 'Could not load policies' }}</div>
    <div v-else-if="isLoading && !policies" class="p-8 text-center text-sm text-slate-400">Loading…</div>
    <p v-else-if="!policies?.length" class="p-8 text-center text-sm text-slate-400">No policies published yet.</p>
    <ul v-else class="divide-y divide-slate-100 dark:divide-slate-800">
      <li v-for="p in pageItems" :key="p.id" class="p-4 sm:px-5 flex flex-col md:flex-row md:items-center gap-3" :data-policy="p.id">
        <div class="flex-1 min-w-0">
          <p class="flex flex-wrap items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <FileText class="w-4 h-4 text-amber-500" /> {{ p.title }}
            <span class="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">{{ p.category }} · v{{ p.versionLabel }}</span>
            <span v-if="!p.active" class="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-rose-50 text-rose-600">Inactive</span>
          </p>
          <p v-if="p.summary" class="text-xs text-slate-500 mt-0.5">{{ p.summary }}</p>
          <p class="text-[11px] text-slate-400 mt-0.5">
            Updated {{ formatDay(p.updatedOn) }}<template v-if="p.effectiveFrom"> · effective {{ formatDay(p.effectiveFrom) }}</template>
            <template v-if="p.staffCount !== undefined"> · {{ p.acknowledgedCount }} / {{ p.staffCount }} acknowledged</template>
          </p>
        </div>
        <div class="flex flex-wrap items-center gap-2 shrink-0">
          <button v-if="p.hasFile" type="button" class="px-3 py-1.5 rounded-lg text-xs font-bold border border-slate-200 dark:border-slate-700 cursor-pointer" @click="open(p)">Read</button>
          <template v-if="hasEmployeeProfile && p.active && p.requiresAcknowledgement">
            <span v-if="p.acknowledgedAt" class="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600"><CheckCircle2 class="w-4 h-4" /> Acknowledged</span>
            <button v-else type="button" :disabled="acking" class="px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-600 text-white disabled:opacity-50 cursor-pointer" @click="ack(p)">I have read this</button>
          </template>
          <template v-if="p.canEdit">
            <button type="button" class="p-1.5 rounded-lg text-slate-400 hover:text-[#1989d9] cursor-pointer" aria-label="Who acknowledged" title="Who acknowledged" @click="showAcks(p)"><Users class="w-4 h-4" /></button>
            <button type="button" class="p-1.5 rounded-lg text-slate-400 hover:text-[#1989d9] cursor-pointer" aria-label="Edit policy" @click="startEdit(p)"><Pencil class="w-4 h-4" /></button>
            <button type="button" class="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 cursor-pointer" aria-label="Delete policy" @click="del(p)"><Trash2 class="w-4 h-4" /></button>
          </template>
        </div>
      </li>
    </ul>
    <ListPagination v-if="needed" v-model:page="page" :total="total" :page-size="pageSize" />

    <div v-if="editing" class="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs sm:p-4" @click.self="editing = null">
      <form class="w-full sm:max-w-lg bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl p-6 space-y-3 max-h-[92vh] overflow-y-auto" role="dialog" aria-label="Policy" @submit.prevent="submit">
        <div class="flex items-start justify-between">
          <h3 class="text-lg font-bold text-slate-900 dark:text-white">{{ editing.id ? 'Edit policy' : 'Publish a policy' }}</h3>
          <button type="button" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer" aria-label="Close" @click="editing = null"><X class="w-5 h-5" /></button>
        </div>
        <input v-model="editing.title" :class="input" maxlength="160" placeholder="Title, e.g. Leave Policy" aria-label="Title" />
        <div class="grid grid-cols-3 gap-2">
          <label class="text-xs font-semibold text-slate-500">Category<input v-model="editing.category" :class="[input, 'mt-1']" maxlength="40" /></label>
          <label class="text-xs font-semibold text-slate-500">Version<input v-model="editing.versionLabel" :class="[input, 'mt-1']" maxlength="20" /></label>
          <label class="text-xs font-semibold text-slate-500">Effective from<input v-model="editing.effectiveFrom" type="date" :class="[input, 'mt-1']" /></label>
        </div>
        <textarea v-model="editing.summary" rows="2" :class="input" placeholder="Short summary (optional)" aria-label="Summary"></textarea>
        <label class="block text-xs font-semibold text-slate-500">Policy PDF {{ editing.id ? '(upload to replace)' : '' }}
          <input type="file" accept="application/pdf" class="mt-1 block w-full text-xs" @change="onFile" />
        </label>
        <p v-if="editing.id" class="text-[11px] text-slate-400">Change the version to ask everyone to acknowledge again.</p>
        <div class="flex flex-wrap gap-4 text-xs font-semibold">
          <label class="flex items-center gap-2"><input v-model="editing.requiresAcknowledgement" type="checkbox" class="rounded" /> Employees must acknowledge</label>
          <label class="flex items-center gap-2"><input v-model="editing.active" type="checkbox" class="rounded" /> Active</label>
        </div>
        <p v-if="formError" class="text-xs font-semibold text-rose-600">{{ formError }}</p>
        <button type="submit" :disabled="saving" class="w-full px-4 py-2.5 rounded-xl text-sm font-bold bg-[#1989d9] text-white disabled:opacity-50 cursor-pointer">{{ saving ? 'Saving…' : editing.id ? 'Save' : 'Publish' }}</button>
      </form>
    </div>

    <div v-if="ackList" class="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs sm:p-4" @click.self="ackList = null">
      <div class="w-full sm:max-w-lg bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl p-6 space-y-3 max-h-[85vh] overflow-y-auto" role="dialog" aria-label="Acknowledgements">
        <div class="flex items-start justify-between">
          <div>
            <h3 class="text-lg font-bold text-slate-900 dark:text-white">{{ ackList.policy.title }}</h3>
            <p class="text-xs text-slate-500">Version {{ ackList.policy.versionLabel }} · {{ ackList.rows.filter((r) => r.acknowledgedAt).length }} of {{ ackList.rows.length }} acknowledged</p>
          </div>
          <button type="button" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer" aria-label="Close" @click="ackList = null"><X class="w-5 h-5" /></button>
        </div>
        <ul class="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
          <li v-for="r in ackList.rows" :key="r.employeeId" class="py-2 flex justify-between gap-2">
            <span><b>{{ r.employeeName }}</b> · {{ r.department }}</span>
            <span :class="r.acknowledgedAt ? 'text-emerald-600 font-semibold' : 'text-amber-600'">{{ r.acknowledgedAt ? formatDay(r.acknowledgedAt.slice(0, 10)) : 'Pending' }}</span>
          </li>
        </ul>
      </div>
    </div>
  </div>
</template>
