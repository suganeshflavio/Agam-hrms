<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue'
import { Calendar, FolderKanban, GripVertical, Plus, X } from '@lucide/vue'
import { hrmsApi } from '@/redux/api/hrmsApi'
import { useApiMutation } from '@/redux/vueAdapter'
import type { ApiError } from '@/services/apiClient'
import type { Todo, TodoStatus } from '@/types/hrms'
import { formatDay } from '@/components/attendance/time'

// To do / In progress / Done columns of compact task cards. Columns sit side by
// side (stacked on phones); clicking a card opens it (emit "open"), and dragging
// a movable card to another column updates its status.
const props = withDefaults(defineProps<{ tasks: Todo[]; showProject?: boolean; showAssignee?: boolean; canAdd?: boolean; myId?: string }>(), {
  showProject: false,
  showAssignee: true,
  canAdd: true,
  myId: '',
})
const emit = defineEmits<{ open: [task: Todo]; add: [status: TodoStatus]; changed: [message: string] }>()

const [updateTodo] = useApiMutation(hrmsApi.endpoints.updateTodo)

const COLUMNS: { status: TodoStatus; label: string; dot: string }[] = [
  { status: 'To do', label: 'To do', dot: 'bg-slate-400' },
  { status: 'In progress', label: 'In progress', dot: 'bg-sky-500' },
  { status: 'Done', label: 'Done', dot: 'bg-emerald-500' },
]
const PRIORITY: Record<string, string> = {
  High: 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300',
  Medium: 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300',
  Low: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
}
const initials = (name: string) => name.split(' ').map((n) => n[0]).join('').slice(0, 2).toUpperCase()

const TASK_MIME = 'application/x-agam-task'
const pendingMoves = ref<Record<string, TodoStatus>>({})
const savingIds = ref<Set<string>>(new Set())
const draggingId = ref<string | null>(null)
const visualDraggingId = ref<string | null>(null)
const dragOverColumn = ref<TodoStatus | null>(null)
const moveError = ref('')
const justDragged = ref(false)
let errorTimer: ReturnType<typeof setTimeout> | null = null
let dragClickTimer: ReturnType<typeof setTimeout> | null = null

interface TouchDragState {
  task: Todo
  startX: number
  startY: number
  x: number
  y: number
  active: boolean
}
const touchDrag = ref<TouchDragState | null>(null)

const effectiveTasks = computed<Todo[]>(() =>
  props.tasks.map((t) => {
    const pendingStatus = pendingMoves.value[t.id]
    return pendingStatus ? { ...t, status: pendingStatus } : t
  }),
)
const byStatus = (status: TodoStatus) => effectiveTasks.value.filter((t) => t.status === status)
const draggingTask = computed(() => effectiveTasks.value.find((t) => t.id === draggingId.value) ?? null)
const canMove = (task: Todo) => task.canChangeStatus && !savingIds.value.has(task.id)
const isDropTarget = (status: TodoStatus) =>
  dragOverColumn.value === status && !!draggingTask.value && draggingTask.value.status !== status

const showMoveError = (text: string) => {
  moveError.value = text
  if (errorTimer) clearTimeout(errorTimer)
  errorTimer = setTimeout(() => {
    moveError.value = ''
  }, 4000)
}

const resetDragState = () => {
  draggingId.value = null
  visualDraggingId.value = null
  dragOverColumn.value = null
}

const moveTask = async (task: Todo, targetStatus: TodoStatus) => {
  if (!canMove(task) || task.status === targetStatus) return
  moveError.value = ''

  pendingMoves.value = { ...pendingMoves.value, [task.id]: targetStatus }
  const nextSaving = new Set(savingIds.value)
  nextSaving.add(task.id)
  savingIds.value = nextSaving

  try {
    const { error: err } = await updateTodo({ id: task.id, updates: { status: targetStatus } })
    if (err) {
      showMoveError((err as ApiError).data || 'Could not move the task')
      return
    }
    emit('changed', `Moved to ${targetStatus}`)
  } finally {
    const nextPending = { ...pendingMoves.value }
    delete nextPending[task.id]
    pendingMoves.value = nextPending

    const afterSaving = new Set(savingIds.value)
    afterSaving.delete(task.id)
    savingIds.value = afterSaving
  }
}

const onCardClick = (task: Todo) => {
  if (justDragged.value) return
  emit('open', task)
}

// ---- Desktop HTML5 drag & drop
const onDragStart = (task: Todo, e: DragEvent) => {
  if (!canMove(task)) {
    e.preventDefault()
    return
  }
  draggingId.value = task.id
  // Defer ghost styling one frame so the browser captures the crisp card image first.
  const setVisual = () => {
    if (draggingId.value === task.id) visualDraggingId.value = task.id
  }
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(setVisual)
  else setVisual()

  if (e.dataTransfer) {
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData(TASK_MIME, task.id)
    e.dataTransfer.setData('text/plain', task.id)
  }
}

