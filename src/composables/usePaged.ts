import { computed, ref, watch, type Ref } from 'vue'

// Client-side paging for a list: 10 per page by default. Goes back to page 1
// when the list's filter changes (a different first item), and stays in range
// when items are removed. Use with <ListPagination v-model:page="page" ...>.
export function usePaged<T>(list: Ref<T[] | undefined | null>, pageSize = 10) {
  const page = ref(1)
  const items = computed(() => list.value || [])
  const total = computed(() => items.value.length)
  const pageItems = computed(() => items.value.slice((page.value - 1) * pageSize, page.value * pageSize))
  const needed = computed(() => total.value > pageSize)
  watch(() => items.value[0], () => (page.value = 1))
  watch(total, (count) => (page.value = Math.min(page.value, Math.max(1, Math.ceil(count / pageSize)))))
  return { page, pageItems, total, pageSize, needed }
}
