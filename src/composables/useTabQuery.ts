import { watch, type Ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'

/**
 * Keeps a page's tab in sync with ?tab= so sidebar submenus (and shared links)
 * can open a specific tab, and the sidebar highlights the tab being viewed.
 */
export function useTabQuery<T extends string>(tab: Ref<T>, allowed: readonly T[]) {
  const route = useRoute()
  const router = useRouter()
  const fromRoute = () => {
    const value = route.query.tab
    return typeof value === 'string' && (allowed as readonly string[]).includes(value) ? (value as T) : null
  }
  const initial = fromRoute()
  if (initial) tab.value = initial
  watch(() => route.query.tab, () => {
    const next = fromRoute()
    if (next && next !== tab.value) tab.value = next
  })
  watch(tab, (next) => {
    if (route.query.tab !== next) router.replace({ query: { ...route.query, tab: next } })
  })
}