const onDragEnter = (status: TodoStatus, e: DragEvent) => {
  if (!draggingTask.value || !canMove(draggingTask.value)) return
  e.preventDefault()
  dragOverColumn.value = status
}

const onDragOver = (status: TodoStatus, e: DragEvent) => {
  if (!draggingTask.value || !canMove(draggingTask.value)) return
  e.preventDefault()
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'
  dragOverColumn.value = status
}

const onDragLeave = (status: TodoStatus, e: DragEvent) => {
  const el = e.currentTarget as HTMLElement | null
  const related = e.relatedTarget as Node | null
  if (el && related && el.contains(related)) return
  // Guard against null relatedTarget when moving across child elements inside the column.
  if (el && (e.clientX !== 0 || e.clientY !== 0)) {
    const rect = el.getBoundingClientRect()
    if (e.clientX > rect.left && e.clientX < rect.right && e.clientY > rect.top && e.clientY < rect.bottom) return
  }
  if (dragOverColumn.value === status) dragOverColumn.value = null
}

const onDrop = (status: TodoStatus, e: DragEvent) => {
  e.preventDefault()
  const taskId = draggingId.value || e.dataTransfer?.getData(TASK_MIME) || e.dataTransfer?.getData('text/plain') || ''
  resetDragState()
  const task = effectiveTasks.value.find((t) => t.id === taskId)
  if (task) void moveTask(task, status)
}

const onDragEnd = () => {
  resetDragState()
}

// ---- Touch drag & drop on the card grip handle
const resetTouchDrag = () => {
  touchDrag.value = null
  resetDragState()
}

const onHandleTouchStart = (task: Todo, e: TouchEvent) => {
  if (!canMove(task) || e.touches.length !== 1) return
  const touch = e.touches[0]
  if (!touch) return
  touchDrag.value = { task, startX: touch.clientX, startY: touch.clientY, x: touch.clientX, y: touch.clientY, active: false }
}

const onHandleTouchMove = (e: TouchEvent) => {
  const state = touchDrag.value
  const touch = e.touches[0]
  if (!state || !touch) return
  if (!state.active && Math.hypot(touch.clientX - state.startX, touch.clientY - state.startY) < 6) return

  e.preventDefault()
  state.active = true
  state.x = touch.clientX
  state.y = touch.clientY
  draggingId.value = state.task.id
  visualDraggingId.value = state.task.id

  const colEl = document.elementFromPoint?.(touch.clientX, touch.clientY)?.closest<HTMLElement>('[data-column]')
  const colStatus = colEl?.dataset.column as TodoStatus | undefined
  dragOverColumn.value = colStatus && COLUMNS.some((c) => c.status === colStatus) ? colStatus : null
}

const onHandleTouchEnd = (e: TouchEvent) => {
  const state = touchDrag.value
  if (!state) return
  const { active, task } = state
  const target = dragOverColumn.value
  resetTouchDrag()
  if (!active) return

  e.preventDefault()
  justDragged.value = true
  if (dragClickTimer) clearTimeout(dragClickTimer)
  dragClickTimer = setTimeout(() => {
    justDragged.value = false
  }, 150)

  if (target && target !== task.status) void moveTask(task, target)
}

onUnmounted(() => {
  if (errorTimer) clearTimeout(errorTimer)
  if (dragClickTimer) clearTimeout(dragClickTimer)
})
</script>

