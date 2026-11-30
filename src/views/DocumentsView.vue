<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { FileText, FolderOpen, Pencil, Plus, Search, Trash2, X } from '@lucide/vue'
import { hrmsApi } from '@/redux/api/hrmsApi'
import { useApiMutation, useApiQuery } from '@/redux/vueAdapter'
import { usePermissions } from '@/composables/usePermissions'
import { apiBlob, type ApiError } from '@/services/apiClient'
import type { LetterTemplate, LibraryDocument } from '@/types/hrms'
import { formatDay } from '@/components/attendance/time'
import DocumentHistoryModal from '@/components/documents/DocumentHistoryModal.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'

// Document library (SRS 6.8): search every employee's latest documents, open
// their history, and (HR) manage the letter templates used to generate letters.
const router = useRouter()
const { can, user } = usePermissions()
const isHr = computed(() => user.value?.dataScope === 'all' && can('employees', 'edit'))
const tab = ref<'library' | 'templates'>('library')

// ---- Library
const search = ref('')
const debounced = ref('')
let timer: ReturnType<typeof setTimeout> | undefined
watch(search, (v) => {
  clearTimeout(timer)
  timer = setTimeout(() => (debounced.value = v.trim()), 300)
})
const category = ref('All')
const status = ref('All')
const expiring = ref(false)
const page = ref(1)
watch([debounced, category, status, expiring], () => (page.value = 1))
const query = computed(() => {
  const q: Record<string, string> = { page: String(page.value) }
  if (debounced.value) q.search = debounced.value
  if (category.value !== 'All') q.category = category.value
  if (status.value !== 'All') q.status = status.value
  if (expiring.value) q.expiring = '30'
  return q
})
const { data, isFetching, error } = useApiQuery<{ rows: LibraryDocument[]; total: number; perPage: number }>(hrmsApi.endpoints.getDocumentLibrary, () => query.value)
const pages = computed(() => Math.max(1, Math.ceil((data.value?.total || 0) / (data.value?.perPage || 50))))
const CATEGORIES = ['ID Proof', 'Educational', 'Contract', 'Tax', 'Certification', 'Letter', 'NDA', 'Payslip', 'BGV Report', 'Other']

const message = ref('')
const flash = (t: string) => {
  message.value = t
  setTimeout(() => (message.value = ''), 3500)
}
const historyDoc = ref<LibraryDocument | null>(null)
const open = async (d: LibraryDocument) => {
  const tabWin = window.open('', '_blank')
  try {
    const url = URL.createObjectURL(await apiBlob(`/app/documents/${d.id}/file`))
    if (tabWin) tabWin.location.href = url
    else window.location.href = url
  } catch (err) {
    tabWin?.close()
    flash((err as ApiError).data || 'Could not open the file')
  }
}
const statusCls = (s: string) =>
  s === 'Verified' ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
    : s === 'Pending' ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
      : 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
const expiresSoon = (d: LibraryDocument) => !!d.expiryDate && new Date(`${d.expiryDate}T00:00:00`).getTime() - Date.now() < 30 * 864e5

