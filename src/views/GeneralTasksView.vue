<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { AlertTriangle, ArrowLeft, ListTodo } from '@lucide/vue'
import { hrmsApi } from '@/redux/api/hrmsApi'
import { useApiQuery } from '@/redux/vueAdapter'
import { usePermissions } from '@/composables/usePermissions'
import type { ApiError } from '@/services/apiClient'
import type { Todo } from '@/types/hrms'
import TaskBoard from '@/components/work/TaskBoard.vue'
import TaskDetailModal from '@/components/work/TaskDetailModal.vue'
import TodoFormModal from '@/components/work/TodoFormModal.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'

// Non-project tasks (personal todos and ones assigned by a manager / HR) of the
// people you oversee: HR / admin see everyone's, managers their team's.
const router = useRouter()
const { user } = usePermissions()
const { data: todos, isLoading, error } = useApiQuery<Todo[]>(hrmsApi.endpoints.getTodos, () => ({ view: 'general' as const }))

const person = ref('')
const people = computed(() => {
  const seen = new Map<string, { id: string; name: string; count: number }>()
  for (const t of todos.value || []) {
    const p = seen.get(t.assigneeId) || { id: t.assigneeId, name: t.assigneeName || 'Unknown', count: 0 }
    p.count += 1
    seen.set(t.assigneeId, p)
  }
  return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name))
})
const tasks = computed(() => (todos.value || []).filter((t) => !person.value || t.assigneeId === person.value))
const overdue = computed(() => tasks.value.filter((t) => t.overdue).length)
const openCount = computed(() => tasks.value.filter((t) => t.status !== 'Done').length)

const message = ref('')
const flash = (text: string) => {
  message.value = text
  setTimeout(() => (message.value = ''), 3500)
}
const viewingTask = ref<Todo | null>(null)
const editingTask = ref<Todo | null>(null)
</script>

<template>
  <div class="space-y-5 max-w-7xl mx-auto">
    <button type="button" class="inline-flex items-center gap-2 text-xs font-semibold text-slate-500 hover:text-[#1989d9] cursor-pointer" @click="router.push('/projects')">
      <ArrowLeft class="w-4 h-4" /> Back to Projects
    </button>
    <div class="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
      <div>
        <h1 class="text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">Non-project tasks</h1>
        <p class="text-sm text-slate-500 dark:text-slate-400 mt-1">
          Personal and assigned tasks that aren't on a project{{ user?.dataScope === 'team' ? ', for your team' : ', for everyone' }}
        </p>
      </div>
      <div class="self-start sm:self-auto"><RefreshButton :tags="['Todos']" label="Refresh" /></div>
    </div>

    <div class="flex flex-wrap items-end gap-3">
      <label class="text-[11px] font-bold uppercase tracking-wide text-slate-400">
        Person
        <select v-model="person" aria-label="Person" class="mt-1 block w-60 normal-case tracking-normal px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 cursor-pointer focus:outline-hidden focus:border-[#1989d9]">
          <option value="">Everyone ({{ todos?.length || 0 }})</option>
          <option v-for="p in people" :key="p.id" :value="p.id">{{ p.name }} ({{ p.count }})</option>
        </select>
      </label>
      <p class="text-xs text-slate-500 pb-2">
        {{ openCount }} open<span v-if="overdue" class="ml-2 inline-flex items-center gap-1 text-rose-600 font-semibold"><AlertTriangle class="w-3.5 h-3.5" /> {{ overdue }} overdue</span>
      </p>
    </div>

    <p v-if="message" class="px-3 py-2 rounded-xl text-xs font-semibold bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300">{{ message }}</p>
    <div v-if="error" class="p-10 rounded-3xl border border-rose-200 text-center text-sm text-rose-600">{{ (error as ApiError)?.data || 'Could not load tasks' }}</div>
    <div v-else-if="isLoading && !todos" class="h-64 rounded-3xl bg-slate-100 dark:bg-slate-800 animate-pulse"></div>
    <div v-else-if="!tasks.length" class="p-12 rounded-3xl border border-dashed border-slate-300 dark:border-slate-700 flex flex-col items-center gap-2 text-center text-sm text-slate-400">
      <ListTodo class="w-9 h-9" /> No non-project tasks.
    </div>
    <TaskBoard
      v-else :tasks="tasks" :show-assignee="true" :can-add="false" :my-id="user?.employeeId || ''"
      @open="(t) => (viewingTask = t)" @changed="flash"
    />

    <TaskDetailModal v-if="viewingTask" :todo="viewingTask" @close="viewingTask = null" @edit="(t) => (editingTask = t)" @changed="flash" />
    <TodoFormModal v-if="editingTask" :todo="editingTask" @close="editingTask = null" @saved="flash('Task updated')" />
  </div>
</template>
