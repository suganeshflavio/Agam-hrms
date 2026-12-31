<script setup lang="ts">
import { useRoute } from 'vue-router'
import RemoteWorkRequests from '@/components/requests/RemoteWorkRequests.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'

// Employees › Work From Home: apply and track your own WFH / on-duty days.
// Approving the team's requests stays in Attendance › Approvals.
const route = useRoute()
</script>

<template>
  <div class="space-y-5 max-w-7xl mx-auto" data-page="work-from-home">
    <div class="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
      <div>
        <h1 class="text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">Work From Home</h1>
        <p class="text-sm text-slate-500 dark:text-slate-400 mt-1">Apply for work from home or on-duty days; approved days show in your attendance</p>
      </div>
      <RefreshButton class="self-start sm:self-auto" :tags="['RemoteWork']" label="Refresh" />
    </div>
    <RemoteWorkRequests only-mine :apply-date="typeof route.query.date === 'string' ? route.query.date : undefined" />
  </div>
</template>
