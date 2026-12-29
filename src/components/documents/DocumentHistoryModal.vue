<script setup lang="ts">
import { ref } from 'vue'
import { History, UploadCloud, X } from '@lucide/vue'
import { hrmsApi } from '@/redux/api/hrmsApi'
import { useApiMutation, useApiQuery } from '@/redux/vueAdapter'
import { apiBlob, type ApiError } from '@/services/apiClient'
import type { DocumentHistory } from '@/types/hrms'
import { formatDay } from '@/components/attendance/time'

// Versions of a document (newest first), its access log, and uploading a new version.
const props = defineProps<{ documentId: string; title: string; canUpload?: boolean }>()
const emit = defineEmits<{ close: []; uploaded: [message: string] }>()

const { data: history, isLoading, error } = useApiQuery<DocumentHistory>(hrmsApi.endpoints.getDocumentHistory, () => props.documentId)
const [uploadVersion, { isLoading: uploading }] = useApiMutation(hrmsApi.endpoints.uploadDocumentVersion)

const uploadError = ref('')
const latestId = () => history.value?.versions.find((v) => v.current)?.id || props.documentId
const onFile = async (event: Event) => {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  uploadError.value = ''
  if (!file) return
  if (!['application/pdf', 'image/jpeg', 'image/png'].includes(file.type)) return (uploadError.value = 'Only PDF, JPG or PNG files are allowed')
  if (file.size > 10 * 1048576) return (uploadError.value = 'Files must be smaller than 10 MB')
  const { error: err } = await uploadVersion({ id: latestId(), file })
  if (err) return (uploadError.value = (err as ApiError).data || 'Could not upload the new version')
  emit('uploaded', 'New version uploaded')
}
const open = async (id: string) => {
  const tab = window.open('', '_blank')
  try {
    const url = URL.createObjectURL(await apiBlob(`/app/documents/${id}/file`))
    if (tab) tab.location.href = url
    else window.location.href = url
  } catch (err) {
    tab?.close()
    uploadError.value = (err as ApiError).data || 'Could not open the file'
  }
}
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
</script>

<template>
  <div class="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs sm:p-4" @click.self="emit('close')">
    <div class="w-full sm:max-w-2xl bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl p-6 space-y-5 max-h-[92vh] overflow-y-auto" role="dialog" aria-modal="true" :aria-label="`History of ${title}`">
      <div class="flex items-start justify-between gap-4">
        <div class="min-w-0">
          <h3 class="flex items-center gap-2 text-lg font-bold text-slate-900 dark:text-white"><History class="w-5 h-5 text-indigo-500" /> Document history</h3>
          <p class="text-xs text-slate-500 truncate">{{ title }}</p>
        </div>
        <button type="button" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer" aria-label="Close" @click="emit('close')"><X class="w-5 h-5" /></button>
      </div>

      <label v-if="canUpload" class="flex items-center justify-center gap-2 p-3 rounded-2xl border-2 border-dashed border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer hover:border-[#1989d9]">
        <UploadCloud class="w-4 h-4 text-[#1989d9]" /> {{ uploading ? 'Uploading…' : 'Upload a new version (the current one is kept in history)' }}
        <input type="file" accept="application/pdf,image/jpeg,image/png" class="hidden" :disabled="uploading" @change="onFile" />
      </label>
      <p v-if="uploadError" class="text-xs font-semibold text-rose-600">{{ uploadError }}</p>

      <div v-if="error" class="text-sm text-rose-600">{{ (error as ApiError)?.data || 'Could not load the history' }}</div>
      <div v-else-if="isLoading && !history" class="h-24 rounded-2xl bg-slate-100 dark:bg-slate-800 animate-pulse"></div>
      <template v-else-if="history">
        <div>
          <p class="text-[11px] font-bold uppercase tracking-wide text-slate-400 mb-2">Versions</p>
          <ul class="space-y-1.5">
            <li v-for="v in history.versions" :key="v.id" class="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 text-xs" :data-version="v.version">
              <span class="min-w-0 truncate"><b>v{{ v.version }}</b> · {{ formatDay(v.uploadDate) }} · {{ v.uploadedBy || '—' }} · {{ v.fileSize }}
                <span v-if="v.current" class="ml-1 px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 font-bold">Current</span>
              </span>
              <button v-if="v.hasFile !== false" type="button" class="text-[#1989d9] font-semibold hover:underline shrink-0 cursor-pointer" @click="open(v.id)">View</button>
            </li>
          </ul>
        </div>
        <div v-if="history.showAccessLog">
          <p class="text-[11px] font-bold uppercase tracking-wide text-slate-400 mb-2">Access log</p>
          <ul class="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            <li v-for="e in history.events" :key="e.id" class="py-2 flex justify-between gap-2">
              <span><b>{{ e.event }}</b> by {{ e.by }}<template v-if="e.version"> · v{{ e.version }}</template><span v-if="e.remarks" class="text-slate-400"> · {{ e.remarks }}</span></span>
              <span class="text-slate-400 shrink-0">{{ when(e.at) }}</span>
            </li>
            <li v-if="!history.events.length" class="py-2 text-slate-400">No activity recorded yet.</li>
          </ul>
        </div>
      </template>
    </div>
  </div>
</template>
