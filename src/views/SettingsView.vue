<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  Award, Banknote, Building, CalendarCheck, CheckCircle2, Clock, GitBranch, IdCard, MapPin, Megaphone, Network, ShieldCheck, SlidersHorizontal,
} from '@lucide/vue'
import AdminView from '@/views/AdminView.vue'
import { apiRequest, type ApiError } from '@/services/apiClient'
import { usePermissions } from '@/composables/usePermissions'
import { refreshSession } from '@/services/sessionSync'

// Settings (Odoo-style): a list of sections on the left, the chosen one on the right.
// "General" holds company-wide switches, saved in the company settings
// (GET/PATCH /administration/company/settings); the rest is HR Administration.
// The section is kept in the address (?section=roles), so it survives a refresh.
type Section = 'general' | 'company' | 'branches' | 'grades' | 'roles' | 'workflows' | 'departments' | 'announcements'
const SECTIONS: { group: string; items: { id: Section; label: string; icon: unknown }[] }[] = [
  { group: 'Company rules', items: [{ id: 'general', label: 'General', icon: SlidersHorizontal }] },
  {
    group: 'HR Administration',
    items: [
      { id: 'company', label: 'Company Profile', icon: Building },
      { id: 'branches', label: 'Branches & Locations', icon: MapPin },
      { id: 'grades', label: 'Grades', icon: Award },
      { id: 'roles', label: 'Roles & Permissions', icon: ShieldCheck },
      { id: 'workflows', label: 'Approval Workflows', icon: GitBranch },
      { id: 'departments', label: 'Departments', icon: Network },
      { id: 'announcements', label: 'Announcements & Policies', icon: Megaphone },
    ],
  },
]
const route = useRoute()
const router = useRouter()
const allIds = SECTIONS.flatMap((g) => g.items.map((i) => i.id))
// The old HR Administration address (/admin) opens on the company profile.
const section = computed<Section>(() => {
  const asked = String(route.query.section || '') as Section
  if (allIds.includes(asked)) return asked
  return route.path.startsWith('/admin') ? 'company' : 'general'
})
const sectionLabel = computed(() => SECTIONS.flatMap((g) => g.items).find((i) => i.id === section.value)?.label)
const pick = (id: Section) => router.replace({ query: { ...route.query, section: id } })
interface CompanySettings {
  employee?: { code_prefix?: string | null }
  next_employee_code?: string | null
  leave?: { encashment_enabled?: boolean }
  payroll?: { module_enabled?: boolean }
  attendance?: { late_regularizations_per_month?: number | null }
}

const { can } = usePermissions()
const canEdit = computed(() => can('admin', 'edit'))

const loading = ref(true)
const saving = ref(false)
const loadError = ref('')
const saveError = ref('')
const saved = ref('')
const form = reactive({ payrollEnabled: false, encashmentEnabled: true, lateLimitOn: false, lateLimit: 3 as number | '', codePrefix: '' })
const nextEmployeeCode = ref('')

