<script setup lang="ts">
import { computed, onBeforeUnmount, watch } from 'vue'
import { useRoute } from 'vue-router'
import { es } from '@nuxt/ui/locale'
import { clearSessionNotice, useSessionNotice } from '@/app/composables/useSessionExpiry'

// AUTH-RRHH-16: the login says why the session ended. The notice belongs to the
// login only: moving past it (tenant selection, the app) drops it.
const route = useRoute()
const sessionNotice = useSessionNotice()
const shownNotice = computed(() => (route.path === '/login' ? sessionNotice.value : null))

watch(
  () => route.path,
  (path) => {
    if (path !== '/login') clearSessionNotice()
  },
)
onBeforeUnmount(clearSessionNotice)
</script>

<template>
  <UApp :locale="es" class="h-full">
    <div class="relative h-full w-full overflow-hidden">
      <div
        v-if="shownNotice"
        class="pointer-events-none absolute inset-x-0 top-4 z-10 flex justify-center px-4"
      >
        <UAlert
          role="status"
          color="warning"
          variant="subtle"
          icon="i-lucide-clock-alert"
          :title="shownNotice"
          :close="{ 'aria-label': 'Cerrar aviso' }"
          class="pointer-events-auto w-full max-w-md"
          data-testid="session-notice"
          @update:open="clearSessionNotice"
        />
      </div>
      <slot />
    </div>
  </UApp>
</template>
