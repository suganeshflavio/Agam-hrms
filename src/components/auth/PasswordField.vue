<script setup lang="ts">
import { ref } from 'vue'
import { Eye, EyeOff } from '@lucide/vue'

// A password input with an eye button to show / hide what was typed.
defineProps<{ id: string; autocomplete?: string; inputClass?: string }>()
const model = defineModel<string>({ required: true })
const revealed = ref(false)
</script>

<template>
  <div class="relative">
    <input
      :id="id" v-model="model" :type="revealed ? 'text' : 'password'" :autocomplete="autocomplete"
      :class="[inputClass, 'pr-10']"
    />
    <button
      type="button"
      class="absolute inset-y-0 right-0 flex items-center px-3 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
      :aria-label="revealed ? 'Hide password' : 'Show password'" :aria-pressed="revealed"
      @click="revealed = !revealed"
    >
      <EyeOff v-if="revealed" class="w-4 h-4" />
      <Eye v-else class="w-4 h-4" />
    </button>
  </div>
</template>
