<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { Bold, Italic, Link2, List, ListOrdered, Underline, Unlink } from '@lucide/vue'
import { sanitizeRichText } from './richText'

// A small formatted-text box: bold, italic, underline, lists and links.
// The model holds HTML (sanitised again by the API on save).
const props = defineProps<{ placeholder?: string; ariaLabel?: string }>()
const model = defineModel<string>({ default: '' })
const editor = ref<HTMLDivElement | null>(null)
const linkOpen = ref(false)
const linkUrl = ref('')
const linkError = ref('')
let savedRange: Range | null = null

onMounted(() => {
  if (editor.value) editor.value.innerHTML = sanitizeRichText(model.value)
})
watch(model, (value) => {
  if (editor.value && value !== editor.value.innerHTML && document.activeElement !== editor.value) {
    editor.value.innerHTML = sanitizeRichText(value)
  }
})

const sync = () => {
  if (editor.value) model.value = editor.value.innerHTML
}
const run = (command: string, value?: string) => {
  editor.value?.focus()
  document.execCommand(command, false, value)
  sync()
}
const openLink = () => {
  const selection = window.getSelection()
  savedRange = selection && selection.rangeCount && editor.value?.contains(selection.anchorNode) ? selection.getRangeAt(0).cloneRange() : null
  linkUrl.value = 'https://'
  linkError.value = ''
  linkOpen.value = true
}
const applyLink = () => {
  let url = linkUrl.value.trim()
  if (/^www\./i.test(url)) url = `https://${url}`
  if (!/^(https?:\/\/[^\s]+\.[^\s]+|mailto:[^\s]+@[^\s]+)$/i.test(url)) {
    linkError.value = 'Enter a full link, e.g. https://example.com'
    return
  }
  editor.value?.focus()
  const selection = window.getSelection()
  if (savedRange && selection) {
    selection.removeAllRanges()
    selection.addRange(savedRange)
  }
  if (!savedRange || savedRange.collapsed) {
    // Nothing selected: insert the link text itself.
    document.execCommand('insertHTML', false, `<a href="${url.replace(/"/g, '&quot;')}">${url.replace(/</g, '&lt;')}</a>&nbsp;`)
  } else {
    document.execCommand('createLink', false, url)
  }
  sync()
  linkOpen.value = false
}
const onPaste = (event: ClipboardEvent) => {
  // Paste as plain text so outside styling doesn't come along.
  event.preventDefault()
  document.execCommand('insertText', false, event.clipboardData?.getData('text/plain') || '')
  sync()
}
const tools = [
  { label: 'Bold', icon: Bold, command: 'bold' },
  { label: 'Italic', icon: Italic, command: 'italic' },
  { label: 'Underline', icon: Underline, command: 'underline' },
  { label: 'Bulleted list', icon: List, command: 'insertUnorderedList' },
  { label: 'Numbered list', icon: ListOrdered, command: 'insertOrderedList' },
]
</script>

<template>
  <div class="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus-within:ring-2 focus-within:ring-[#1989d9]/30" data-rich-text>
    <div class="flex flex-wrap items-center gap-0.5 border-b border-slate-100 dark:border-slate-800 px-1.5 py-1">
      <button
        v-for="t in tools" :key="t.command" type="button" :title="t.label" :aria-label="t.label" :data-tool="t.command"
        class="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-slate-800 dark:hover:text-slate-100"
        @mousedown.prevent @click="run(t.command)"
      >
        <component :is="t.icon" class="w-4 h-4" />
      </button>
      <span class="mx-1 h-4 w-px bg-slate-200 dark:bg-slate-700"></span>
      <button
        type="button" title="Add link" aria-label="Add link" data-tool="link"
        class="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-slate-800 dark:hover:text-slate-100"
        @mousedown.prevent @click="openLink"
      >
        <Link2 class="w-4 h-4" />
      </button>
      <button
        type="button" title="Remove link" aria-label="Remove link"
        class="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-slate-800 dark:hover:text-slate-100"
        @mousedown.prevent @click="run('unlink')"
      >
        <Unlink class="w-4 h-4" />
      </button>
    </div>
    <div v-if="linkOpen" class="flex flex-wrap items-center gap-2 border-b border-slate-100 dark:border-slate-800 px-2 py-2" data-link-form>
      <input
        v-model="linkUrl" type="url" placeholder="https://example.com" aria-label="Link address"
        class="flex-1 min-w-[180px] px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm focus:outline-none"
        @keydown.enter.prevent="applyLink" @keydown.esc.prevent="linkOpen = false"
      />
      <button type="button" class="px-3 py-1.5 rounded-lg bg-[#1989d9] text-white text-xs font-semibold" @click="applyLink">Add link</button>
      <button type="button" class="px-2 py-1.5 rounded-lg text-xs font-semibold text-slate-500" @click="linkOpen = false">Cancel</button>
      <p v-if="linkError" class="w-full text-xs text-rose-600">{{ linkError }}</p>
    </div>
    <div
      ref="editor" contenteditable="true" role="textbox" aria-multiline="true" :aria-label="props.ariaLabel || 'Message'"
      :data-placeholder="props.placeholder || ''"
      class="rich-text min-h-[120px] max-h-72 overflow-y-auto px-3 py-2 text-sm text-slate-800 dark:text-slate-100 focus:outline-none"
      @input="sync" @blur="sync" @paste="onPaste"
    ></div>
  </div>
</template>

<style scoped>
.rich-text:empty::before {
  content: attr(data-placeholder);
  color: rgb(148 163 184);
  pointer-events: none;
}
</style>
