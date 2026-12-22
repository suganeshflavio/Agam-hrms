<script setup lang="ts">
import { onMounted } from 'vue'
import { RouterView, useRoute } from 'vue-router'
import AppLayout from '@/components/layout/AppLayout.vue'
import { useTheme } from '@/composables/useTheme'
import { startSessionSync } from '@/services/sessionSync'
import { startBootstrap } from '@/services/bootstrap'

const route = useRoute()
const { initTheme } = useTheme()
// Start the one-request bootstrap before the pages mount and ask for the same data.
startBootstrap()

onMounted(() => {
  initTheme()
  startSessionSync()
})
</script>

<template>
  <!-- Sign-in and password screens render without the app shell -->
  <RouterView v-if="route.path === '/login' || route.meta.public || route.meta.bare" />
  <AppLayout v-else>
    <RouterView />
  </AppLayout>
</template>
