<script setup lang="ts">
import { computed, ref } from 'vue'
import { Megaphone, Pencil, Pin, Plus, Trash2, X } from '@lucide/vue'
import { hrmsApi } from '@/redux/api/hrmsApi'
import { useApiMutation, useApiQuery } from '@/redux/vueAdapter'
import { usePermissions } from '@/composables/usePermissions'
import type { ApiError } from '@/services/apiClient'
import type { Announcement, Department } from '@/types/hrms'
import { formatDay } from '@/components/attendance/time'
import SearchSelect from '@/components/forms/SearchSelect.vue'
import RichTextEditor from '@/components/forms/RichTextEditor.vue'
import { richTextIsEmpty, sanitizeRichText } from '@/components/forms/richText'
import ListPagination from '@/components/common/ListPagination.vue'
import { usePaged } from '@/composables/usePaged'

// Company announcements. HR posts (to everyone or chosen departments); everyone reads.
const props = withDefaults(defineProps<{ limit?: number; compact?: boolean }>(), { limit: 0, compact: false })
const emit = defineEmits<{ viewAll: [] }>()

const { data: announcements, isLoading, error } = useApiQuery<Announcement[]>(hrmsApi.endpoints.getAnnouncements)
const { data: departments } = useApiQuery<Department[]>(hrmsApi.endpoints.getDepartments)
const [save, { isLoading: saving }] = useApiMutation(hrmsApi.endpoints.saveAnnouncement)
const [remove] = useApiMutation(hrmsApi.endpoints.deleteAnnouncement)

const list = computed(() => (props.limit ? (announcements.value || []).slice(0, props.limit) : announcements.value || []))
// Same rule as the API: the Announcements row in Roles & Permissions (Write).
const { can } = usePermissions()
const canPost = computed(() => can('announcements', 'create'))
const departmentOptions = computed(() => (departments.value || []).map((d) => ({ value: d.id, label: d.name })))

const CATEGORIES: Announcement['category'][] = ['General', 'HR', 'Event', 'Holiday', 'Policy', 'Urgent']
const CATEGORY_CLS: Record<string, string> = {
  Urgent: 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300',
  Event: 'bg-violet-50 text-violet-700 dark:bg-violet-950/50 dark:text-violet-300',
  Holiday: 'bg-cyan-50 text-cyan-700 dark:bg-cyan-950/50 dark:text-cyan-300',
  HR: 'bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300',
  Policy: 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300',
  General: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
}

const editing = ref<(Partial<Announcement> & { notify?: boolean }) | null>(null)
const formError = ref('')
const message = ref('')
const startNew = () => {
  formError.value = ''
  editing.value = { title: '', body: '', category: 'General', pinned: false, departmentIds: [], expiresOn: '', notify: true }
}
const submit = async () => {
  const a = editing.value
  if (!a?.title?.trim() || richTextIsEmpty(a.body || '')) return (formError.value = 'Title and message are required')
  const { error: err } = await save({ ...a, expiresOn: a.expiresOn || undefined })
  if (err) return (formError.value = (err as ApiError).data || 'Could not post the announcement')
  message.value = a.id ? 'Announcement updated' : 'Announcement posted'
  editing.value = null
}
const del = async (a: Announcement) => {
  if (!confirm(`Delete "${a.title}"?`)) return
  const { error: err } = await remove(a.id)
  message.value = err ? (err as ApiError).data || 'Could not delete' : 'Announcement deleted'
}
const audience = (a: Announcement) =>
  a.departmentIds.length ? (departments.value || []).filter((d) => a.departmentIds.includes(d.id)).map((d) => d.name).join(', ') || 'Selected departments' : 'Everyone'
defineExpose({ startNew })
const input = 'w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm focus:outline-none focus:ring-2 focus:ring-[#1989d9]/30'

// Pagination (MOM #24)
const { page, pageItems, total, pageSize, needed } = usePaged(list, 10)
</script>

