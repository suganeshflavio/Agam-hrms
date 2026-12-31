<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { Building2, Minimize2, Maximize2, Minus, Network, Plus, ScanSearch } from '@lucide/vue'
import { hrmsApi } from '@/redux/api/hrmsApi'
import { useApiQuery } from '@/redux/vueAdapter'
import type { ApiError } from '@/services/apiClient'
import type { OrgChartPerson } from '@/types/hrms'
import SearchSelect from '@/components/forms/SearchSelect.vue'
import OrgNode from '@/components/org/OrgNode.vue'
import { useAppSelector } from '@/redux/vueAdapter'

// Reporting hierarchy: who works under whom (from each employee's "Reporting to").
const router = useRouter()
const { data, isLoading, error } = useApiQuery<OrgChartPerson[]>(hrmsApi.endpoints.getOrgChart)
const people = computed(() => data.value || [])
const byId = computed(() => new Map(people.value.map((p) => [p.id, p])))
const reportsMap = computed(() => {
  const map = new Map<string, OrgChartPerson[]>()
  for (const p of people.value) {
    if (!p.managerId) continue
    map.set(p.managerId, [...(map.get(p.managerId) || []), p])
  }
  for (const list of map.values()) list.sort((a, b) => a.name.localeCompare(b.name))
  return map
})
const reportsOf = (id: string) => reportsMap.value.get(id) || []
const sizeCache = new Map<string, number>()
watch(people, () => sizeCache.clear())
const teamSize = (id: string): number => {
  if (sizeCache.has(id)) return sizeCache.get(id)!
  const size = reportsOf(id).reduce((n, r) => n + 1 + teamSize(r.id), 0)
  sizeCache.set(id, size)
  return size
}
// Top of the chart: people without a manager, biggest teams first.
const roots = computed(() =>
  people.value.filter((p) => !p.managerId).sort((a, b) => teamSize(b.id) - teamSize(a.id) || a.name.localeCompare(b.name)),
)

