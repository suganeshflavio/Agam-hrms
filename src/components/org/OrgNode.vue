<script setup lang="ts">
import { computed } from 'vue'
import { ChevronDown, ChevronUp } from '@lucide/vue'
import EmployeeAvatar from '@/components/common/EmployeeAvatar.vue'
import type { OrgChartPerson } from '@/types/hrms'
import { departmentColor } from './orgColors'

// One person in the org chart (BambooHR style): photo on the top edge of the
// card, name and title, and a bubble with the number of direct reports that
// opens or closes their team. Clicking the card selects the person.
defineOptions({ name: 'OrgNode' })
const props = defineProps<{
  person: OrgChartPerson
  reportsOf: (id: string) => OrgChartPerson[]
  teamSize: (id: string) => number
  expanded: Set<string>
  highlight?: string
  selected?: string
}>()
const emit = defineEmits<{ toggle: [id: string]; select: [id: string] }>()
const reports = computed(() => props.reportsOf(props.person.id))
const isOpen = computed(() => props.expanded.has(props.person.id))
const color = computed(() => departmentColor(props.person.department))
const STATUS_DOT: Record<string, string> = {
  out_of_office: 'bg-violet-500', dnd: 'bg-rose-500', in_meeting: 'bg-amber-500',
  on_break: 'bg-sky-500', travelling: 'bg-indigo-500', sick: 'bg-orange-500',
}
</script>

<template>
  <li class="org-node">
    <div
      class="org-card relative mt-7 w-52 rounded-2xl border bg-white dark:bg-slate-900 px-3 pt-9 pb-4 text-center shadow-xs transition hover:shadow-md cursor-pointer"
      :class="[
        selected === person.id ? 'border-[#1989d9] ring-2 ring-[#1989d9]/40' : highlight === person.id ? 'border-[#1989d9] ring-2 ring-[#1989d9]/20' : 'border-slate-200 dark:border-slate-700',
        person.isMe ? 'bg-sky-50/70 dark:bg-sky-950/30' : '',
      ]"
      :style="{ borderTop: `3px solid ${color}` }"
      :data-org-person="person.id" role="button" tabindex="0" :aria-label="`${person.name}, ${person.designation}`"
      @click="emit('select', person.id)" @keydown.enter.prevent="emit('select', person.id)"
    >
      <!-- Photo on the top edge -->
      <span class="absolute left-1/2 -translate-x-1/2 -top-7 rounded-full ring-4 ring-white dark:ring-slate-900">
        <EmployeeAvatar :url="person.avatarUrl" :name="person.name" size="w-14 h-14 text-base" rounded="rounded-full" />
        <span
          v-if="person.workStatus" class="absolute bottom-0.5 right-0.5 w-3.5 h-3.5 rounded-full ring-2 ring-white dark:ring-slate-900"
          :class="STATUS_DOT[person.workStatus.code] || 'bg-slate-400'" :title="person.workStatus.label"
        ></span>
      </span>
      <p class="text-[13px] font-bold text-slate-900 dark:text-white leading-tight line-clamp-2">
        {{ person.name }}<span v-if="person.isMe" class="font-normal text-slate-400"> (you)</span>
      </p>
      <p class="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 leading-tight line-clamp-2">{{ person.designation }}</p>
      <p class="mt-1 text-[10px] font-semibold truncate" :style="{ color }">
        {{ person.department }}<span v-if="person.location" class="text-slate-400 font-normal"> · {{ person.location }}</span>
      </p>

      <!-- Direct reports bubble on the bottom edge -->
      <button
        v-if="reports.length" type="button" data-org-toggle
        class="absolute left-1/2 -translate-x-1/2 -bottom-3 z-10 inline-flex items-center gap-0.5 h-6 min-w-6 px-2 rounded-full border bg-white dark:bg-slate-900 text-[11px] font-bold shadow-xs hover:bg-slate-50 dark:hover:bg-slate-800"
        :class="isOpen ? 'border-[#1989d9] text-[#0e6db3] dark:text-sky-300' : 'border-slate-300 dark:border-slate-600 text-slate-600 dark:text-slate-300'"
        :title="`${reports.length} direct report${reports.length === 1 ? '' : 's'}, ${teamSize(person.id)} in the whole team`"
        :aria-expanded="isOpen" :aria-label="`${isOpen ? 'Hide' : 'Show'} ${reports.length} direct reports`"
        @click.stop="emit('toggle', person.id)"
      >
        {{ reports.length }}
        <ChevronUp v-if="isOpen" class="w-3 h-3" /><ChevronDown v-else class="w-3 h-3" />
      </button>
    </div>
    <ul v-if="reports.length && isOpen" class="org-children">
      <OrgNode
        v-for="r in reports" :key="r.id" :person="r" :reports-of="reportsOf" :team-size="teamSize" :expanded="expanded"
        :highlight="highlight" :selected="selected" @toggle="(id) => emit('toggle', id)" @select="(id) => emit('select', id)"
      />
    </ul>
  </li>
</template>
