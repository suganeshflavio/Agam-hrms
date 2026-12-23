import { computed, ref } from 'vue'
import type { ApiError } from '@/services/apiClient'

export type ConfirmTone = 'danger' | 'primary' | 'success'

export interface ConfirmOptions {
  title: string
  message: string
  confirmLabel?: string
  loadingLabel?: string
  cancelLabel?: string
  tone?: ConfirmTone
  fallbackError?: string
  // Ask for a required reason (e.g. when rejecting); it is passed to onConfirm.
  reasonLabel?: string
  onConfirm: (reason: string) => Promise<void | { error?: unknown }>
}

/**
 * Shared state controller for ConfirmDialog across approve, reject, and delete actions.
 */
export function useConfirmDialog() {
  const active = ref<ConfirmOptions | null>(null)
  const loading = ref(false)
  const error = ref('')
  const reason = ref('')

  const ask = (options: ConfirmOptions) => {
    error.value = ''
    reason.value = ''
    active.value = options
  }

  const cancel = () => {
    if (loading.value) return
    active.value = null
    error.value = ''
  }

  const confirm = async () => {
    const current = active.value
    if (!current || loading.value) return
    if (current.reasonLabel && reason.value.trim().length < 3) {
      error.value = 'Please give a reason'
      return
    }
    error.value = ''
    loading.value = true
    try {
      const result = await current.onConfirm(reason.value.trim())
      if (result && typeof result === 'object' && 'error' in result && result.error) {
        error.value = (result.error as ApiError).data || current.fallbackError || 'Action failed'
        return
      }
      active.value = null
    } catch (err) {
      error.value = (err as ApiError)?.data || current.fallbackError || 'Action failed'
    } finally {
      loading.value = false
    }
  }

  const dialogProps = computed(() => {
    const o = active.value
    const label = o?.confirmLabel || 'Confirm'
    return {
      open: !!o,
      title: o?.title || '',
      message: o?.message || '',
      confirmLabel: loading.value ? o?.loadingLabel || `${label}…` : label,
      cancelLabel: o?.cancelLabel || 'Cancel',
      tone: o?.tone || ('danger' as ConfirmTone),
      loading: loading.value,
      error: error.value,
      reasonLabel: o?.reasonLabel || '',
      reason: reason.value,
      'onUpdate:reason': (value: string) => {
        reason.value = value
      },
    }
  })

  return { ask, cancel, confirm, dialogProps, isConfirming: loading }
}
