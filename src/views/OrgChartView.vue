<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { Minimize2, Maximize2, Network } from '@lucide/vue'
import { hrmsApi } from '@/redux/api/hrmsApi'
import { useApiQuery } from '@/redux/vueAdapter'
import type { ApiError } from '@/services/apiClient'
import type { OrgChartPerson } from '@/types/hrms'
import SearchSelect from '@/components/forms/SearchSelect.vue'
import OrgNode from '@/components/org/OrgNode.vue'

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
  await nextTick()
  document.querySelector(`[data-org-person="${id}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' })
})
const me = computed(() => people.value.find((p) => p.isMe))
const unassigned = computed(() => roots.value.filter((r) => !reportsOf(r.id).length))
const tops = computed(() => roots.value.filter((r) => reportsOf(r.id).length))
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
      <!-- Each top-level manager's team is its own row, so none is hidden off to the side. -->
      <div class="rounded-3xl bg-slate-50 dark:bg-slate-950/40 border border-slate-200/80 dark:border-slate-800 overflow-auto p-6 divide-y divide-slate-200/80 dark:divide-slate-800">
        <div v-for="r in tops" :key="r.id" class="py-6 first:pt-0 last:pb-0" data-org-tree>
          <ul class="org-tree flex w-max mx-auto">
            <OrgNode
              :person="r" :reports-of="reportsOf" :team-size="teamSize" :expanded="expanded"
              :highlight="found" @toggle="toggle" @open="(id) => router.push(`/employees/${id}`)"
            />
          </ul>
        </div>
        <p v-if="!tops.length" class="text-center text-sm text-slate-400">Nobody has a “Reporting to” set yet.</p>
      </div>
      <section v-if="unassigned.length" class="space-y-2">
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
