<script setup lang="ts">
import ResignationPanel from '@/components/requests/ResignationPanel.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'

// Employees › Resignation: submit or track your resignation (and, for
// managers / HR, the resignations waiting for them).
</script>

<template>
  <div class="space-y-5 max-w-7xl mx-auto" data-page="resignation">
    <div class="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
      <div>
        <h1 class="text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">Resignation</h1>
        <p class="text-sm text-slate-500 dark:text-slate-400 mt-1">Submit or track your resignation and notice period</p>
      </div>
      <RefreshButton class="self-start sm:self-auto" :tags="['Resignations']" label="Refresh" />
    </div>
    <ResignationPanel />
  </div>
</template>
