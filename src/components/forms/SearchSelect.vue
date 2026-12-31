<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { Check, ChevronDown, Search, X } from '@lucide/vue'

// A dropdown with a search box. Single value (string) by default; with
// `multiple` the model is a string[] and picked values show as chips.
interface Option { value: string; label: string; hint?: string }
const props = withDefaults(defineProps<{
  options: Option[]
  id?: string
  placeholder?: string
  multiple?: boolean
  invalid?: boolean
  clearable?: boolean
}>(), { placeholder: 'Select…', clearable: true })
const model = defineModel<string | string[]>({ required: true })

const open = ref(false)
const query = ref('')
const root = ref<HTMLElement | null>(null)
const searchEl = ref<HTMLInputElement | null>(null)
const active = ref(0)

const selected = computed<string[]>(() =>
  props.multiple ? (Array.isArray(model.value) ? model.value : []) : (model.value ? [String(model.value)] : []),
)
const labelOf = (value: string) => props.options.find((o) => o.value === value)?.label ?? value
const filtered = computed(() => {
  const q = query.value.trim().toLowerCase()
  return q ? props.options.filter((o) => `${o.label} ${o.hint || ''}`.toLowerCase().includes(q)) : props.options
})

const toggleOpen = async () => {
  open.value = !open.value
  if (open.value) {
    query.value = ''
    active.value = 0
    await nextTick()
    searchEl.value?.focus()
  }
}
const pick = (value: string) => {
  if (props.multiple) {
    const list = selected.value
    model.value = list.includes(value) ? list.filter((v) => v !== value) : [...list, value]
  } else {
    model.value = value
    open.value = false
  }
}
const remove = (value: string) => {
  model.value = props.multiple ? selected.value.filter((v) => v !== value) : ''
}
const onKey = (event: KeyboardEvent) => {
  if (event.key === 'ArrowDown') active.value = Math.min(active.value + 1, filtered.value.length - 1)
  else if (event.key === 'ArrowUp') active.value = Math.max(active.value - 1, 0)
  else if (event.key === 'Enter') {
    const option = filtered.value[active.value]
    if (option) pick(option.value)
  } else if (event.key === 'Escape') open.value = false
  else return
  event.preventDefault()
}
const onOutside = (event: MouseEvent) => {
  if (open.value && root.value && !root.value.contains(event.target as Node)) open.value = false
}
onMounted(() => document.addEventListener('mousedown', onOutside))
onBeforeUnmount(() => document.removeEventListener('mousedown', onOutside))
</script>

<template>
  <div ref="root" class="relative" data-search-select>
    <button
      :id="id" type="button"
      class="flex w-full min-h-[42px] items-center gap-2 rounded-lg border px-3 py-2 text-left text-sm transition-colors focus:outline-hidden focus:ring-2"
      :class="invalid
        ? 'border-rose-300 dark:border-rose-600/60 bg-rose-50/30 dark:bg-rose-950/20 focus:ring-rose-500/20'
        : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:border-[#1989d9] focus:ring-[#1989d9]/20'"
      :aria-expanded="open" aria-haspopup="listbox" @click="toggleOpen"
    >
      <span class="flex flex-1 flex-wrap gap-1 min-w-0">
        <template v-if="selected.length && multiple">
          <span
            v-for="value in selected" :key="value" data-chip
            class="inline-flex items-center gap-1 rounded-md bg-[#1989d9]/10 px-2 py-0.5 text-xs font-medium text-[#0e6db3] dark:text-sky-300"
          >
            {{ labelOf(value) }}
            <X class="w-3 h-3 cursor-pointer" @click.stop="remove(value)" />
          </span>
        </template>
        <span v-else-if="selected.length" class="truncate">{{ labelOf(selected[0]!) }}</span>
        <span v-else class="text-slate-400">{{ placeholder }}</span>
      </span>
      <X
        v-if="clearable && selected.length && !multiple" class="w-4 h-4 shrink-0 text-slate-400 hover:text-slate-600"
        aria-label="Clear" @click.stop="remove(selected[0]!)"
      />
      <ChevronDown class="w-4 h-4 shrink-0 text-slate-400" />
    </button>

    <div
      v-if="open"
      class="absolute z-30 mt-1 w-full min-w-[220px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl"
    >
      <div class="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 px-3 py-2">
        <Search class="w-4 h-4 text-slate-400" />
        <input
          ref="searchEl" v-model="query" type="text" placeholder="Search…" data-search-input
          class="w-full bg-transparent text-sm focus:outline-hidden" @keydown="onKey" @input="active = 0"
        />
      </div>
      <ul role="listbox" class="max-h-60 overflow-y-auto py-1" :aria-multiselectable="multiple">
        <li
          v-for="(option, i) in filtered" :key="option.value" role="option" :aria-selected="selected.includes(option.value)"
          class="flex cursor-pointer items-center gap-2 px-3 py-2 text-sm"
          :class="i === active ? 'bg-slate-100 dark:bg-slate-800' : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'"
          @mouseenter="active = i" @click="pick(option.value)"
        >
          <Check class="w-4 h-4 shrink-0" :class="selected.includes(option.value) ? 'text-[#1989d9]' : 'invisible'" />
          <span class="truncate">{{ option.label }}</span>
          <span v-if="option.hint" class="ml-auto truncate text-xs text-slate-400">{{ option.hint }}</span>
        </li>
        <li v-if="!filtered.length" class="px-3 py-3 text-sm text-slate-400">No matches</li>
      </ul>
    </div>
  </div>
</template>
