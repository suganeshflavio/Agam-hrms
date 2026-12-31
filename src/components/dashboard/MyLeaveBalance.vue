<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import { ArrowRight, Banknote, CalendarDays } from '@lucide/vue'
import { hrmsApi } from '@/redux/api/hrmsApi'
import { useApiQuery, useAppSelector } from '@/redux/vueAdapter'
import { useMoney } from '@/composables/useMoney'
import type { LeaveBalance, Payslip } from '@/types/hrms'

// The numbers people used to open Self-Service for: their leave balance (and,
// when Payroll is on, their latest net pay). Applying is in Leave Management.
const user = useAppSelector((s) => s.auth.user)
const payrollOn = computed(() => user.value?.features?.payroll === true)
const { data: balances, isLoading } = useApiQuery<LeaveBalance[]>(hrmsApi.endpoints.getLeaveBalances)
const { data: payslips } = useApiQuery<Payslip[]>(hrmsApi.endpoints.getPayslips, undefined, { skip: () => !payrollOn.value })
const { formatMoney } = useMoney()
const latestPay = computed(() => (payslips.value || []).find((p) => p.employeeId === user.value?.employeeId))
const shown = computed(() => (balances.value || []).filter((b) => b.allocated > 0 || b.used > 0 || b.pending > 0))
</script>

<template>
  <section class="space-y-3" data-my-leave-balance>
    <div class="flex items-center justify-between">
      <h2 class="text-sm font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
        <CalendarDays class="w-4 h-4 text-[#1989d9]" /> My leave balance
      </h2>
      <RouterLink to="/leaves" class="inline-flex items-center gap-1 text-xs font-semibold text-[#1989d9] hover:underline">
        Apply for leave <ArrowRight class="w-3.5 h-3.5" />
      </RouterLink>
    </div>
    <p v-if="isLoading && !balances" class="text-xs text-slate-400">Loading…</p>
    <div v-else class="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3">
      <RouterLink
        v-for="b in shown" :key="b.policyId" to="/leaves"
        class="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs hover:border-[#1989d9]/50 transition-colors"
      >
        <p class="text-[11px] font-semibold text-slate-500 truncate">{{ b.leaveType }}</p>
        <p class="text-xl font-black text-slate-900 dark:text-white mt-0.5">{{ b.available }} <span class="text-xs font-semibold text-slate-400">days</span></p>
        <p class="text-[10px] text-slate-400">
          {{ b.used }} used of {{ b.allocated }}<span v-if="b.pending > 0" class="text-amber-600"> · {{ b.pending }} pending</span>
        </p>
      </RouterLink>
      <p v-if="!shown.length" class="col-span-full text-xs text-slate-400">No leave allocated yet.</p>
      <div v-if="payrollOn" class="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs">
        <p class="text-[11px] font-semibold text-slate-500 flex items-center gap-1"><Banknote class="w-3.5 h-3.5 text-emerald-500" /> Latest net pay</p>
        <p class="text-xl font-black text-emerald-600 dark:text-emerald-400 mt-0.5">{{ latestPay ? formatMoney(latestPay.breakdown.netPay) : '—' }}</p>
        <p class="text-[10px] text-slate-400">{{ latestPay ? latestPay.monthYear : 'No payslips yet' }}</p>
      </div>
    </div>
  </section>
</template>