const expanded = ref(new Set<string>())
// Start with the top two levels open.
watch(roots, (list) => {
  if (expanded.value.size) return
  expanded.value = new Set(list.filter((r) => reportsOf(r.id).length).map((r) => r.id))
}, { immediate: true })
const toggle = (id: string) => {
  const next = new Set(expanded.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  expanded.value = next
}
const expandAll = () => (expanded.value = new Set(people.value.filter((p) => reportsOf(p.id).length).map((p) => p.id)))
const collapseAll = () => (expanded.value = new Set())

// Find a person: open the chain above them and scroll to their box.
const found = ref('')
const searchOptions = computed(() => people.value.map((p) => ({ value: p.id, label: p.name, hint: p.designation })))
watch(found, async (id) => {
  if (!id) return
  const next = new Set(expanded.value)
  let manager = byId.value.get(id)?.managerId
  while (manager && !next.has(manager)) {
    next.add(manager)
    manager = byId.value.get(manager)?.managerId
  }
  expanded.value = next
  companyOpen.value = true
  // By team: switch to the team they're in when another team is showing.
  let top = id
  while (byId.value.get(top)?.managerId) top = byId.value.get(top)!.managerId!
  if (team.value && team.value !== top) team.value = ''
  await nextTick()
  document.querySelector(`[data-org-person="${id}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' })
})
const me = computed(() => people.value.find((p) => p.isMe))
const unassigned = computed(() => roots.value.filter((r) => !reportsOf(r.id).length))
const tops = computed(() => roots.value.filter((r) => reportsOf(r.id).length))

// Two views: the whole company as one tree (company on top), or one team at a time.
type View = 'company' | 'team'
const VIEW_KEY = 'agam-hrms:org-chart-view'
const view = ref<View>(localStorage.getItem(VIEW_KEY) === 'team' ? 'team' : 'company')
watch(view, (v) => localStorage.setItem(VIEW_KEY, v))
const authUser = useAppSelector((s) => s.auth.user)
const companyName = computed(() => authUser.value?.companyName || 'Company')
const companyOpen = ref(true)
// By team: all teams, or one top-level manager's team.
const team = ref('')
const teamOptions = computed(() => tops.value.map((t) => ({ value: t.id, label: `${t.name}'s team`, hint: `${teamSize(t.id) + 1} people · ${t.department}` })))
const shownTeams = computed(() => (team.value ? tops.value.filter((t) => t.id === team.value) : tops.value))

// Zoom, so a wide company tree can be seen end to end.
const zoom = ref(1)
const canvas = ref<HTMLElement | null>(null)
const setZoom = (z: number) => (zoom.value = Math.round(Math.min(1.5, Math.max(0.3, z)) * 100) / 100)
const centre = () => {
  if (canvas.value) canvas.value.scrollLeft = (canvas.value.scrollWidth - canvas.value.clientWidth) / 2
}
const fit = async (minimum = 0.3) => {
  const tree = canvas.value?.querySelector<HTMLElement>('[data-org-company]')
  if (!canvas.value || !tree) return
  const width = tree.getBoundingClientRect().width / zoom.value // width at 100%
  setZoom(Math.max(minimum, Math.min(1, (canvas.value.clientWidth - 48) / width)))
  await nextTick()
  centre()
}
// Opening the company view: shrink a wide tree to fit (but keep names readable), centred on the company.
watch([view, () => people.value.length], async ([v, count]) => {
  if (v !== 'company' || !count) return
  await nextTick()
  await fit(0.6)
}, { immediate: true })
</script>

<template>
  <div class="space-y-5 max-w-[100rem] mx-auto" data-page="org-chart">
    <div class="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 class="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
          <Network class="w-6 h-6 text-[#1989d9]" /> Org Chart
        </h1>
        <p class="text-xs text-slate-500 dark:text-slate-400 mt-1">Who works under whom, from each employee's “Reporting to”. {{ people.length }} people.</p>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <div class="w-64"><SearchSelect v-model="found" :options="searchOptions" placeholder="Find a person" /></div>
        <button v-if="me" type="button" class="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold" @click="found = ''; found = me.id">Show me</button>
        <button type="button" class="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold" @click="expandAll"><Maximize2 class="w-3.5 h-3.5" /> Expand all</button>
        <button type="button" class="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold" @click="collapseAll"><Minimize2 class="w-3.5 h-3.5" /> Collapse</button>
      </div>
    </div>

    <p v-if="error" class="p-8 text-center text-sm text-rose-600">{{ (error as ApiError)?.data || 'Could not load the org chart' }}</p>
    <p v-else-if="isLoading && !data" class="p-8 text-center text-sm text-slate-400">Loading…</p>
    <template v-else>
      <div class="flex flex-wrap items-center gap-2" data-org-view>
        <div class="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold" role="tablist" aria-label="Org chart view">
          <button
            v-for="v in ([['company', 'Whole company'], ['team', 'By team']] as const)" :key="v[0]" type="button" role="tab"
            :aria-selected="view === v[0]" :data-view="v[0]"
            :class="['px-3 py-1.5 rounded-lg cursor-pointer', view === v[0] ? 'bg-white dark:bg-slate-900 text-[#0e6db3] dark:text-[#38a5e4] shadow-xs' : 'text-slate-500']"
            @click="view = v[0]"
          >{{ v[1] }}</button>
        </div>
        <div v-if="view === 'team'" class="w-72"><SearchSelect v-model="team" :options="teamOptions" placeholder="All teams" clearable /></div>
        <div v-else class="inline-flex items-center gap-1 ml-auto text-xs" aria-label="Zoom">
          <button type="button" class="p-2 rounded-lg border border-slate-200 dark:border-slate-700" title="Zoom out" @click="setZoom(zoom - 0.1)"><Minus class="w-3.5 h-3.5" /></button>
          <button type="button" class="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 tabular-nums w-14" title="Actual size" @click="setZoom(1)">{{ Math.round(zoom * 100) }}%</button>
          <button type="button" class="p-2 rounded-lg border border-slate-200 dark:border-slate-700" title="Zoom in" @click="setZoom(zoom + 0.1)"><Plus class="w-3.5 h-3.5" /></button>
          <button type="button" class="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold" @click="fit()"><ScanSearch class="w-3.5 h-3.5" /> Fit to screen</button>
        </div>
      </div>

      <!-- Whole company: one tree, the company on top and every top-level person under it. -->
      <div v-if="view === 'company'" ref="canvas" class="rounded-3xl bg-slate-50 dark:bg-slate-950/40 border border-slate-200/80 dark:border-slate-800 overflow-auto p-6">
        <ul class="org-tree flex w-max mx-auto" :style="{ zoom }" data-org-company>
          <li class="org-node">
            <div class="org-card inline-flex flex-col items-center w-56 rounded-2xl border border-[#1989d9]/40 bg-gradient-to-b from-[#1989d9]/10 to-white dark:to-slate-900 px-3 pt-3 pb-2 shadow-xs">
              <span class="w-10 h-10 rounded-xl bg-[#1989d9] text-white flex items-center justify-center"><Building2 class="w-5 h-5" /></span>
              <span class="mt-1 text-sm font-extrabold text-slate-900 dark:text-white text-center leading-tight">{{ companyName }}</span>
              <span class="text-[10px] text-slate-500">{{ people.length }} people</span>
              <button
                v-if="roots.length" type="button" data-org-toggle
                class="mt-1.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-slate-200 dark:border-slate-700 text-[10px] font-semibold text-slate-600 dark:text-slate-300"
                @click="companyOpen = !companyOpen"
              >{{ roots.length }} at the top</button>
            </div>
            <ul v-if="roots.length && companyOpen" class="org-children">
              <OrgNode
                v-for="r in roots" :key="r.id" :person="r" :reports-of="reportsOf" :team-size="teamSize" :expanded="expanded"
                :highlight="found" @toggle="toggle" @open="(id) => router.push(`/employees/${id}`)"
              />
            </ul>
          </li>
        </ul>
      </div>

      <!-- By team: each top-level manager's team on its own row (or just the chosen team). -->
      <template v-else>
        <div class="rounded-3xl bg-slate-50 dark:bg-slate-950/40 border border-slate-200/80 dark:border-slate-800 overflow-auto p-6 divide-y divide-slate-200/80 dark:divide-slate-800">
          <div v-for="r in shownTeams" :key="r.id" class="py-6 first:pt-0 last:pb-0" data-org-tree>
            <p class="mb-3 text-[11px] font-bold uppercase tracking-wider text-slate-400 text-center">{{ r.name }}'s team · {{ teamSize(r.id) + 1 }} people</p>
            <ul class="org-tree flex w-max mx-auto">
              <OrgNode
                :person="r" :reports-of="reportsOf" :team-size="teamSize" :expanded="expanded"
                :highlight="found" @toggle="toggle" @open="(id) => router.push(`/employees/${id}`)"
              />
            </ul>
          </div>
          <p v-if="!tops.length" class="text-center text-sm text-slate-400">Nobody has a “Reporting to” set yet.</p>
        </div>
        <section v-if="unassigned.length && !team" class="space-y-2">
          <h2 class="text-sm font-bold text-slate-800 dark:text-slate-100">Not in a reporting line ({{ unassigned.length }})</h2>
          <p class="text-xs text-slate-500">No manager set and nobody reporting to them. Set “Reporting to” in the employee wizard.</p>
          <ul class="org-tree flex flex-wrap gap-3">
            <OrgNode
              v-for="r in unassigned" :key="r.id" :person="r" :reports-of="reportsOf" :team-size="teamSize" :expanded="expanded"
              :highlight="found" @toggle="toggle" @open="(id) => router.push(`/employees/${id}`)"
            />
          </ul>
        </section>
      </template>
    </template>
  </div>
</template>

<style>
/* Top-down org chart connectors: a line down from the manager, a bar across
   the direct reports, and a line down into each of them. */
.org-tree .org-node {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
}
.org-children {
  position: relative;
  display: flex;
  justify-content: center;
  padding-top: 1.25rem;
}
.org-children::before {
  content: '';
  position: absolute;
  top: 0;
  left: 50%;
  height: 1.25rem;
  border-left: 1px solid rgb(203 213 225);
}
.org-children > .org-node {
  padding: 1.25rem 0.5rem 0;
}
.org-children > .org-node::before,
.org-children > .org-node::after {
  content: '';
  position: absolute;
  top: 0;
  right: 50%;
  width: 50%;
  height: 1.25rem;
  border-top: 1px solid rgb(203 213 225);
}
.org-children > .org-node::after {
  right: auto;
  left: 50%;
  border-left: 1px solid rgb(203 213 225);
}
.org-children > .org-node:first-child::before,
.org-children > .org-node:last-child::after {
  border-top: 0;
}
.org-children > .org-node:last-child::before {
  border-right: 1px solid rgb(203 213 225);
}
.org-children > .org-node:last-child:not(:only-child)::after {
  border-left: 0;
}
.org-children > .org-node:only-child::before {
  display: none;
}
.org-children > .org-node:only-child::after {
  border-top: 0;
}
.dark .org-children::before,
.dark .org-children > .org-node::before,
.dark .org-children > .org-node::after {
  border-color: rgb(51 65 85);
}
</style>
