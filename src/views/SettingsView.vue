<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { ArrowRight, CalendarCheck, CheckCircle2, Clock, ShieldCheck, SlidersHorizontal } from '@lucide/vue'
import { apiRequest, type ApiError } from '@/services/apiClient'
import { usePermissions } from '@/composables/usePermissions'
import { refreshSession } from '@/services/sessionSync'

// Settings: company-wide switches, with HR Administration underneath.
// Saved in the company settings (GET/PATCH /administration/company/settings).
interface CompanySettings {
  leave?: { encashment_enabled?: boolean }
  attendance?: { late_regularizations_per_month?: number | null }
}

const { can } = usePermissions()
const canEdit = computed(() => can('admin', 'edit'))

const loading = ref(true)
const saving = ref(false)
const loadError = ref('')
const saveError = ref('')
const saved = ref('')
const form = reactive({ encashmentEnabled: true, lateLimitOn: false, lateLimit: 3 as number | '' })

onMounted(async () => {
  try {
    const s = await apiRequest<CompanySettings>('/administration/company/settings')
    form.encashmentEnabled = s.leave?.encashment_enabled !== false
    const late = s.attendance?.late_regularizations_per_month
    form.lateLimitOn = late != null
    form.lateLimit = late ?? 3
  } catch (err) {
    loadError.value = (err as ApiError).data || 'Could not load the settings'
  } finally {
    loading.value = false
  }
})

const save = async () => {
  saveError.value = ''
  saved.value = ''
  const limit = Number(form.lateLimit)
  if (form.lateLimitOn && (!Number.isInteger(limit) || limit < 0 || limit > 31)) {
    saveError.value = 'Enter 0 to 31 late-punch regularizations per month'
    return
  }
  saving.value = true
  try {
    await apiRequest('/administration/company/settings', {
      method: 'PATCH',
      body: {
        settings: {
          leave: { encashment_enabled: form.encashmentEnabled },
          attendance: { late_regularizations_per_month: form.lateLimitOn ? limit : null },
        },
      },
    })
    saved.value = 'Settings saved'
    void refreshSession()
  } catch (err) {
    saveError.value = (err as ApiError).data || 'Could not save the settings'
  } finally {
    saving.value = false
  }
}

const card = 'rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6'
</script>

<template>
  <div class="space-y-6 max-w-5xl mx-auto" data-page="settings">
    <div>
      <h1 class="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
        <SlidersHorizontal class="w-6 h-6 text-[#1989d9]" /> Settings
      </h1>
      <p class="text-xs text-slate-500 dark:text-slate-400 mt-1">Company-wide rules, and HR Administration</p>
    </div>

    <RouterLink
      to="/admin" data-settings-admin
      :class="[card, 'flex items-center gap-4 hover:border-[#1989d9]/50 transition-colors']"
    >
      <span class="w-11 h-11 rounded-2xl bg-[#1989d9]/10 text-[#1989d9] flex items-center justify-center shrink-0"><ShieldCheck class="w-5 h-5" /></span>
      <span class="flex-1 min-w-0">
        <span class="block text-sm font-bold text-slate-900 dark:text-white">HR Administration</span>
        <span class="block text-xs text-slate-500">Company profile, branches, grades, roles &amp; permissions, approval workflows, departments, announcements</span>
      </span>
      <ArrowRight class="w-4 h-4 text-slate-400" />
    </RouterLink>

    <p v-if="loading" class="text-sm text-slate-400">Loading settings…</p>
    <p v-else-if="loadError" class="text-sm text-rose-600">{{ loadError }}</p>
    <form v-else class="space-y-4" @submit.prevent="save">
      <section :class="card" data-setting="encashment">
        <div class="flex items-start gap-4">
          <span class="w-10 h-10 rounded-2xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center shrink-0"><CalendarCheck class="w-5 h-5" /></span>
          <div class="flex-1 min-w-0">
            <h2 class="text-sm font-bold text-slate-900 dark:text-white">Leave encashment</h2>
            <p class="text-xs text-slate-500 mt-0.5">When off, nobody can request encashment and the Encashment section is hidden. Leave types keep their encashment rules for when it's turned back on.</p>
          </div>
          <label class="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer select-none">
            <input v-model="form.encashmentEnabled" type="checkbox" role="switch" class="peer sr-only" :disabled="!canEdit" aria-label="Leave encashment" />
            <span class="relative w-10 h-6 rounded-full bg-slate-300 dark:bg-slate-700 peer-checked:bg-emerald-500 transition-colors after:content-[''] after:absolute after:top-1 after:left-1 after:w-4 after:h-4 after:rounded-full after:bg-white after:transition-transform peer-checked:after:translate-x-4"></span>
            {{ form.encashmentEnabled ? 'On' : 'Off' }}
          </label>
        </div>
      </section>

      <section :class="card" data-setting="late-punch">
        <div class="flex items-start gap-4">
          <span class="w-10 h-10 rounded-2xl bg-amber-500/10 text-amber-600 flex items-center justify-center shrink-0"><Clock class="w-5 h-5" /></span>
          <div class="flex-1 min-w-0 space-y-3">
            <div>
              <h2 class="text-sm font-bold text-slate-900 dark:text-white">Late punch exceptions</h2>
              <p class="text-xs text-slate-500 mt-0.5">How many times a month an employee can regularize a late check-in. Forgotten punches on days they weren't late aren't counted. HR can still correct any day.</p>
            </div>
            <label class="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
              <input v-model="form.lateLimitOn" type="checkbox" class="rounded" :disabled="!canEdit" /> Limit late-punch regularizations
            </label>
            <label v-if="form.lateLimitOn" class="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
              Up to
              <input
                v-model.number="form.lateLimit" type="number" min="0" max="31" :disabled="!canEdit" aria-label="Late-punch regularizations per month"
                class="w-16 px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-right"
              />
              per employee per month
            </label>
          </div>
        </div>
      </section>

      <div class="flex flex-wrap items-center gap-3">
        <button
          v-if="canEdit" type="submit" :disabled="saving"
          class="px-5 py-2.5 rounded-xl bg-[#1989d9] hover:bg-[#0e6db3] text-white text-xs font-semibold disabled:opacity-50"
        >
          {{ saving ? 'Saving…' : 'Save settings' }}
        </button>
        <p v-else class="text-xs text-slate-500">Read-only: your role can't change company settings.</p>
        <p v-if="saved" class="flex items-center gap-1.5 text-xs font-semibold text-emerald-600"><CheckCircle2 class="w-4 h-4" /> {{ saved }}</p>
        <p v-if="saveError" class="text-xs font-semibold text-rose-600" role="alert">{{ saveError }}</p>
      </div>
    </form>
  </div>
</template>
