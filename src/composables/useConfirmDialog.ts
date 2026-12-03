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
  onConfirm: () => Promise<void | { error?: unknown }>
}

/**
 * Shared state controller for ConfirmDialog across approve, reject, and delete actions.
 */
export function useConfirmDialog() {
  const active = ref<ConfirmOptions | null>(null)
  const loading = ref(false)
  const error = ref('')

  const ask = (options: ConfirmOptions) => {
    error.value = ''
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
    error.value = ''
    loading.value = true
    try {
      const result = await current.onConfirm()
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
    }
  })

  return { ask, cancel, confirm, dialogProps, isConfirming: loading }
}