<template>
  <div class="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden" data-section="announcements">
    <div class="p-4 sm:p-5 flex items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800">
      <div class="flex items-center gap-3">
        <div class="w-10 h-10 rounded-2xl bg-violet-500/10 text-violet-600 flex items-center justify-center shrink-0"><Megaphone class="w-5 h-5" /></div>
        <div>
          <h2 class="text-base font-bold text-slate-900 dark:text-white">Announcements</h2>
          <p class="text-xs text-slate-500 dark:text-slate-400">News and updates from the company</p>
        </div>
      </div>
      <div class="flex items-center gap-2">
        <button v-if="compact && (announcements?.length || 0) > limit && limit" type="button" class="text-xs font-bold text-[#1989d9] hover:underline cursor-pointer" @click="emit('viewAll')">View all</button>
        <button v-if="canPost && !compact" type="button" class="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-[#1989d9] text-white cursor-pointer" @click="startNew"><Plus class="w-4 h-4" /> Post</button>
      </div>
    </div>
    <p v-if="message" class="mx-4 sm:mx-5 mt-3 px-3 py-2 rounded-xl text-xs font-semibold bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300">{{ message }}</p>
    <div v-if="error" class="p-8 text-center text-sm text-rose-600">{{ (error as ApiError)?.data || 'Could not load announcements' }}</div>
    <div v-else-if="isLoading && !announcements" class="p-8 text-center text-sm text-slate-400">Loading…</div>
    <p v-else-if="!list.length" class="p-8 text-center text-sm text-slate-400">No announcements right now.</p>
    <ul v-else class="divide-y divide-slate-100 dark:divide-slate-800">
      <li v-for="a in pageItems" :key="a.id" class="p-4 sm:px-5 space-y-1.5" :data-announcement="a.id">
        <div class="flex items-start justify-between gap-3">
          <div class="min-w-0">
            <p class="flex flex-wrap items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
              <Pin v-if="a.pinned" class="w-3.5 h-3.5 text-amber-500" />{{ a.title }}
              <span class="px-1.5 py-0.5 rounded-md text-[10px] font-bold" :class="CATEGORY_CLS[a.category]">{{ a.category }}</span>
            </p>
            <p class="text-[11px] text-slate-400">{{ a.postedBy }} · {{ formatDay(a.postedOn) }}<template v-if="a.canEdit"> · {{ audience(a) }}</template><template v-if="a.expiresOn"> · until {{ formatDay(a.expiresOn) }}</template></p>
          </div>
          <div v-if="a.canEdit && !compact" class="flex gap-1 shrink-0">
            <button type="button" class="p-1.5 rounded-lg text-slate-400 hover:text-[#1989d9] cursor-pointer" aria-label="Edit announcement" @click="editing = { ...a }; formError = ''"><Pencil class="w-4 h-4" /></button>
            <button type="button" class="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 cursor-pointer" aria-label="Delete announcement" @click="del(a)"><Trash2 class="w-4 h-4" /></button>
          </div>
        </div>
        <!-- eslint-disable-next-line vue/no-v-html -- sanitised by the API and again by sanitizeRichText -->
        <div class="rich-text text-sm text-slate-600 dark:text-slate-300 break-words" :class="compact ? 'line-clamp-2' : ''" v-html="sanitizeRichText(a.body)"></div>
      </li>
    </ul>
    <ListPagination v-if="needed && !compact" v-model:page="page" :total="total" :page-size="pageSize" />

    <div v-if="editing" class="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs sm:p-4" @click.self="editing = null">
      <form class="w-full sm:max-w-lg bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl p-6 space-y-3 max-h-[92vh] overflow-y-auto" role="dialog" aria-label="Announcement" @submit.prevent="submit">
        <div class="flex items-start justify-between">
          <h3 class="text-lg font-bold text-slate-900 dark:text-white">{{ editing.id ? 'Edit announcement' : 'Post an announcement' }}</h3>
          <button type="button" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer" aria-label="Close" @click="editing = null"><X class="w-5 h-5" /></button>
        </div>
        <input v-model="editing.title" :class="input" maxlength="160" placeholder="Title" aria-label="Title" />
        <RichTextEditor v-model="editing.body" placeholder="Message — use the toolbar for bold, underline, lists and links" aria-label="Message" />
        <div class="grid grid-cols-2 gap-2">
          <label class="text-xs font-semibold text-slate-500">Category<select v-model="editing.category" :class="[input, 'mt-1']"><option v-for="c in CATEGORIES" :key="c">{{ c }}</option></select></label>
          <label class="text-xs font-semibold text-slate-500">Show until (optional)<input v-model="editing.expiresOn" type="date" :class="[input, 'mt-1']" /></label>
        </div>
        <div>
          <p class="text-xs font-semibold text-slate-500 mb-1">Audience <span class="font-normal text-slate-400">(none selected = everyone)</span></p>
          <SearchSelect
            id="announcement-audience" v-model="(editing.departmentIds as string[])" multiple
            :options="departmentOptions" placeholder="Everyone — or pick departments"
          />
        </div>
        <div class="flex flex-wrap gap-4 text-xs font-semibold">
          <label class="flex items-center gap-2"><input v-model="editing.pinned" type="checkbox" class="rounded" /> Pin to top</label>
          <label v-if="!editing.id" class="flex items-center gap-2"><input v-model="editing.notify" type="checkbox" class="rounded" /> Notify people (bell)</label>
        </div>
        <p v-if="formError" class="text-xs font-semibold text-rose-600">{{ formError }}</p>
        <button type="submit" :disabled="saving" class="w-full px-4 py-2.5 rounded-xl text-sm font-bold bg-[#1989d9] text-white disabled:opacity-50 cursor-pointer">{{ saving ? 'Saving…' : editing.id ? 'Save' : 'Post' }}</button>
      </form>
    </div>
  </div>
</template>
