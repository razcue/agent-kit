<script setup lang="ts">
// Docus's mobile menu button has no accessible name (5.14); this one does, and animates with CSS
// instead of loading an animation library.
defineProps<{ open: boolean }>()
const { locale } = useI18n()
</script>

<template>
  <UButton
    size="sm"
    variant="ghost"
    color="neutral"
    class="-me-1.5"
    square
    :aria-label="open ? (locale === 'es' ? 'Cerrar el menú' : 'Close menu') : (locale === 'es' ? 'Abrir el menú' : 'Open menu')"
    :aria-expanded="open"
  >
    <svg
      xmlns="http://www.w3.org/2000/svg"
      class="menu size-5"
      :class="{ open }"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      aria-hidden="true"
    >
      <line x1="4" y1="6" x2="20" y2="6" />
      <line x1="4" y1="12" x2="20" y2="12" />
      <line x1="4" y1="18" x2="20" y2="18" />
    </svg>
  </UButton>
</template>

<style scoped>
.menu line {
  transform-box: fill-box;
  transform-origin: center;
  transition: transform 0.2s ease, opacity 0.2s ease;
}
.open line:nth-child(1) { transform: translateY(6px) rotate(45deg); }
.open line:nth-child(2) { opacity: 0; }
.open line:nth-child(3) { transform: translateY(-6px) rotate(-45deg); }
@media (prefers-reduced-motion: reduce) {
  .menu line { transition: none; }
}
</style>
