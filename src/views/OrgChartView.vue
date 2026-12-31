<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import {
  ArrowUp, Building2, CalendarDays, ChevronRight, Crosshair, Hash, Mail, MapPin, Maximize2, Minimize2, Minus, Network, Plus,
  ScanSearch, User, Users, X,
} from '@lucide/vue'
import { hrmsApi } from '@/redux/api/hrmsApi'
import { useApiQuery, useAppSelector } from '@/redux/vueAdapter'
import type { ApiError } from '@/services/apiClient'
import type { OrgChartPerson } from '@/types/hrms'
import SearchSelect from '@/components/forms/SearchSelect.vue'
import EmployeeAvatar from '@/components/common/EmployeeAvatar.vue'
import OrgNode from '@/components/org/OrgNode.vue'
import { departmentColor } from '@/components/org/orgColors'
import { usePermissions } from '@/composables/usePermissions'

// Org chart in the style of BambooHR: photo cards with a direct-reports bubble,
// a details panel when a person is clicked, "focus" on one person's team with a
// path back up, drag to move around and Ctrl/⌘ + scroll to zoom.
const router = useRouter()
const { can } = usePermissions()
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
// Managers above someone, nearest first.
const chainAbove = (id: string) => {
  const chain: OrgChartPerson[] = []
  let manager = byId.value.get(id)?.managerId
  while (manager && byId.value.get(manager) && !chain.some((c) => c.id === manager)) {
    chain.push(byId.value.get(manager)!)
    manager = byId.value.get(manager)?.managerId
  }
  return chain
}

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

const unassigned = computed(() => roots.value.filter((r) => !reportsOf(r.id).length))
const tops = computed(() => roots.value.filter((r) => reportsOf(r.id).length))
const me = computed(() => people.value.find((p) => p.isMe))

// Views: the whole company as one tree, or one team at a time.
type View = 'company' | 'team'
const VIEW_KEY = 'agam-hrms:org-chart-view'
const view = ref<View>(localStorage.getItem(VIEW_KEY) === 'team' ? 'team' : 'company')
watch(view, (v) => localStorage.setItem(VIEW_KEY, v))
const authUser = useAppSelector((s) => s.auth.user)
const companyName = computed(() => authUser.value?.companyName || 'Company')
const companyOpen = ref(true)
const team = ref('')
const teamOptions = computed(() => tops.value.map((t) => ({ value: t.id, label: `${t.name}'s team`, hint: `${teamSize(t.id) + 1} people · ${t.department}` })))
const shownTeams = computed(() => (team.value ? tops.value.filter((t) => t.id === team.value) : tops.value))

