<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { ChevronDown } from '@lucide/vue'
import { linkTo, type NavGroup, type NavLink } from './navigation'

// Sidebar menu: groups that open into sub-menus. Collapsed (icon-only) mode shows
// a group's links in a fly-out on hover. Used by the desktop sidebar and the mobile drawer.
const props = withDefaults(defineProps<{ groups: NavGroup[]; collapsed?: boolean }>(), { collapsed: false })
const emit = defineEmits<{ navigate: [] }>()
const route = useRoute()

const pathMatches = (path: string) => (path === '/' ? route.path === '/' : route.path === path || route.path.startsWith(`${path}/`))
const linkActive = (group: NavGroup, link: NavLink) => {
  if (!pathMatches(link.path)) return false
  if (link.isActive) return link.isActive(route.query as Record<string, unknown>)
  if (!link.tab) return true
  const tab = route.query.tab
  if (typeof tab === 'string' && group.children.some((l) => l.path === link.path && l.tab === tab)) return tab === link.tab
  // No (known) tab in the URL: the page's first link counts as active.
  return group.children.find((l) => l.path === link.path) === link
}
const groupActive = (group: NavGroup) => group.children.some((l) => linkActive(group, l))

// Open groups are remembered; the group of the current page always opens.
const STORE_KEY = 'sidebar_open_groups'
const readOpen = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(STORE_KEY) || '[]')
  } catch {
    return []
  }
}
const open = ref<Set<string>>(new Set(readOpen()))
const save = () => {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify([...open.value]))
  } catch {
    /* storage unavailable */
  }
}
const toggle = (id: string) => {
  const next = new Set(open.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  open.value = next
  save()
}
watch(
  () => [route.fullPath, props.groups.length],
  () => {
    const current = props.groups.find(groupActive)
    if (current && !open.value.has(current.id)) {
      open.value = new Set([...open.value, current.id])
      save()
    }
  },
  { immediate: true },
)

// ---- Collapsed mode fly-out
const flyout = ref<{ group: NavGroup; top: number } | null>(null)
let closeTimer: ReturnType<typeof setTimeout> | undefined
const showFlyout = (group: NavGroup, event: MouseEvent | FocusEvent) => {
  if (!props.collapsed) return
  clearTimeout(closeTimer)
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
  flyout.value = { group, top: rect.top }
}
const hideFlyout = () => {
  clearTimeout(closeTimer)
  closeTimer = setTimeout(() => (flyout.value = null), 150)
}
const keepFlyout = () => clearTimeout(closeTimer)
onBeforeUnmount(() => clearTimeout(closeTimer))
watch(() => route.fullPath, () => (flyout.value = null))

const single = (g: NavGroup) => g.children.length === 1
const itemBase = 'flex items-center rounded-xl text-xs transition-colors duration-150'
const activeCls = 'bg-[#1989d9]/10 dark:bg-[#1989d9]/20 text-[#0e6db3] dark:text-[#38a5e4] font-semibold'
const idleCls = 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-200 font-medium'
const onNavigate = () => emit('navigate')
</script>

<template>
  <ul class="space-y-1" role="list">
    <li v-for="g in groups" :key="g.id" :data-nav-group="g.id">
      <!-- Single page: a plain link -->
      <RouterLink
        v-if="single(g)"
        :to="linkTo(g.children[0]!)" :title="collapsed ? g.children[0]!.name : undefined"
        :class="[itemBase, collapsed ? 'justify-center w-11 h-11 mx-auto' : 'gap-3 px-3 py-2.5', groupActive(g) ? activeCls : idleCls]"
        @click="onNavigate"
      >
        <component :is="g.icon" class="w-4 h-4 shrink-0" />
        <span v-if="!collapsed" class="truncate">{{ g.children[0]!.name }}</span>
      </RouterLink>

      <!-- Collapsed: icon that opens a fly-out -->
      <button
        v-else-if="collapsed" type="button" :aria-label="g.name" aria-haspopup="true"
        :class="[itemBase, 'justify-center w-11 h-11 mx-auto cursor-pointer', groupActive(g) ? activeCls : idleCls]"
        @mouseenter="showFlyout(g, $event)" @focus="showFlyout(g, $event)" @mouseleave="hideFlyout" @blur="hideFlyout"
      >
        <component :is="g.icon" class="w-4 h-4 shrink-0" />
      </button>

      <!-- Expanded: group header with its sub-menu -->
      <template v-else>
        <button
          type="button" :aria-expanded="open.has(g.id)" :aria-controls="`nav-${g.id}`"
          :class="[itemBase, 'w-full gap-3 px-3 py-2.5 cursor-pointer', groupActive(g) ? 'text-[#0e6db3] dark:text-[#38a5e4] font-semibold' : idleCls]"
          @click="toggle(g.id)"
        >
          <component :is="g.icon" class="w-4 h-4 shrink-0" />
          <span class="flex-1 text-left truncate">{{ g.name }}</span>
          <ChevronDown class="w-3.5 h-3.5 shrink-0 transition-transform duration-200" :class="open.has(g.id) ? 'rotate-180' : ''" />
        </button>
        <ul v-show="open.has(g.id)" :id="`nav-${g.id}`" class="mt-0.5 mb-1 ml-5 pl-3 border-l border-slate-200 dark:border-slate-800 space-y-0.5" role="list">
          <li v-for="l in g.children" :key="l.name">
            <RouterLink
              :to="linkTo(l)" :data-nav-link="l.name"
              :class="['block px-3 py-2 rounded-lg text-xs transition-colors', linkActive(g, l) ? activeCls : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/60']"
              :aria-current="linkActive(g, l) ? 'page' : undefined"
              @click="onNavigate"
            >
              {{ l.name }}
            </RouterLink>
          </li>
        </ul>
      </template>
    </li>
  </ul>

  <!-- Fly-out for the collapsed sidebar (fixed, so the scrolling nav doesn't clip it) -->
  <div
    v-if="collapsed && flyout"
    class="fixed left-20 z-50 min-w-52 p-2 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl"
    :style="{ top: `${Math.max(8, flyout.top - 8)}px` }"
    role="menu" :aria-label="flyout.group.name"
    @mouseenter="keepFlyout" @mouseleave="hideFlyout"
  >
    <p class="px-3 pt-1 pb-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">{{ flyout.group.name }}</p>
    <RouterLink
      v-for="l in flyout.group.children" :key="l.name" :to="linkTo(l)" role="menuitem"
      :class="['block px-3 py-2 rounded-lg text-xs', linkActive(flyout.group, l) ? activeCls : idleCls]"
    >
      {{ l.name }}
    </RouterLink>
  </div>
</template>