<template>
  <div class="space-y-3">
    <div
      v-if="moveError"
      role="alert"
      class="flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs font-semibold bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300"
    >
      <span>{{ moveError }}</span>
      <button type="button" class="p-0.5 rounded-md hover:bg-rose-100 dark:hover:bg-rose-900/50 cursor-pointer" aria-label="Dismiss error" @click="moveError = ''">
        <X class="w-3.5 h-3.5" />
      </button>
    </div>

    <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
      <div
        v-for="col in COLUMNS"
        :key="col.status"
        :data-column="col.status"
        class="min-w-0 rounded-3xl border p-3 flex flex-col gap-2 min-h-28 md:min-h-64 transition-colors"
        :class="
          isDropTarget(col.status)
            ? 'bg-sky-50/90 dark:bg-sky-950/35 border-[#1989d9] ring-2 ring-[#1989d9]/25'
            : 'bg-slate-100/70 dark:bg-slate-800/40 border-slate-200/70 dark:border-slate-800'
        "
        @dragenter="onDragEnter(col.status, $event)"
        @dragover="onDragOver(col.status, $event)"
        @dragleave="onDragLeave(col.status, $event)"
        @drop="onDrop(col.status, $event)"
      >
        <div class="flex items-center justify-between px-1">
          <span class="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200">
            <span class="w-2 h-2 rounded-full" :class="col.dot"></span>{{ col.label }}
            <span class="text-slate-400">{{ byStatus(col.status).length }}</span>
          </span>
          <button
            v-if="canAdd"
            type="button"
            class="p-1 rounded-lg text-slate-400 hover:text-[#1989d9] hover:bg-white dark:hover:bg-slate-800 cursor-pointer"
            :title="`Add to ${col.label}`"
            @click="emit('add', col.status)"
          >
            <Plus class="w-4 h-4" />
          </button>
        </div>

        <div
          v-for="t in byStatus(col.status)"
          :key="t.id"
          role="button"
          tabindex="0"
          :data-task="t.id"
          :draggable="canMove(t)"
          class="group w-full min-w-0 text-left p-3 rounded-2xl bg-white dark:bg-slate-900 border shadow-xs hover:border-[#1989d9]/50 hover:shadow-md transition-all space-y-2 focus:outline-hidden focus:ring-2 focus:ring-[#1989d9]/40"
          :class="[
            t.overdue && t.status !== 'Done' ? 'border-rose-200 dark:border-rose-900/60' : 'border-slate-200/80 dark:border-slate-800',
            canMove(t) ? 'cursor-grab active:cursor-grabbing select-none' : 'cursor-pointer',
            visualDraggingId === t.id ? 'opacity-45 scale-[0.98] border-dashed border-[#1989d9]/60' : '',
          ]"
          @click="onCardClick(t)"
          @keydown.enter.prevent="onCardClick(t)"
          @keydown.space.prevent="onCardClick(t)"
          @dragstart="onDragStart(t, $event)"
          @dragend="onDragEnd"
        >
          <div class="flex items-start justify-between gap-2">
            <div class="flex items-start gap-1.5 min-w-0">
              <span
                v-if="t.canChangeStatus"
                data-drag-handle
                class="mt-0.5 text-slate-300 dark:text-slate-600 group-hover:text-slate-400 dark:group-hover:text-slate-500 shrink-0 touch-none"
                title="Drag to move"
                aria-hidden="true"
                @touchstart="onHandleTouchStart(t, $event)"
                @touchmove="onHandleTouchMove($event)"
                @touchend="onHandleTouchEnd($event)"
                @touchcancel="resetTouchDrag"
              >
                <GripVertical class="w-4 h-4" />
              </span>
              <p class="text-sm font-semibold line-clamp-2 break-words" :class="t.status === 'Done' ? 'line-through text-slate-400' : 'text-slate-900 dark:text-white'">{{ t.title }}</p>
            </div>
            <span class="px-1.5 py-0.5 rounded-md text-[10px] font-bold shrink-0" :class="PRIORITY[t.priority]">{{ t.priority }}</span>
          </div>
          <span
            v-if="showProject && t.projectName"
            class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold max-w-full bg-indigo-50 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300"
          >
            <FolderKanban class="w-3 h-3 shrink-0" /><span class="truncate">{{ t.projectName }}</span>
          </span>
          <div class="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
            <span v-if="showAssignee" class="inline-flex items-center gap-1.5 min-w-0">
              <span class="w-5 h-5 rounded-full bg-slate-200 dark:bg-slate-700 text-[9px] font-bold flex items-center justify-center text-slate-700 dark:text-slate-200 shrink-0">{{ initials(t.assigneeName) }}</span>
              <span class="truncate" :class="myId && t.assigneeId === myId ? 'font-semibold text-[#1989d9]' : ''">{{ myId && t.assigneeId === myId ? 'You' : t.assigneeName }}</span>
            </span>
            <span v-else-if="!t.createdByMe" class="truncate">From {{ t.createdByName }}</span>
            <span v-else></span>
            <span v-if="t.dueDate" class="inline-flex items-center gap-1 shrink-0" :class="t.overdue && t.status !== 'Done' ? 'text-rose-600 font-semibold' : ''">
              <Calendar class="w-3 h-3" /> {{ formatDay(t.dueDate) }}
            </span>
          </div>
        </div>

        <div
          v-if="isDropTarget(col.status)"
          class="rounded-2xl border-2 border-dashed border-[#1989d9]/50 bg-white/70 dark:bg-slate-900/50 py-4 px-3 text-center text-xs font-semibold text-[#1989d9] dark:text-[#38a5e4] pointer-events-none"
        >
          Drop to move to {{ col.label }}
        </div>
        <p v-else-if="!byStatus(col.status).length" class="text-xs text-slate-400 text-center py-6">No tasks</p>
      </div>
    </div>

    <div
      v-if="touchDrag?.active"
      class="fixed z-50 pointer-events-none -translate-x-1/2 -translate-y-1/2 w-56 p-3 rounded-2xl bg-white dark:bg-slate-900 border-2 border-[#1989d9] shadow-2xl opacity-95"
      :style="{ left: `${touchDrag.x}px`, top: `${touchDrag.y}px` }"
    >
      <p class="text-sm font-semibold text-slate-900 dark:text-white truncate">{{ touchDrag.task.title }}</p>
      <p class="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
        {{ dragOverColumn && dragOverColumn !== touchDrag.task.status ? `Drop in ${dragOverColumn}` : touchDrag.task.status }}
      </p>
    </div>
  </div>
</template>
