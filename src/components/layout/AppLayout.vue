<script setup lang="ts">
import { ref, computed } from 'vue'
import { useRoute, useRouter, RouterLink } from 'vue-router'
import {
  LayoutDashboard,
  Users,
  FolderKanban,
  Clock,
  CalendarCheck,
  Banknote,
  LogOut,
  Menu,
  X,
  ChevronLeft,
  ChevronRight,
  PanelLeftClose,
  PanelLeftOpen,
  Sparkles,
  BarChart3,
  Megaphone,
  IdCard,
  Network,
  SlidersHorizontal,
  ChevronDown,
  Home,
  DoorOpen,
} from '@lucide/vue'
import ThemeToggle from '@/components/common/ThemeToggle.vue'
import NotificationBell from '@/components/layout/NotificationBell.vue'
import StatusMenu from '@/components/layout/StatusMenu.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import AppLogo from '@/components/common/AppLogo.vue'
import ZohoAuthLogo from '@/components/common/ZohoAuthLogo.vue'
import { useAppSelector, useAppDispatch } from '@/redux/vueAdapter'
import { logout } from '@/redux/slices/authSlice'

const route = useRoute()
const router = useRouter()
const dispatch = useAppDispatch()
const mobileMenuOpen = ref(false)

// Sidebar Collapse / Minimise State
const isCollapsed = ref(localStorage.getItem('sidebar_collapsed') === 'true')

const toggleSidebar = () => {
  isCollapsed.value = !isCollapsed.value
  localStorage.setItem('sidebar_collapsed', String(isCollapsed.value))
}

const authUser = useAppSelector((state) => state.auth.user)


// Backend permission flags for a UI module key (admin, employees, attendance, leaves, payroll, ...).
const can = (module: string, action: 'view' = 'view') =>
  !!authUser.value?.permissions?.find((p) => p.module === module)?.actions?.[action]


// Menu visibility follows HR Administration -> Roles & Permissions (the
// "Read" column), sent by the backend and refreshed without re-login.
// Own attendance, leave, WFH and resignation only need an employee profile
// (and the Employee Self-Service row in Roles & Permissions).
// Odoo-style: a short list of apps; related pages sit in an expandable group.
interface NavLink { name: string; path: string; icon: unknown }
interface NavEntry extends Partial<NavLink> { name: string; icon: unknown; children?: NavLink[] }
const payrollOn = computed(() => authUser.value?.features?.payroll === true)
const navEntries = computed<NavEntry[]>(() => {
  const hasEmployeeProfile = !!authUser.value?.employeeId
  const myProfile = `/employees/${authUser.value?.employeeId}`
  const selfService = hasEmployeeProfile && can('self_service')
  const keep = <T,>(list: (T | false)[]) => list.filter(Boolean) as T[]

  const entries: NavEntry[] = [
    { name: 'Dashboard', path: '/', icon: LayoutDashboard },
    {
      // Everything about people and their own requests sits under Employees.
      name: 'Employees', icon: Users,
      children: keep<NavLink>([
        can('employees') && { name: 'Onboarding', path: '/employees', icon: Users },
        hasEmployeeProfile && { name: 'My Profile', path: myProfile, icon: IdCard },
        { name: 'Org Chart', path: '/org-chart', icon: Network },
        (can('attendance') || selfService) && { name: 'Attendance & Shifts', path: '/attendance', icon: Clock },
        (can('leaves') || selfService) && { name: 'Leave Management', path: '/leaves', icon: CalendarCheck },
        selfService && { name: 'Work From Home', path: '/work-from-home', icon: Home },
        selfService && { name: 'Resignation', path: '/resignation', icon: DoorOpen },
      ]),
    },
    ...keep<NavEntry>([
      // Settings › General › Payroll module.
      payrollOn.value && can('payroll') && { name: 'Payroll & Tax', path: '/payroll', icon: Banknote },
      // One menu for My Tasks and Projects (tabs on the page).
      (hasEmployeeProfile || can('projects')) && { name: 'Projects & Tasks', path: hasEmployeeProfile ? '/todos' : '/projects', icon: FolderKanban },
      { name: 'Announcements', path: '/updates', icon: Megaphone },
      (can('attendance') || !!authUser.value?.managesTeam) && { name: 'Reports', path: '/reports', icon: BarChart3 },
      // HR Administration lives inside Settings.
      can('admin') && { name: 'Settings', path: '/settings', icon: SlidersHorizontal },
    ]),
  ]
  // A group with one page shows as that page; an empty group is dropped.
  return entries.flatMap((e) =>
    !e.children ? [e] : e.children.length === 0 ? [] : e.children.length === 1 ? [e.children[0] as NavEntry] : [e])
})
// Every page link, for the icon-only sidebar.
const navLinks = computed(() => navEntries.value.flatMap((e) => (e.children ? e.children : [e as NavLink])))