// ---- Letter templates (HR)
const { data: tpl } = useApiQuery<{ templates: LetterTemplate[]; placeholders: { key: string; label: string }[] }>(hrmsApi.endpoints.getLetterTemplates)
const [saveTemplate, { isLoading: saving }] = useApiMutation(hrmsApi.endpoints.saveLetterTemplate)
const [deleteTemplate] = useApiMutation(hrmsApi.endpoints.deleteLetterTemplate)
const KINDS: LetterTemplate['kind'][] = ['offer', 'appointment', 'confirmation', 'experience', 'relieving', 'warning', 'other']
const editing = ref<Partial<LetterTemplate> | null>(null)
const formError = ref('')
const bodyEl = ref<HTMLTextAreaElement | null>(null)
const newTemplate = () => {
  formError.value = ''
  editing.value = { name: '', kind: 'confirmation', title: '', active: true,
    body: 'Dear {{employee_name}},\n\nWe are pleased to inform you that ...\n\nRegards,' }
}
const insert = (key: string) => {
  if (!editing.value) return
  const el = bodyEl.value
  const body = editing.value.body || ''
  const at = el ? el.selectionStart : body.length
  editing.value.body = body.slice(0, at) + key + body.slice(at)
}
const submitTemplate = async () => {
  const t = editing.value
  if (!t?.name?.trim() || !t.title?.trim() || !t.body?.trim()) return (formError.value = 'Name, letter heading and body are required')
  const { error: err } = await saveTemplate(t)
  if (err) return (formError.value = (err as ApiError).data || 'Could not save the template')
  editing.value = null
  flash('Template saved')
}
const removeTemplate = async (t: LetterTemplate) => {
  if (!confirm(`Delete the template "${t.name}"? Letters already issued are kept.`)) return
  const { error: err } = await deleteTemplate(t.id)
  flash(err ? (err as ApiError).data || 'Could not delete' : 'Template deleted')
}
const input = 'w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs focus:outline-none focus:ring-2 focus:ring-[#1989d9]/30'
const tabCls = (on: boolean) => (on ? 'bg-[#1989d9] text-white shadow-sm shadow-[#1989d9]/30' : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800')
</script>

<template>
  <div class="space-y-5 max-w-7xl mx-auto">
    <div class="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
      <div>
        <h1 class="text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">Document Library</h1>
        <p class="text-sm text-slate-500 dark:text-slate-400 mt-1">Search employee documents, check versions and access, and manage HR letter templates</p>
      </div>
      <RefreshButton class="self-start sm:self-auto" :tags="['Documents', 'LetterTemplates']" label="Refresh" />
    </div>

    <div class="flex gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
      <button type="button" class="flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold cursor-pointer" :class="tabCls(tab === 'library')" @click="tab = 'library'"><FolderOpen class="w-4 h-4" /> Documents</button>
      <button v-if="isHr" type="button" class="flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold cursor-pointer" :class="tabCls(tab === 'templates')" @click="tab = 'templates'"><FileText class="w-4 h-4" /> Letter Templates</button>
    </div>

    <p v-if="message" class="px-3 py-2 rounded-xl text-xs font-semibold bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300">{{ message }}</p>

    <!-- Library -->
    <template v-if="tab === 'library'">
      <div class="flex flex-wrap items-center gap-2">
        <div class="relative flex-1 min-w-56">
          <Search class="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input v-model="search" :class="[input, 'pl-9']" placeholder="Search by employee, ID, title or document number" aria-label="Search documents" />
        </div>
        <select v-model="category" :class="[input, 'w-auto']" aria-label="Category"><option value="All">All categories</option><option v-for="c in CATEGORIES" :key="c">{{ c }}</option></select>
        <select v-model="status" :class="[input, 'w-auto']" aria-label="Status"><option value="All">Any status</option><option>Pending</option><option>Verified</option><option>Rejected</option></select>
        <label class="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300"><input v-model="expiring" type="checkbox" class="rounded" /> Expiring in 30 days</label>
      </div>

      <div class="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden">
        <div v-if="error" class="p-10 text-center text-sm text-rose-600">{{ (error as ApiError)?.data || 'Could not load documents' }}</div>
        <div v-else-if="isFetching && !data" class="p-10 text-center text-sm text-slate-400">Loading…</div>
        <div v-else-if="!data?.rows.length" class="p-10 text-center text-sm text-slate-400">No documents match.</div>
        <div v-else class="overflow-x-auto" :class="isFetching ? 'opacity-60' : ''">
          <table class="w-full text-xs">
            <thead class="bg-slate-50 dark:bg-slate-800/60 text-slate-500">
              <tr>
                <th class="px-4 py-2.5 text-left font-semibold">Document</th>
                <th class="px-4 py-2.5 text-left font-semibold">Employee</th>
                <th class="px-4 py-2.5 text-left font-semibold">Category</th>
                <th class="px-4 py-2.5 text-left font-semibold">Uploaded</th>
                <th class="px-4 py-2.5 text-left font-semibold">Expiry</th>
                <th class="px-4 py-2.5 text-left font-semibold">Status</th>
                <th class="px-4 py-2.5"></th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100 dark:divide-slate-800">
              <tr v-for="d in data.rows" :key="d.id" :data-doc="d.id">
                <td class="px-4 py-2.5">
                  <p class="font-semibold text-slate-800 dark:text-slate-100">{{ d.title }} <span v-if="(d.version || 1) > 1" class="ml-1 text-[10px] font-bold text-indigo-600">v{{ d.version }}</span></p>
                  <p class="text-[11px] text-slate-400">{{ d.fileSize }}<template v-if="d.documentNumber"> · {{ d.documentNumber }}</template></p>
                </td>
                <td class="px-4 py-2.5">
                  <button type="button" class="font-semibold hover:text-[#1989d9] cursor-pointer" @click="router.push(`/employees/${d.employeeId}`)">{{ d.employeeName }}</button>
                  <p class="text-[11px] text-slate-400">{{ d.employeeCode }} · {{ d.department }}</p>
                </td>
                <td class="px-4 py-2.5">{{ d.category }}</td>
                <td class="px-4 py-2.5 whitespace-nowrap">{{ formatDay(d.uploadDate) }}<p class="text-[11px] text-slate-400">{{ d.uploadedBy }}</p></td>
                <td class="px-4 py-2.5 whitespace-nowrap" :class="expiresSoon(d) ? 'text-rose-600 font-semibold' : ''">{{ d.expiryDate ? formatDay(d.expiryDate) : '—' }}</td>
                <td class="px-4 py-2.5"><span class="px-2 py-0.5 rounded-md text-[11px] font-bold" :class="statusCls(d.status)">{{ d.status }}</span></td>
                <td class="px-4 py-2.5 text-right whitespace-nowrap">
                  <button v-if="d.hasFile !== false" type="button" class="text-[#1989d9] font-semibold hover:underline mr-3 cursor-pointer" @click="open(d)">View</button>
                  <button type="button" class="text-slate-500 font-semibold hover:underline cursor-pointer" @click="historyDoc = d">History</button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div v-if="pages > 1" class="flex items-center justify-between px-4 py-3 border-t border-slate-100 dark:border-slate-800 text-xs">
          <span class="text-slate-500">{{ data?.total }} documents</span>
          <div class="flex gap-2">
            <button type="button" :disabled="page <= 1" class="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40 cursor-pointer" @click="page--">Previous</button>
            <span class="px-2 py-1.5">{{ page }} / {{ pages }}</span>
            <button type="button" :disabled="page >= pages" class="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40 cursor-pointer" @click="page++">Next</button>
          </div>
        </div>
      </div>
    </template>

    <!-- Letter templates -->
    <template v-else>
      <div class="flex items-center justify-between">
        <p class="text-xs text-slate-500">Templates fill in employee details automatically. Generate a letter from an employee's Documents tab.</p>
        <button type="button" class="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-[#1989d9] text-white cursor-pointer" @click="newTemplate"><Plus class="w-4 h-4" /> New template</button>
      </div>
      <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        <div v-for="t in tpl?.templates || []" :key="t.id" class="p-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 space-y-2" :data-template="t.id">
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0">
              <p class="text-sm font-bold text-slate-900 dark:text-white truncate">{{ t.name }}</p>
              <p class="text-[11px] text-slate-500 capitalize">{{ t.kind }} · {{ t.active ? 'Active' : 'Inactive' }}</p>
            </div>
            <div class="flex gap-1 shrink-0">
              <button type="button" class="p-1.5 rounded-lg text-slate-400 hover:text-[#1989d9] hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer" aria-label="Edit template" @click="editing = { ...t }; formError = ''"><Pencil class="w-4 h-4" /></button>
              <button type="button" class="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer" aria-label="Delete template" @click="removeTemplate(t)"><Trash2 class="w-4 h-4" /></button>
            </div>
          </div>
          <p class="text-xs font-semibold text-slate-700 dark:text-slate-200">{{ t.title }}</p>
          <p class="text-xs text-slate-500 line-clamp-3 whitespace-pre-wrap">{{ t.body }}</p>
        </div>
        <p v-if="!tpl?.templates.length" class="p-10 rounded-3xl border border-dashed border-slate-300 dark:border-slate-700 text-center text-sm text-slate-500 md:col-span-2 xl:col-span-3">No templates yet.</p>
      </div>
    </template>

    <DocumentHistoryModal v-if="historyDoc" :document-id="historyDoc.id" :title="`${historyDoc.title} — ${historyDoc.employeeName}`" :can-upload="isHr" @close="historyDoc = null" @uploaded="(m) => { flash(m); historyDoc = null }" />

    <div v-if="editing" class="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs sm:p-4" @click.self="editing = null">
      <form class="w-full sm:max-w-3xl bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl p-6 space-y-4 max-h-[92vh] overflow-y-auto" role="dialog" aria-label="Letter template" @submit.prevent="submitTemplate">
        <div class="flex items-start justify-between">
          <h3 class="text-lg font-bold text-slate-900 dark:text-white">{{ editing.id ? 'Edit template' : 'New letter template' }}</h3>
          <button type="button" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer" aria-label="Close" @click="editing = null"><X class="w-5 h-5" /></button>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label class="text-xs font-semibold text-slate-600 dark:text-slate-300">Template name<input v-model="editing.name" :class="[input, 'mt-1']" maxlength="120" placeholder="e.g. Confirmation letter" /></label>
          <label class="text-xs font-semibold text-slate-600 dark:text-slate-300">Type<select v-model="editing.kind" :class="[input, 'mt-1 capitalize']"><option v-for="k in KINDS" :key="k" :value="k">{{ k }}</option></select></label>
          <label class="text-xs font-semibold text-slate-600 dark:text-slate-300">Letter heading<input v-model="editing.title" :class="[input, 'mt-1']" maxlength="120" placeholder="e.g. Confirmation of Employment" /></label>
        </div>
        <div>
          <p class="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">Insert a field</p>
          <div class="flex flex-wrap gap-1.5">
            <button v-for="p in tpl?.placeholders || []" :key="p.key" type="button" class="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-sky-50 hover:text-[#1989d9] cursor-pointer" :title="p.key" @click="insert(p.key)">{{ p.label }}</button>
          </div>
        </div>
        <label class="block text-xs font-semibold text-slate-600 dark:text-slate-300">Body <span class="font-normal text-slate-400">(leave a blank line between paragraphs)</span>
          <textarea ref="bodyEl" v-model="editing.body" rows="12" :class="[input, 'mt-1 font-mono']"></textarea>
        </label>
        <label class="flex items-center gap-2 text-xs font-semibold"><input v-model="editing.active" type="checkbox" class="rounded" /> Active</label>
        <p v-if="formError" class="text-xs font-semibold text-rose-600">{{ formError }}</p>
        <button type="submit" :disabled="saving" class="w-full px-4 py-2.5 rounded-xl text-sm font-bold bg-[#1989d9] text-white disabled:opacity-50 cursor-pointer">{{ saving ? 'Saving…' : 'Save template' }}</button>
      </form>
    </div>
  </div>
</template>
