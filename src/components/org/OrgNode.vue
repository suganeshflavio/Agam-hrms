<script setup lang="ts">
import { computed } from 'vue'
import { ChevronDown, ChevronUp } from '@lucide/vue'
import EmployeeAvatar from '@/components/common/EmployeeAvatar.vue'
import type { OrgChartPerson } from '@/types/hrms'

// One box in the org chart, with its direct reports underneath.
defineOptions({ name: 'OrgNode' })
const props = defineProps<{
  person: OrgChartPerson
  reportsOf: (id: string) => OrgChartPerson[]
  teamSize: (id: string) => number
  expanded: Set<string>
  highlight?: string
}>()
const emit = defineEmits<{ toggle: [id: string]; open: [id: string] }>()
const reports = computed(() => props.reportsOf(props.person.id))
const isOpen = computed(() => props.expanded.has(props.person.id))
</script>

<template>
  <li class="org-node">
    <div
      class="org-card relative inline-flex flex-col items-center w-48 rounded-2xl border bg-white dark:bg-slate-900 px-3 pt-3 pb-2 shadow-xs transition-colors"
      :class="[
        highlight === person.id ? 'border-[#1989d9] ring-2 ring-[#1989d9]/30' : 'border-slate-200 dark:border-slate-700',
        person.isMe ? 'bg-sky-50/60 dark:bg-sky-950/20' : '',
      ]"
      :data-org-person="person.id"
    >
      <button type="button" class="flex flex-col items-center gap-1 w-full" @click="emit('open', person.id)">
        <EmployeeAvatar :url="person.avatarUrl" :name="person.name" size="w-10 h-10 text-sm" rounded="rounded-full" />
        <span class="text-xs font-bold text-slate-900 dark:text-white text-center leading-tight line-clamp-2">
          {{ person.name }}<span v-if="person.isMe" class="font-normal text-slate-400"> (you)</span>
        </span>
        <span class="text-[10px] text-slate-500 text-center leading-tight line-clamp-2">{{ person.designation }}</span>
        <span class="text-[10px] font-semibold text-indigo-600 dark:text-indigo-400 truncate max-w-full">{{ person.department }}</span>
        <span v-if="person.workStatus" class="px-1.5 rounded text-[9px] font-bold bg-violet-50 text-violet-700 dark:bg-violet-950/50 dark:text-violet-300">
          {{ person.workStatus.label }}
        </span>
      </button>
      <button
        v-if="reports.length" type="button" data-org-toggle
        class="mt-1.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-slate-200 dark:border-slate-700 text-[10px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
        :title="`${reports.length} direct, ${teamSize(person.id)} in total`"
        @click="emit('toggle', person.id)"
      >
        {{ reports.length }} report{{ reports.length === 1 ? '' : 's' }}
        <ChevronUp v-if="isOpen" class="w-3 h-3" /><ChevronDown v-else class="w-3 h-3" />
      </button>
    </div>
    <ul v-if="reports.length && isOpen" class="org-children">
      <OrgNode
        v-for="r in reports" :key="r.id" :person="r" :reports-of="reportsOf" :team-size="teamSize" :expanded="expanded"
        :highlight="highlight" @toggle="(id) => emit('toggle', id)" @open="(id) => emit('open', id)"
      />
    </ul>
  </li>
</template>