onMounted(async () => {
  try {
    const s = await apiRequest<CompanySettings>('/administration/company/settings')
    form.payrollEnabled = s.payroll?.module_enabled === true
    form.codePrefix = s.employee?.code_prefix || ''
    nextEmployeeCode.value = s.next_employee_code || ''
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

// The on/off switches save as soon as they're flipped (no separate Save needed);
// the signed-in user's menu updates straight away.
const toggling = ref<'' | 'payroll' | 'encashment'>('')
const saveSwitch = async (which: 'payroll' | 'encashment') => {
  saveError.value = ''
  saved.value = ''
  const on = which === 'payroll' ? form.payrollEnabled : form.encashmentEnabled
  toggling.value = which
  try {
    await apiRequest('/administration/company/settings', {
      method: 'PATCH',
      body: { settings: which === 'payroll' ? { payroll: { module_enabled: on } } : { leave: { encashment_enabled: on } } },
    })
    saved.value = `${which === 'payroll' ? 'Payroll module' : 'Leave encashment'} turned ${on ? 'on' : 'off'}`
    void refreshSession()
  } catch (err) {
    if (which === 'payroll') form.payrollEnabled = !on
    else form.encashmentEnabled = !on
    saveError.value = (err as ApiError).data || 'Could not save the setting'
  } finally {
    toggling.value = ''
  }
}

const save = async () => {
  saveError.value = ''
  saved.value = ''
  const limit = Number(form.lateLimit)
  if (form.lateLimitOn && (!Number.isInteger(limit) || limit < 0 || limit > 31)) {
    saveError.value = 'Enter 0 to 31 late-punch regularizations per month'
    return
  }
  const prefix = form.codePrefix.trim().toUpperCase()
  if (prefix && !/^[A-Z]{2,5}$/.test(prefix)) {
    saveError.value = 'Employee ID prefix must be 2 to 5 letters, e.g. AGM'
    return
  }
  saving.value = true
  try {
    const res = await apiRequest<CompanySettings>('/administration/company/settings', {
      method: 'PATCH',
      body: {
        settings: {
          attendance: { late_regularizations_per_month: form.lateLimitOn ? limit : null },
          employee: { code_prefix: prefix || null },
        },
      },
    })
    form.codePrefix = prefix
    nextEmployeeCode.value = res.next_employee_code || nextEmployeeCode.value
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
  <div class="max-w-7xl mx-auto space-y-5" data-page="settings">
    <div>
      <h1 class="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
        <SlidersHorizontal class="w-6 h-6 text-[#1989d9]" /> Settings
      </h1>
      <p class="text-xs text-slate-500 dark:text-slate-400 mt-1">Company rules and HR Administration</p>
    </div>

    <div class="flex flex-col lg:flex-row gap-5 items-start">
      <!-- Sections -->
      <nav class="w-full lg:w-60 shrink-0 lg:sticky lg:top-4 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-2" aria-label="Settings sections" data-settings-nav>
        <div v-for="g in SECTIONS" :key="g.group" class="py-1">
          <p class="px-3 pt-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">{{ g.group }}</p>
          <div class="scroll-row lg:flex-col gap-0.5">
            <button
              v-for="item in g.items" :key="item.id" type="button" :data-section="item.id"
              :aria-current="section === item.id ? 'page' : undefined"
              :class="[
                'flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs whitespace-nowrap text-left transition-colors cursor-pointer',
                section === item.id
                  ? 'bg-[#1989d9]/10 dark:bg-[#1989d9]/20 text-[#0e6db3] dark:text-[#38a5e4] font-semibold'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60'
              ]"
              @click="pick(item.id)"
            >
              <component :is="item.icon" class="w-4 h-4 shrink-0" />
              <span>{{ item.label }}</span>
            </button>
          </div>
        </div>
      </nav>

      <!-- Chosen section -->
      <div class="flex-1 min-w-0 w-full space-y-4">
        <h2 v-if="section === 'general'" class="text-base font-bold text-slate-900 dark:text-white">{{ sectionLabel }}</h2>
        <AdminView v-if="section !== 'general'" :section="section" />
        <template v-else>
        <p v-if="loading" class="text-sm text-slate-400">Loading settings…</p>
        <p v-else-if="loadError" class="text-sm text-rose-600">{{ loadError }}</p>
        <form v-else class="space-y-4" @submit.prevent="save">
          <section :class="card" data-setting="payroll">
            <div class="flex items-start gap-4">
              <span class="w-10 h-10 rounded-2xl bg-sky-500/10 text-sky-600 flex items-center justify-center shrink-0"><Banknote class="w-5 h-5" /></span>
              <div class="flex-1 min-w-0">
                <h2 class="text-sm font-bold text-slate-900 dark:text-white">Payroll module</h2>
                <p class="text-xs text-slate-500 mt-0.5">When off, the Payroll &amp; Tax menu, payroll runs and payslips are hidden for everyone. Salaries on employee records are kept.</p>
              </div>
              <label class="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer select-none">
                <input v-model="form.payrollEnabled" type="checkbox" role="switch" class="peer sr-only" :disabled="!canEdit || !!toggling" aria-label="Payroll module" @change="saveSwitch('payroll')" />
                <span class="relative w-10 h-6 rounded-full bg-slate-300 dark:bg-slate-700 peer-checked:bg-emerald-500 transition-colors after:content-[''] after:absolute after:top-1 after:left-1 after:w-4 after:h-4 after:rounded-full after:bg-white after:transition-transform peer-checked:after:translate-x-4"></span>
                {{ form.payrollEnabled ? 'On' : 'Off' }}
              </label>
            </div>
          </section>

          <section :class="card" data-setting="encashment">
            <div class="flex items-start gap-4">
              <span class="w-10 h-10 rounded-2xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center shrink-0"><CalendarCheck class="w-5 h-5" /></span>
              <div class="flex-1 min-w-0">
                <h2 class="text-sm font-bold text-slate-900 dark:text-white">Leave encashment</h2>
                <p class="text-xs text-slate-500 mt-0.5">When off, nobody can request encashment and the Encashment section is hidden. Leave types keep their encashment rules for when it's turned back on.</p>
              </div>
              <label class="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer select-none">
                <input v-model="form.encashmentEnabled" type="checkbox" role="switch" class="peer sr-only" :disabled="!canEdit || !!toggling" aria-label="Leave encashment" @change="saveSwitch('encashment')" />
                <span class="relative w-10 h-6 rounded-full bg-slate-300 dark:bg-slate-700 peer-checked:bg-emerald-500 transition-colors after:content-[''] after:absolute after:top-1 after:left-1 after:w-4 after:h-4 after:rounded-full after:bg-white after:transition-transform peer-checked:after:translate-x-4"></span>
                {{ form.encashmentEnabled ? 'On' : 'Off' }}
              </label>
            </div>
          </section>

          <section :class="card" data-setting="employee-code">
            <div class="flex items-start gap-4">
              <span class="w-10 h-10 rounded-2xl bg-[#1989d9]/10 text-[#1989d9] flex items-center justify-center shrink-0"><IdCard class="w-5 h-5" /></span>
              <div class="flex-1 min-w-0 space-y-3">
                <div>
                  <h2 class="text-sm font-bold text-slate-900 dark:text-white">Employee ID format</h2>
                  <p class="text-xs text-slate-500 mt-0.5">New employees get the prefix followed by a 4-digit number. Existing IDs don't change.</p>
                </div>
                <label class="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                  Prefix
                  <input
                    v-model="form.codePrefix" type="text" maxlength="5" :disabled="!canEdit" aria-label="Employee ID prefix"
                    :placeholder="nextEmployeeCode.replace(/\d+$/, '') || 'AGM'"
                    class="w-24 px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono uppercase"
                  />
                  <span v-if="nextEmployeeCode" class="text-slate-500">Next ID: <span class="font-mono font-bold text-slate-800 dark:text-slate-100" data-next-code>{{ form.codePrefix.trim() ? form.codePrefix.trim().toUpperCase() + nextEmployeeCode.replace(/^[A-Z]+/, '') : nextEmployeeCode }}</span></span>
                </label>
              </div>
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
        </template>
      </div>
    </div>
  </div>
</template>