// ---------------------------------------------------------------- selection & focus
const selectedId = ref('')
const selected = computed(() => byId.value.get(selectedId.value))
const selectedManager = computed(() => (selected.value?.managerId ? byId.value.get(selected.value.managerId) : undefined))
const select = (id: string) => (selectedId.value = selectedId.value === id ? '' : id)
const canOpenProfile = (p: OrgChartPerson) => !!p.isMe || can('employees')
const tenure = (iso?: string) => {
  if (!iso) return ''
  const from = new Date(iso)
  const months = (new Date().getFullYear() - from.getFullYear()) * 12 + new Date().getMonth() - from.getMonth()
  const y = Math.floor(months / 12)
  const m = months % 12
  return [y && `${y} yr${y === 1 ? '' : 's'}`, m && `${m} mo`].filter(Boolean).join(' ') || 'New joiner'
}
const formatDate = (iso?: string) => (iso ? new Date(iso).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' }) : '')

// Focus: the person's manager on top, the person, and their whole team below.
const focusId = ref('')
const focusPerson = computed(() => byId.value.get(focusId.value))
const focusManager = computed(() => (focusPerson.value?.managerId ? byId.value.get(focusPerson.value.managerId) : undefined))
const focusTrail = computed(() => (focusPerson.value ? chainAbove(focusPerson.value.id).reverse() : []))
const focusRoot = computed(() => focusManager.value || focusPerson.value)
const focusReportsOf = (id: string) => (focusManager.value && id === focusManager.value.id && focusPerson.value ? [focusPerson.value] : reportsOf(id))
const focusOn = async (id: string) => {
  focusId.value = id
  selectedId.value = id
  const next = new Set(expanded.value)
  next.add(id)
  const manager = byId.value.get(id)?.managerId
  if (manager) next.add(manager)
  expanded.value = next
  await nextTick()
  await fit(0.6)
}
const clearFocus = async () => {
  focusId.value = ''
  await nextTick()
  if (view.value === 'company') await fit(0.6)
}

// Find a person: open the chain above them, select them and scroll to their card.
const found = ref('')
const searchOptions = computed(() => people.value.map((p) => ({ value: p.id, label: p.name, hint: `${p.designation} · ${p.department}` })))
watch(found, async (id) => {
  if (!id) return
  if (focusId.value) focusId.value = ''
  const next = new Set(expanded.value)
  for (const m of chainAbove(id)) next.add(m.id)
  expanded.value = next
  companyOpen.value = true
  const above = chainAbove(id)
  const top = above[above.length - 1]?.id || id
  if (team.value && team.value !== top) team.value = ''
  selectedId.value = id
  await nextTick()
  document.querySelector(`[data-org-person="${id}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' })
  found.value = ''
})

// ---------------------------------------------------------------- canvas: zoom & pan
const zoom = ref(1)
const canvas = ref<HTMLElement | null>(null)
const setZoom = (z: number) => (zoom.value = Math.round(Math.min(1.5, Math.max(0.3, z)) * 100) / 100)
const centre = () => {
  if (canvas.value) canvas.value.scrollLeft = (canvas.value.scrollWidth - canvas.value.clientWidth) / 2
}
const fit = async (minimum = 0.3) => {
  await nextTick()
  const tree = canvas.value?.querySelector<HTMLElement>('[data-org-company]')
  if (!canvas.value || !tree) return
  const width = tree.getBoundingClientRect().width / zoom.value // width at 100%
  setZoom(Math.max(minimum, Math.min(1, (canvas.value.clientWidth - 48) / width)))
  await nextTick()
  centre()
}
// Opening the company view: shrink a wide tree to fit (but keep names readable), centred.
watch([view, () => people.value.length], async ([v, count]) => {
  if (v !== 'company' || !count) return
  await fit(0.6)
}, { immediate: true })
const onWheel = (e: WheelEvent) => {
  if (!e.ctrlKey && !e.metaKey) return
  e.preventDefault()
  setZoom(zoom.value * (e.deltaY < 0 ? 1.1 : 0.9))
}
// Drag the empty space to move around, like a map.
let drag: { x: number; y: number; left: number; top: number } | null = null
const dragging = ref(false)
const onPointerDown = (e: PointerEvent) => {
  if (!canvas.value || e.button !== 0 || (e.target as HTMLElement).closest('button, [role="button"], a, input')) return
  drag = { x: e.clientX, y: e.clientY, left: canvas.value.scrollLeft, top: canvas.value.scrollTop }
  dragging.value = true
}
const onPointerMove = (e: PointerEvent) => {
  if (!drag || !canvas.value) return
  canvas.value.scrollLeft = drag.left - (e.clientX - drag.x)
  canvas.value.scrollTop = drag.top - (e.clientY - drag.y)
}
const onPointerUp = () => {
  drag = null
  dragging.value = false
}
const onKey = (e: KeyboardEvent) => {
  if (e.key === 'Escape') selectedId.value = ''
}
onMounted(() => {
  window.addEventListener('pointermove', onPointerMove)
  window.addEventListener('pointerup', onPointerUp)
  window.addEventListener('keydown', onKey)
})
onBeforeUnmount(() => {
  window.removeEventListener('pointermove', onPointerMove)
  window.removeEventListener('pointerup', onPointerUp)
  window.removeEventListener('keydown', onKey)
})
const showCanvas = computed(() => !!focusPerson.value || view.value === 'company')
const btn = 'inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
</script>

<template>
  <div class="space-y-4 max-w-[100rem] mx-auto" data-page="org-chart">
    <div class="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 class="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
          <Network class="w-6 h-6 text-[#1989d9]" /> Org Chart
        </h1>
        <p class="text-xs text-slate-500 dark:text-slate-400 mt-1">{{ people.length }} people · click anyone for details · drag to move · Ctrl/⌘ + scroll to zoom</p>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <div class="w-64"><SearchSelect v-model="found" :options="searchOptions" placeholder="Find a person" /></div>
        <button v-if="me" type="button" :class="btn" @click="focusOn(me.id)"><User class="w-3.5 h-3.5" /> My team</button>
        <button type="button" :class="btn" @click="expandAll"><Maximize2 class="w-3.5 h-3.5" /> Expand all</button>
        <button type="button" :class="btn" @click="collapseAll"><Minimize2 class="w-3.5 h-3.5" /> Collapse</button>
      </div>
    </div>

    <p v-if="error" class="p-8 text-center text-sm text-rose-600">{{ (error as ApiError)?.data || 'Could not load the org chart' }}</p>
    <p v-else-if="isLoading && !data" class="p-8 text-center text-sm text-slate-400">Loading…</p>
    <template v-else>
      <div class="flex flex-wrap items-center gap-2" data-org-view>
        <div class="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold" role="tablist" aria-label="Org chart view">
          <button
            v-for="v in ([['company', 'Whole company'], ['team', 'By team']] as const)" :key="v[0]" type="button" role="tab"
            :aria-selected="view === v[0] && !focusPerson" :data-view="v[0]"
            :class="['px-3 py-1.5 rounded-lg cursor-pointer', view === v[0] && !focusPerson ? 'bg-white dark:bg-slate-900 text-[#0e6db3] dark:text-[#38a5e4] shadow-xs' : 'text-slate-500']"
            @click="view = v[0]; clearFocus()"
          >{{ v[1] }}</button>
        </div>
        <div v-if="view === 'team' && !focusPerson" class="w-72"><SearchSelect v-model="team" :options="teamOptions" placeholder="All teams" clearable /></div>

        <!-- Focus: the path back up to the top -->
        <nav v-if="focusPerson" class="flex flex-wrap items-center gap-1 text-xs" aria-label="Reporting line" data-org-trail>
          <button type="button" class="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800" @click="clearFocus()">
            <Building2 class="w-3.5 h-3.5" /> {{ companyName }}
          </button>
          <template v-for="p in focusTrail" :key="p.id">
            <ChevronRight class="w-3.5 h-3.5 text-slate-300" />
            <button type="button" class="px-2 py-1 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800" @click="focusOn(p.id)">{{ p.name }}</button>
          </template>
          <ChevronRight class="w-3.5 h-3.5 text-slate-300" />
          <span class="px-2 py-1 rounded-lg bg-[#1989d9]/10 text-[#0e6db3] dark:text-sky-300 font-semibold">{{ focusPerson.name }}</span>
          <button type="button" class="ml-1 inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500" @click="clearFocus()">
            <X class="w-3 h-3" /> Show everyone
          </button>
        </nav>

        <div v-if="showCanvas" class="inline-flex items-center gap-1 ml-auto text-xs" aria-label="Zoom">
          <button type="button" :class="[btn, '!p-2']" title="Zoom out" @click="setZoom(zoom - 0.1)"><Minus class="w-3.5 h-3.5" /></button>
          <button type="button" :class="[btn, '!px-2 w-14 justify-center tabular-nums']" title="Actual size" @click="setZoom(1)">{{ Math.round(zoom * 100) }}%</button>
          <button type="button" :class="[btn, '!p-2']" title="Zoom in" @click="setZoom(zoom + 0.1)"><Plus class="w-3.5 h-3.5" /></button>
          <button type="button" :class="btn" @click="fit()"><ScanSearch class="w-3.5 h-3.5" /> Fit to screen</button>
        </div>
      </div>

      <div class="flex gap-4 items-start">
      <div class="flex-1 min-w-0 space-y-4">
      <!-- Whole company (or a focused team): one tree on a canvas you can drag and zoom -->
      <div
        v-if="showCanvas" ref="canvas"
        class="org-canvas relative rounded-3xl border border-slate-200/80 dark:border-slate-800 overflow-auto p-8 h-[calc(100vh-15rem)] min-h-[28rem] select-none"
        :class="dragging ? 'cursor-grabbing' : 'cursor-grab'"
        @pointerdown="onPointerDown" @wheel="onWheel"
      >
        <ul v-if="focusPerson && focusRoot" class="org-tree flex w-max mx-auto" :style="{ zoom }" data-org-company>
          <OrgNode
            :person="focusRoot" :reports-of="focusReportsOf" :team-size="teamSize" :expanded="expanded"
            :highlight="focusPerson.id" :selected="selectedId" @toggle="toggle" @select="select"
          />
        </ul>
        <ul v-else class="org-tree flex w-max mx-auto" :style="{ zoom }" data-org-company>
          <li class="org-node">
            <div class="org-card relative mt-7 w-56 rounded-2xl border border-[#1989d9]/40 bg-white dark:bg-slate-900 px-3 pt-9 pb-4 text-center shadow-xs" style="border-top: 3px solid #1989d9">
              <span class="absolute left-1/2 -translate-x-1/2 -top-7 w-14 h-14 rounded-2xl bg-[#1989d9] text-white flex items-center justify-center ring-4 ring-white dark:ring-slate-900"><Building2 class="w-7 h-7" /></span>
              <p class="text-sm font-extrabold text-slate-900 dark:text-white leading-tight">{{ companyName }}</p>
              <p class="mt-0.5 text-[11px] text-slate-500">{{ people.length }} people</p>
              <button
                v-if="roots.length" type="button" data-org-toggle :aria-expanded="companyOpen"
                class="absolute left-1/2 -translate-x-1/2 -bottom-3 z-10 inline-flex items-center h-6 px-2 rounded-full border border-[#1989d9] bg-white dark:bg-slate-900 text-[11px] font-bold text-[#0e6db3] shadow-xs"
                @click="companyOpen = !companyOpen"
              >{{ roots.length }}</button>
            </div>
            <ul v-if="roots.length && companyOpen" class="org-children">
              <OrgNode
                v-for="r in roots" :key="r.id" :person="r" :reports-of="reportsOf" :team-size="teamSize" :expanded="expanded"
                :selected="selectedId" @toggle="toggle" @select="select"
              />
            </ul>
          </li>
        </ul>
      </div>

      <!-- By team: each top-level manager's team on its own row (or just the chosen team) -->
      <template v-else>
        <div class="org-canvas rounded-3xl border border-slate-200/80 dark:border-slate-800 overflow-auto p-6 divide-y divide-slate-200/80 dark:divide-slate-800">
          <div v-for="r in shownTeams" :key="r.id" class="py-6 first:pt-0 last:pb-0" data-org-tree>
            <p class="mb-1 text-[11px] font-bold uppercase tracking-wider text-center" :style="{ color: departmentColor(r.department) }">
              {{ r.name }}'s team · {{ teamSize(r.id) + 1 }} people
            </p>
            <ul class="org-tree flex w-max mx-auto">
              <OrgNode
                :person="r" :reports-of="reportsOf" :team-size="teamSize" :expanded="expanded"
                :selected="selectedId" @toggle="toggle" @select="select"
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
              :selected="selectedId" @toggle="toggle" @select="select"
            />
          </ul>
        </section>
      </template>
      </div>
      <!-- Details panel for the clicked person -->
      <Transition
        enter-active-class="transition duration-150 ease-out" enter-from-class="opacity-0"
        leave-active-class="transition duration-100 ease-in" leave-to-class="opacity-0"
      >
        <aside
          v-if="selected" class="fixed z-40 inset-x-2 bottom-2 max-h-[75vh] lg:sticky lg:inset-auto lg:z-auto lg:w-[22rem] lg:shrink-0 lg:top-4 lg:max-h-[calc(100vh-6rem)] overflow-y-auto rounded-3xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl"
          role="dialog" :aria-label="`${selected.name} details`" data-org-panel
        >
          <div class="h-20 rounded-t-3xl" :style="{ background: `linear-gradient(135deg, ${departmentColor(selected.department)}, ${departmentColor(selected.department)}99)` }"></div>
          <button type="button" class="absolute top-3 right-3 p-1.5 rounded-full bg-white/80 text-slate-600 hover:bg-white" aria-label="Close" @click="selectedId = ''"><X class="w-4 h-4" /></button>
          <div class="px-5 -mt-10 pb-5 space-y-4">
            <div class="text-center">
              <span class="inline-block rounded-full ring-4 ring-white dark:ring-slate-900">
                <EmployeeAvatar :url="selected.avatarUrl" :name="selected.name" size="w-20 h-20 text-xl" rounded="rounded-full" />
              </span>
              <h2 class="mt-2 text-base font-extrabold text-slate-900 dark:text-white">{{ selected.name }}<span v-if="selected.isMe" class="font-normal text-slate-400"> (you)</span></h2>
              <p class="text-xs text-slate-500">{{ selected.designation }}</p>
              <div v-if="selected.workStatus" class="mt-2 mx-auto max-w-full w-fit px-3 py-1.5 rounded-xl text-[11px] bg-violet-50 text-violet-700 dark:bg-violet-950/50 dark:text-violet-300">
              <p class="font-bold">{{ selected.workStatus.label }}</p>
              <p v-if="selected.workStatus.note" class="leading-snug">{{ selected.workStatus.note }}</p>
            </div>
            </div>

            <dl class="space-y-2 text-xs">
              <div class="flex items-center gap-2"><Users class="w-4 h-4 text-slate-400 shrink-0" /><dd :style="{ color: departmentColor(selected.department) }" class="font-semibold">{{ selected.department }}</dd></div>
              <div v-if="selected.location" class="flex items-center gap-2"><MapPin class="w-4 h-4 text-slate-400 shrink-0" /><dd>{{ selected.location }}</dd></div>
              <div v-if="selected.email" class="flex items-center gap-2 min-w-0"><Mail class="w-4 h-4 text-slate-400 shrink-0" /><dd class="truncate"><a :href="`mailto:${selected.email}`" class="text-[#1989d9] hover:underline">{{ selected.email }}</a></dd></div>
              <div v-if="selected.employeeCode" class="flex items-center gap-2"><Hash class="w-4 h-4 text-slate-400 shrink-0" /><dd>{{ selected.employeeCode }}</dd></div>
              <div v-if="selected.joinedOn" class="flex items-center gap-2"><CalendarDays class="w-4 h-4 text-slate-400 shrink-0" /><dd>Joined {{ formatDate(selected.joinedOn) }} · {{ tenure(selected.joinedOn) }}</dd></div>
            </dl>

            <div v-if="selectedManager" class="space-y-1.5">
              <p class="text-[10px] font-bold uppercase tracking-wider text-slate-400">Reports to</p>
              <button type="button" class="w-full flex items-center gap-3 p-2 rounded-2xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-left" @click="select(selectedManager.id)">
                <ArrowUp class="w-3.5 h-3.5 text-slate-400" />
                <EmployeeAvatar :url="selectedManager.avatarUrl" :name="selectedManager.name" size="w-8 h-8 text-xs" rounded="rounded-full" />
                <span class="min-w-0"><span class="block text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">{{ selectedManager.name }}</span><span class="block text-[11px] text-slate-500 truncate">{{ selectedManager.designation }}</span></span>
              </button>
            </div>

            <div v-if="reportsOf(selected.id).length" class="space-y-1.5">
              <p class="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Direct reports ({{ reportsOf(selected.id).length }})<span v-if="teamSize(selected.id) > reportsOf(selected.id).length" class="normal-case font-semibold"> · {{ teamSize(selected.id) }} in the whole team</span>
              </p>
              <ul class="rounded-2xl border border-slate-200 dark:border-slate-700 divide-y divide-slate-100 dark:divide-slate-800">
                <li v-for="r in reportsOf(selected.id)" :key="r.id">
                  <button type="button" class="w-full flex items-center gap-3 px-2.5 py-2 hover:bg-slate-50 dark:hover:bg-slate-800 text-left" @click="select(r.id)">
                    <EmployeeAvatar :url="r.avatarUrl" :name="r.name" size="w-8 h-8 text-xs" rounded="rounded-full" />
                    <span class="min-w-0 flex-1"><span class="block text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">{{ r.name }}</span><span class="block text-[11px] text-slate-500 truncate">{{ r.designation }}</span></span>
                    <span v-if="reportsOf(r.id).length" class="text-[10px] font-bold text-slate-400">{{ reportsOf(r.id).length }}</span>
                  </button>
                </li>
              </ul>
            </div>

            <div class="grid grid-cols-2 gap-2 pt-1">
              <button type="button" class="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold" data-org-focus @click="focusOn(selected.id)">
                <Crosshair class="w-3.5 h-3.5" /> Focus on chart
              </button>
              <button
                v-if="canOpenProfile(selected)" type="button" class="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#1989d9] hover:bg-[#0e6db3] text-white text-xs font-semibold"
                @click="router.push(`/employees/${selected.id}`)"
              >
                <User class="w-3.5 h-3.5" /> View profile
              </button>
            </div>
          </div>
        </aside>
      </Transition>
      </div>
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
  padding-top: 1.75rem;
}
.org-children::before {
  content: '';
  position: absolute;
  top: 0;
  left: 50%;
  height: 1.75rem;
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
/* Dotted canvas behind the chart. */
.org-canvas {
  background-color: rgb(248 250 252);
  background-image: radial-gradient(rgb(203 213 225 / 0.7) 1px, transparent 1px);
  background-size: 18px 18px;
}
.dark .org-canvas {
  background-color: rgb(2 6 23 / 0.4);
  background-image: radial-gradient(rgb(51 65 85 / 0.7) 1px, transparent 1px);
}
</style>
