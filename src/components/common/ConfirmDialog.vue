<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, watch } from 'vue'
import { AlertTriangle, CheckCircle2, X } from '@lucide/vue'

// In-app confirmation modal replacing native window.confirm() prompts.
const props = withDefaults(
  defineProps<{
    open: boolean
    title: string
    message: string
    confirmLabel?: string
    cancelLabel?: string
    tone?: 'danger' | 'primary' | 'success'
    loading?: boolean
    error?: string
    // When set, a required text box (e.g. the reason for rejecting) is shown.
    reasonLabel?: string
    reason?: string
  }>(),
  {
    confirmLabel: 'Confirm',
    cancelLabel: 'Cancel',
    tone: 'danger',
    loading: false,
    error: '',
    reasonLabel: '',
    reason: '',
  },
)

const emit = defineEmits<{ confirm: []; cancel: []; 'update:reason': [value: string] }>()
const cancelBtn = ref<HTMLButtonElement | null>(null)
const reasonBox = ref<HTMLTextAreaElement | null>(null)
const reasonMissing = computed(() => !!props.reasonLabel && props.reason.trim().length < 3)

const onCancel = () => {
  if (!props.loading) emit('cancel')
}

const onKeydown = (e: KeyboardEvent) => {
  if (e.key === 'Escape' && props.open && !props.loading) emit('cancel')
}

watch(
  () => props.open,
  async (isOpen) => {
    if (isOpen) {
      window.addEventListener('keydown', onKeydown)
      await nextTick()
      if (props.reasonLabel) reasonBox.value?.focus()
      else cancelBtn.value?.focus()
    } else {
      window.removeEventListener('keydown', onKeydown)
    }
  },
  { immediate: true },
)

onUnmounted(() => {
  window.removeEventListener('keydown', onKeydown)
})
</script>

<template>
  <div
    v-if="open"
    class="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs sm:p-4"
    @click.self="onCancel"
  >
    <div
      class="w-full sm:max-w-md bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl p-6 space-y-5 shadow-2xl border border-slate-200/70 dark:border-slate-800"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      aria-describedby="confirm-dialog-message"
    >
      <div class="flex items-start justify-between gap-4">
        <div class="flex items-start gap-3 min-w-0">
          <div
            class="w-10 h-10 rounded-2xl flex items-center justify-center shrink-0"
            :class="
              tone === 'success'
                ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400'
                : tone === 'danger'
                ? 'bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400'
                : 'bg-sky-50 text-[#1989d9] dark:bg-sky-950/60 dark:text-[#38a5e4]'
            "
          >
            <CheckCircle2 v-if="tone === 'success'" class="w-5 h-5" />
            <AlertTriangle v-else class="w-5 h-5" />
          </div>
          <div class="min-w-0">
            <h3 id="confirm-dialog-title" class="text-base font-bold text-slate-900 dark:text-white">
              {{ title }}
            </h3>
            <p id="confirm-dialog-message" class="text-sm text-slate-600 dark:text-slate-300 mt-1 break-words">
              {{ message }}
            </p>
          </div>
        </div>
        <button
          type="button"
          :disabled="loading"
          class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer shrink-0"
          aria-label="Close confirmation"
          @click="onCancel"
        >
          <X class="w-4 h-4" />
        </button>
      </div>

      <label v-if="reasonLabel" class="block">
        <span class="text-xs font-bold text-slate-700 dark:text-slate-200">{{ reasonLabel }} <span class="text-rose-500">*</span></span>
        <textarea
          ref="reasonBox"
          :value="reason"
          rows="3"
          maxlength="500"
          :disabled="loading"
          placeholder="This is shown to the employee"
          class="mt-1.5 w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-800 dark:text-slate-100 focus:outline-hidden focus:border-[#1989d9]"
          @input="emit('update:reason', ($event.target as HTMLTextAreaElement).value)"
        />
      </label>

      <p v-if="error" role="alert" class="px-3 py-2 rounded-xl text-xs font-semibold bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">
        {{ error }}
      </p>

      <div class="flex gap-2">
        <button
          ref="cancelBtn"
          type="button"
          :disabled="loading"
          class="flex-1 px-4 py-2.5 rounded-xl text-sm font-bold border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
          @click="onCancel"
        >
          {{ cancelLabel }}
        </button>
        <button
          type="button"
          :disabled="loading || reasonMissing"
          class="flex-1 px-4 py-2.5 rounded-xl text-sm font-bold text-white disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer transition-colors"
          :class="
            tone === 'success'
              ? 'bg-emerald-600 hover:bg-emerald-700'
              : tone === 'danger'
              ? 'bg-rose-600 hover:bg-rose-700'
              : 'bg-[#1989d9] hover:bg-[#1478c0]'
          "
          @click="emit('confirm')"
        >
          {{ confirmLabel }}
        </button>
      </div>
    </div>
  </div>
</template>
