<script setup lang="ts">
import AnnouncementsPanel from '@/components/updates/AnnouncementsPanel.vue'
import PoliciesPanel from '@/components/updates/PoliciesPanel.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'

// Company updates: announcements and policies in one place (also under Self-Service).
</script>

<template>
  <div class="space-y-5 max-w-5xl mx-auto">
    <div class="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
      <div>
        <h1 class="text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">Company Updates</h1>
        <p class="text-sm text-slate-500 dark:text-slate-400 mt-1">Announcements and company policies</p>
      </div>
      <RefreshButton class="self-start sm:self-auto" :tags="['Announcements', 'Policies']" label="Refresh" />
    </div>
    <AnnouncementsPanel />
    <PoliciesPanel />
  </div>
</template>
