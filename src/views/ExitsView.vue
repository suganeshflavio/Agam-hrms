<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ArrowLeft } from '@lucide/vue'
import { hrmsApi } from '@/redux/api/hrmsApi'
import { useApiQuery } from '@/redux/vueAdapter'
import type { ApiError } from '@/services/apiClient'
import type { ExitSummary } from '@/types/hrms'
import ExitDetailPanel from '@/components/exits/ExitDetailPanel.vue'
import ResignationPanel from '@/components/requests/ResignationPanel.vue'
import { formatDay } from '@/components/attendance/time'
import RefreshButton from '@/components/common/RefreshButton.vue'
import ListPagination from '@/components/common/ListPagination.vue'
import { usePaged } from '@/composables/usePaged'

// Exit management (SRS 6.10): clearance checklist, exit interview, full & final
// settlement and relieving / experience letters for approved resignations.
const route = useRoute()
const router = useRouter()

const { data: exits, isLoading, error } = useApiQuery<ExitSummary[]>(hrmsApi.endpoints.getExits)
const selectedId = ref<string>((route.query.id as string) || '')
watch(() => route.query.id, (id) => (selectedId.value = (id as string) || ''))
const select = (id: string) => router.replace({ query: { ...route.query, id: id || undefined } })

const filter = ref<'Serving notice' | 'Exited' | 'All'>('Serving notice')
const list = computed(() => (exits.value || []).filter((e) => filter.value === 'All' || e.status === filter.value))

const STATUS_CLS: Record<string, string> = {
  Pending: 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300',
  Done: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
  'Not applicable': 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400',
  Draft: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
  Approved: 'bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300',
  Paid: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
}
const chip = (on: boolean) => (on ? 'bg-[#1989d9] border-[#1989d9] text-white' : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300')
const dueText = (e: ExitSummary) => (e.status === 'Exited' ? 'Exited' : e.daysLeft > 0 ? `${e.daysLeft} day(s) left` : e.daysLeft === 0 ? 'Last day today' : 'Notice served')

// Pagination (MOM #24)
const { page, pageItems, total, pageSize, needed } = usePaged(list, 12)
</script>

<template>
  <div class="space-y-5 max-w-7xl mx-auto">
    <div class="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
      <div>
        <h1 class="text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">Exit Management</h1>
        <p class="text-sm text-slate-500 dark:text-slate-400 mt-1">Clearance, exit interview, full &amp; final settlement and letters for leaving employees</p>
      </div>
      <RefreshButton class="self-start sm:self-auto" :tags="['Exits', 'Resignations']" label="Refresh" />
    </div>

    <!-- List -->
    <template v-if="!selectedId">
      <!-- Resignations waiting for a decision (approved ones move to the exit list below) -->
      <ResignationPanel review-only />

      <div class="flex flex-wrap gap-2 text-xs">
        <button v-for="f in (['Serving notice', 'Exited', 'All'] as const)" :key="f" type="button" class="px-3.5 py-2 rounded-2xl border font-bold cursor-pointer" :class="chip(filter === f)" @click="filter = f">
          {{ f }} {{ f === 'All' ? exits?.length || 0 : (exits || []).filter((e) => e.status === f).length }}
        </button>
      </div>
      <div v-if="error" class="p-10 rounded-3xl border border-rose-200 text-center text-sm text-rose-600">{{ (error as ApiError)?.data || 'Could not load exits' }}</div>
      <div v-else-if="isLoading && !exits" class="h-40 rounded-3xl bg-slate-100 dark:bg-slate-800 animate-pulse"></div>
      <p v-else-if="!list.length" class="p-10 rounded-3xl border border-dashed border-slate-300 dark:border-slate-700 text-center text-sm text-slate-500">
        No one here. Approved resignations appear in this list.
      </p>
      <div v-else class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        <button
          v-for="e in pageItems" :key="e.id" type="button" :data-exit="e.id"
          class="text-left p-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 hover:border-[#1989d9]/50 hover:shadow-md transition-all cursor-pointer space-y-3"
          @click="select(e.id)"
        >
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0">
              <p class="text-sm font-bold text-slate-900 dark:text-white truncate">{{ e.employeeName }}</p>
              <p class="text-xs text-slate-500 truncate">{{ e.employeeCode }} · {{ e.accessRole || e.designation }}</p>
            </div>
            <span class="px-2 py-1 rounded-lg text-[11px] font-bold shrink-0" :class="e.status === 'Exited' ? STATUS_CLS['Not applicable'] : STATUS_CLS.Pending">{{ dueText(e) }}</span>
          </div>
          <p class="text-xs text-slate-500">Last working day <b class="text-slate-700 dark:text-slate-200">{{ formatDay(e.lastWorkingDay) }}</b></p>
          <div>
            <div class="flex justify-between text-[11px] text-slate-500 mb-1"><span>Clearance</span><span>{{ e.checklistDone }} / {{ e.checklistTotal }}</span></div>
            <div class="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div class="h-full bg-emerald-500" :style="{ width: `${e.checklistTotal ? (e.checklistDone / e.checklistTotal) * 100 : 0}%` }"></div>
            </div>
          </div>
          <div class="flex flex-wrap gap-1.5 text-[11px] font-semibold">
            <span class="px-2 py-0.5 rounded-md" :class="e.interviewDone ? STATUS_CLS.Done : STATUS_CLS.Pending">Interview {{ e.interviewDone ? 'done' : 'pending' }}</span>
            <span class="px-2 py-0.5 rounded-md" :class="STATUS_CLS[e.settlementStatus || 'Pending']">F&amp;F {{ e.settlementStatus || 'not started' }}</span>
          </div>
        </button>
      </div>
      <ListPagination v-if="needed" v-model:page="page" :total="total" :page-size="pageSize" class="mt-4 rounded-2xl border border-slate-200/80 dark:border-slate-800" />
    </template>

    <!-- Detail -->
    <template v-else>
      <button type="button" class="flex items-center gap-1.5 text-xs font-bold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer" @click="select('')">
        <ArrowLeft class="w-4 h-4" /> All exits
      </button>
      <ExitDetailPanel :id="selectedId" />
    </template>
  </div>
</template>
