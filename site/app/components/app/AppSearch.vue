<script setup lang="ts">
// Docus (5.14) loads the search data on every page view: SQLite compiled to WebAssembly plus the
// whole content database, about 460 KB and most of the page's blocking time. Here it loads the
// first time the search opens.
import type { ContentNavigationItem } from "@nuxt/content"

defineProps<{ navigation?: ContentNavigationItem[] }>()

const { forced: forcedColorMode } = useDocusColorMode()
const { locale } = useDocusI18n()
const { open } = useContentSearch()

const used = ref(false)
watch(open, (isOpen) => {
  if (isOpen) used.value = true
}, { immediate: true })

// Once mounted, the dialog has its own ⌘K / Ctrl+K.
defineShortcuts({
  meta_k: {
    usingInput: true,
    handler: () => {
      if (!used.value) open.value = true
    },
  },
})

const { data: files, status, execute } = useLazyAsyncData(
  () => `search_${locale.value}`,
  () => queryCollectionSearchSections(locale.value === "es" ? "docs_es" : "docs_en"),
  { server: false, immediate: false },
)
watch([used, locale], () => {
  if (used.value) execute()
})
</script>

<template>
  <LazyUContentSearch
    v-if="used"
    :files="files"
    :loading="status === 'pending'"
    :navigation="navigation"
    :color-mode="!forcedColorMode"
  />
</template>
