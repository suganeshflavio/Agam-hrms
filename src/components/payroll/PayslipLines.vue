<script setup lang="ts">
import { computed } from 'vue'
import type { Payslip } from '@/types/hrms'
import { useMoney } from '@/composables/useMoney'

// Earnings and deductions of a payslip, line by line as payroll calculated them
// (bonuses, leave encashment and other adjustments keep their own names).
const props = defineProps<{ payslip: Payslip }>()
const { formatMoney } = useMoney()

const b = computed(() => props.payslip.breakdown)
// Older payslip data without line items: fall back to the summary fields.
const earnings = computed(() =>
  props.payslip.earnings?.length
    ? props.payslip.earnings
    : [
        { name: 'Basic Salary', amount: b.value.basic },
        { name: 'House Rent Allowance', amount: b.value.hra },
        { name: 'Special Allowance', amount: b.value.specialAllowance },
        { name: 'Conveyance', amount: b.value.conveyance },
        ...(b.value.otherEarnings ? [{ name: 'Other earnings', amount: b.value.otherEarnings }] : []),
      ].filter((l) => l.amount),
)
const deductions = computed(() =>
  props.payslip.deductions?.length
    ? props.payslip.deductions
    : [
        { name: 'Provident Fund (PF)', amount: b.value.providentFund },
        { name: 'Professional Tax', amount: b.value.professionalTax },
        { name: 'Income Tax (TDS)', amount: b.value.incomeTaxTds },
        { name: 'Other deductions', amount: b.value.medicalInsurance },
      ].filter((l) => l.amount),
)
</script>

<template>
  <div class="grid grid-cols-1 sm:grid-cols-2 gap-6 text-xs" data-payslip-lines>
    <div class="space-y-1">
      <h3 class="font-bold text-slate-900 dark:text-white uppercase tracking-wider text-[11px] pb-2 border-b border-slate-200 dark:border-slate-800">Earnings</h3>
      <div v-for="(l, i) in earnings" :key="`e${i}`" class="flex justify-between gap-3 py-1">
        <span class="text-slate-500">{{ l.name }}</span>
        <span class="font-mono text-slate-800 dark:text-slate-200">{{ formatMoney(l.amount) }}</span>
      </div>
      <div class="flex justify-between py-2 border-t border-slate-100 dark:border-slate-800 font-bold text-slate-900 dark:text-white">
        <span>Total Earnings</span>
        <span class="font-mono text-emerald-600 dark:text-emerald-400">{{ formatMoney(b.grossEarnings) }}</span>
      </div>
    </div>
    <div class="space-y-1">
      <h3 class="font-bold text-slate-900 dark:text-white uppercase tracking-wider text-[11px] pb-2 border-b border-slate-200 dark:border-slate-800">Deductions</h3>
      <div v-for="(l, i) in deductions" :key="`d${i}`" class="flex justify-between gap-3 py-1">
        <span class="text-slate-500">{{ l.name }}</span>
        <span class="font-mono text-slate-800 dark:text-slate-200">{{ formatMoney(l.amount) }}</span>
      </div>
      <p v-if="!deductions.length" class="py-1 text-slate-400">No deductions</p>
      <div class="flex justify-between py-2 border-t border-slate-100 dark:border-slate-800 font-bold text-slate-900 dark:text-white">
        <span>Total Deductions</span>
        <span class="font-mono text-rose-500">-{{ formatMoney(b.totalDeductions) }}</span>
      </div>
    </div>
  </div>
</template>