const openGroups = ref<Record<string, boolean>>({})
const groupActive = (e: NavEntry) => !!e.children?.some((c) => isActive(c.path))
const groupOpen = (e: NavEntry) => openGroups.value[e.name] ?? groupActive(e)
const toggleGroup = (e: NavEntry) => (openGroups.value = { ...openGroups.value, [e.name]: !groupOpen(e) })

const isActive = (path: string) => {
  if (!route || !route.path) return false
  if (path === '/') return route.path === '/'
  // Your own profile highlights "My Profile", not the Onboarding list.
  const myProfile = `/employees/${authUser.value?.employeeId}`
  if (route.path === myProfile) return path === myProfile
  // Projects & Tasks covers both /todos and /projects.
  if (path === '/todos' || path === '/projects') return route.path.startsWith('/todos') || route.path.startsWith('/projects')
  // HR Administration (/admin) is a part of Settings.
  if (path === '/settings' && route.path.startsWith('/admin')) return true
  return route.path.startsWith(path)
}

const handleLogout = () => {
  dispatch(logout())
  router.push('/login')
}
</script>

<template>
  <div class="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-100 flex flex-col md:flex-row transition-colors duration-200">
    <!-- Desktop Collapsible Sidebar -->
    <aside
      :class="[
        'hidden md:flex flex-col border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shrink-0 h-screen sticky top-0 transition-all duration-300 z-20',
        isCollapsed ? 'w-20' : 'w-70'
      ]"
    >
      <!-- Logo / Brand & Minimise Toggle -->
      <div
        :class="[
          'h-16 flex items-center border-b border-slate-200 dark:border-slate-800 shrink-0 transition-all',
          isCollapsed ? 'px-3 justify-center' : 'px-5 justify-between'
        ]"
      >
        <RouterLink v-if="!isCollapsed" to="/" class="flex items-center gap-2 group overflow-hidden">
          <AppLogo variant="full" className="h-8 w-auto max-w-[160px]" />
          <span class="text-[9px] font-extrabold uppercase tracking-widest text-[#1989d9] dark:text-[#38a5e4] px-1.5 py-0.5 rounded-md bg-[#1989d9]/10 dark:bg-[#1989d9]/20 border border-[#1989d9]/25 shrink-0">
            HRMS
          </span>
        </RouterLink>

        <RouterLink v-else to="/" class="flex items-center justify-center p-1 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800" title="AGAM HRMS">
          <AppLogo variant="emblem" className="w-8 h-8" />
        </RouterLink>

        <!-- Minimise / Collapse Button -->
        <button
          v-if="!isCollapsed"
          @click="toggleSidebar"
          title="Minimise sidebar"
          class="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
        >
          <ChevronLeft class="w-4 h-4" />
        </button>
      </div>

      <!-- Expand Button if Collapsed -->
      <div v-if="isCollapsed" class="p-2 border-b border-slate-100 dark:border-slate-800/80 flex justify-center">
        <button
          @click="toggleSidebar"
          title="Expand sidebar"
          class="w-full py-1.5 flex items-center justify-center rounded-lg text-slate-400 hover:text-[#1989d9] hover:bg-[#1989d9]/10 transition-colors cursor-pointer"
        >
          <ChevronRight class="w-4 h-4" />
        </button>
      </div>

      <!-- Navigation Sections -->
      <nav class="flex-1 px-3 py-4 space-y-0.5 overflow-y-auto custom-scrollbar" data-sidebar-nav>
        <!-- Icon-only sidebar: every page as an icon -->
        <template v-if="isCollapsed">
          <RouterLink
            v-for="item in navLinks" :key="item.path" :to="item.path" :title="item.name"
            :class="[
              'flex items-center justify-center p-3 w-11 h-11 mx-auto rounded-xl transition-all duration-150',
              isActive(item.path)
                ? 'bg-[#1989d9]/10 dark:bg-[#1989d9]/20 text-[#0e6db3] dark:text-[#38a5e4]'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60'
            ]"
          >
            <component :is="item.icon" class="w-4 h-4 shrink-0" />
          </RouterLink>
        </template>

        <!-- Full sidebar: apps, with related pages in expandable groups -->
        <template v-else>
          <template v-for="entry in navEntries" :key="entry.name">
            <div v-if="entry.children" data-nav-group>
              <button
                type="button" :aria-expanded="groupOpen(entry)" @click="toggleGroup(entry)"
                :class="[
                  'w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-medium transition-colors cursor-pointer',
                  groupActive(entry) ? 'text-[#0e6db3] dark:text-[#38a5e4] font-semibold' : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-200'
                ]"
              >
                <component :is="entry.icon" class="w-4 h-4 shrink-0" />
                <span class="flex-1 text-left truncate">{{ entry.name }}</span>
                <ChevronDown class="w-3.5 h-3.5 shrink-0 transition-transform" :class="groupOpen(entry) ? 'rotate-180' : ''" />
              </button>
              <div v-show="groupOpen(entry)" class="ml-5 pl-2 border-l border-slate-200 dark:border-slate-800 space-y-0.5 py-0.5">
                <RouterLink
                  v-for="child in entry.children" :key="child.path" :to="child.path"
                  :class="[
                    'block px-3 py-2 rounded-lg text-xs transition-colors truncate',
                    isActive(child.path)
                      ? 'bg-[#1989d9]/10 dark:bg-[#1989d9]/20 text-[#0e6db3] dark:text-[#38a5e4] font-semibold'
                      : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-200'
                  ]"
                >
                  {{ child.name }}
                </RouterLink>
              </div>
            </div>
            <RouterLink
              v-else :to="entry.path!"
              :class="[
                'flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-medium transition-colors',
                isActive(entry.path!)
                  ? 'bg-[#1989d9]/10 dark:bg-[#1989d9]/20 text-[#0e6db3] dark:text-[#38a5e4] font-semibold'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-200'
              ]"
            >
              <component :is="entry.icon" class="w-4 h-4 shrink-0" />
              <span class="truncate">{{ entry.name }}</span>
            </RouterLink>
          </template>
        </template>
      </nav>

      <!-- User Profile Card in Sidebar -->
      <div class="p-3 border-t border-slate-200 dark:border-slate-800 shrink-0">
        <!-- Expanded Profile View -->
        <div
          v-if="!isCollapsed"
          class="flex items-center justify-between p-2 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/60 dark:border-slate-700/40"
        >
          <div class="flex items-center gap-2.5 min-w-0">
            <div class="relative">
              <div class="w-8 h-8 rounded-full bg-gradient-to-tr from-[#044663] to-[#1989d9] flex items-center justify-center text-white font-semibold text-xs shrink-0 shadow-xs">
                {{ (authUser?.name || 'User').split(' ').filter(Boolean).map(n => n[0]).join('') }}
              </div>
              <!-- Zoho Identity Indicator -->
              <span
                v-if="authUser?.authProvider === 'zoho'"
                title="Authenticated with Zoho OneAuth SSO"
                class="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-center p-0.5 shadow-xs"
              >
                <ZohoAuthLogo variant="icon" className="w-full h-full" />
              </span>
            </div>
            <div class="min-w-0 flex-1">
              <div class="flex items-center gap-1.5">
                <p class="text-xs font-semibold text-slate-900 dark:text-white truncate">
                  {{ authUser?.name || 'Signed In' }}
                </p>
              </div>
              <p class="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                {{ authUser?.role || '—' }}
                <span v-if="authUser?.authProvider === 'zoho'" class="text-[#0e6db3] dark:text-[#38a5e4] font-semibold"> • Zoho OneAuth</span>
              </p>
            </div>
          </div>
          <button
            @click="handleLogout"
            title="Sign Out"
            class="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-slate-100 dark:hover:bg-slate-700/60 transition-colors cursor-pointer"
          >
            <LogOut class="w-4 h-4" />
          </button>
        </div>

        <!-- Collapsed Profile View -->
        <div v-else class="flex flex-col items-center gap-2">
          <div
            :title="`${authUser?.name || ''} (${authUser?.role || '—'})`"
            class="w-9 h-9 rounded-full bg-gradient-to-tr from-[#044663] to-[#1989d9] flex items-center justify-center text-white font-bold text-xs shadow-xs cursor-pointer"
          >
            {{ (authUser?.name || 'U').split(' ').filter(Boolean).map(n => n[0]).join('') }}
          </div>
          <button
            @click="handleLogout"
            title="Sign Out"
            class="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <LogOut class="w-4 h-4" />
          </button>
        </div>
      </div>
    </aside>

    <!-- Mobile Top Header -->
    <div class="md:hidden flex items-center justify-between h-16 px-4 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
      <RouterLink to="/" class="flex items-center gap-2">
        <AppLogo variant="full" className="h-7 w-auto max-w-[145px]" />
        <!-- <span class="text-[10px] font-bold uppercase tracking-wider text-[#1989d9] dark:text-[#38a5e4] px-1.5 py-0.5 rounded bg-[#1989d9]/10">
          HRMS
        </span> -->
      </RouterLink>
      <div class="flex items-center gap-2">
        <ThemeToggle />
        <RefreshButton compact label="Refresh this page" />
        <button
          @click="mobileMenuOpen = !mobileMenuOpen"
          class="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <Menu v-if="!mobileMenuOpen" class="w-5 h-5" />
          <X v-else class="w-5 h-5" />
        </button>
      </div>
    </div>

    <!-- Mobile Navigation Drawer -->
    <div
      v-if="mobileMenuOpen"
      class="md:hidden bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 py-3 space-y-4 max-h-[75vh] overflow-y-auto"
    >
      <div class="space-y-0.5">
        <template v-for="entry in navEntries" :key="entry.name">
          <template v-if="entry.children">
            <p class="flex items-center gap-3 px-3 pt-2 pb-1 text-xs font-semibold text-slate-400">
              <component :is="entry.icon" class="w-4 h-4" /> {{ entry.name }}
            </p>
            <RouterLink
              v-for="child in entry.children" :key="child.path" :to="child.path" @click="mobileMenuOpen = false"
              :class="[
                'block ml-5 pl-5 pr-3 py-2 rounded-lg text-xs border-l border-slate-200 dark:border-slate-800',
                isActive(child.path) ? 'bg-[#1989d9]/10 text-[#0e6db3] dark:text-[#38a5e4] font-semibold' : 'text-slate-600 dark:text-slate-300'
              ]"
            >
              {{ child.name }}
            </RouterLink>
          </template>
          <RouterLink
            v-else :to="entry.path!" @click="mobileMenuOpen = false"
            :class="[
              'flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-medium',
              isActive(entry.path!)
                ? 'bg-[#1989d9]/10 dark:bg-[#1989d9]/20 text-[#0e6db3] dark:text-[#38a5e4] font-semibold'
                : 'text-slate-600 dark:text-slate-300'
            ]"
          >
            <component :is="entry.icon" class="w-4 h-4" />
            <span>{{ entry.name }}</span>
          </RouterLink>
        </template>
      </div>

      <div class="pt-3 border-t border-slate-200 dark:border-slate-800">
        <button
          @click="handleLogout"
          class="w-full flex items-center justify-center gap-2 py-2 rounded-xl text-xs font-semibold text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40"
        >
          <LogOut class="w-4 h-4" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>

    <!-- Main Content Area -->
    <div class="flex-1 flex flex-col min-w-0 min-h-screen">
      <!-- Desktop Top Navbar -->
      <header class="hidden md:flex h-16 items-center justify-between px-8 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 sticky top-0 z-30">
        <div class="flex-1"></div>

        <div class="flex items-center gap-3">
          <StatusMenu />
          <ThemeToggle />
          <div class="h-6 w-px bg-slate-200 dark:bg-slate-800 mx-1"></div>
          <RefreshButton compact label="Refresh this page" />
          <NotificationBell />
        </div>
      </header>

      <!-- Main Body Container -->
      <main class="flex-1 p-4 md:p-8">
        <slot />
      </main>
    </div>
  </div>
</template>
