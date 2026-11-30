<script setup lang="ts">
import { computed, ref } from 'vue'
import { FileSignature, X } from '@lucide/vue'
import { hrmsApi } from '@/redux/api/hrmsApi'
import { useApiMutation, useApiQuery } from '@/redux/vueAdapter'
import type { ApiError } from '@/services/apiClient'
import type { LetterTemplate } from '@/types/hrms'

// Pick a letter template, preview it filled for the employee, and generate the PDF into their documents.
const props = defineProps<{ employeeId: string; employeeName: string }>()
const emit = defineEmits<{ close: []; generated: [message: string] }>()

const { data } = useApiQuery<{ templates: LetterTemplate[] }>(hrmsApi.endpoints.getLetterTemplates)
const templates = computed(() => (data.value?.templates || []).filter((t) => t.active))
const [generate, { isLoading }] = useApiMutation(hrmsApi.endpoints.generateLetter)

const templateId = ref('')
const preview = ref<{ title: string; body: string } | null>(null)
const error = ref('')
const choose = async (id: string) => {
  templateId.value = id
  preview.value = null
  error.value = ''
  if (!id) return
  const { data: res, error: err } = await generate({ employeeId: props.employeeId, templateId: id, preview: true })
  if (err) return (error.value = (err as ApiError).data || 'Could not preview the letter')
  preview.value = res as unknown as { title: string; body: string }
}
const create = async () => {
  const { error: err } = await generate({ employeeId: props.employeeId, templateId: templateId.value })
  if (err) return (error.value = (err as ApiError).data || 'Could not generate the letter')
  emit('generated', 'Letter generated and added to documents')
  emit('close')
}
</script>

<template>
  <div class="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs sm:p-4" @click.self="emit('close')">
    <div class="w-full sm:max-w-2xl bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl p-6 space-y-4 max-h-[92vh] overflow-y-auto" role="dialog" aria-modal="true" aria-label="Generate letter">
      <div class="flex items-start justify-between gap-4">
        <div>
          <h3 class="flex items-center gap-2 text-lg font-bold text-slate-900 dark:text-white"><FileSignature class="w-5 h-5 text-indigo-500" /> Generate letter</h3>
          <p class="text-xs text-slate-500">For {{ employeeName }}</p>
        </div>
        <button type="button" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer" aria-label="Close" @click="emit('close')"><X class="w-5 h-5" /></button>
      </div>
      <p v-if="!templates.length" class="text-sm text-slate-500">No letter templates yet. Create them under Document Library → Letter Templates.</p>
      <select v-else :value="templateId" aria-label="Template" class="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm" @change="choose(($event.target as HTMLSelectElement).value)">
        <option value="">Choose a template…</option>
        <option v-for="t in templates" :key="t.id" :value="t.id">{{ t.name }}</option>
      </select>
      <div v-if="preview" class="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 space-y-3" data-letter-preview>
        <p class="text-center text-sm font-extrabold uppercase tracking-wide">{{ preview.title }}</p>
        <p class="text-sm text-slate-700 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">{{ preview.body }}</p>
      </div>
      <p v-if="error" class="text-xs font-semibold text-rose-600">{{ error }}</p>
      <button type="button" :disabled="!preview || isLoading" class="w-full px-4 py-2.5 rounded-xl text-sm font-bold bg-[#1989d9] text-white disabled:opacity-50 cursor-pointer" @click="create">
        {{ isLoading ? 'Working…' : 'Generate PDF into documents' }}
      </button>
    </div>
  </div>
</template>
