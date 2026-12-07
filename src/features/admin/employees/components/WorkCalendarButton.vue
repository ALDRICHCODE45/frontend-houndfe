<script setup lang="ts">
/**
 * WorkCalendarButton — entry to «Días laborales» (handoff 62, S3).
 *
 * Shown only with read:EmployeeTimeOff (the GET needs it). It opens the panel
 * in a slideover; the panel is editable only with update:EmployeeTimeOff.
 * Permissions, never roles.
 */
import { computed, ref } from 'vue'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import WorkCalendarPanel from './WorkCalendarPanel.vue'

const authStore = useAuthStore()
const canRead = computed(() => authStore.userCan('read', 'EmployeeTimeOff'))
const canUpdate = computed(() => authStore.userCan('update', 'EmployeeTimeOff'))

const open = ref(false)
</script>

<template>
  <template v-if="canRead">
    <UButton
      icon="i-lucide-calendar-cog"
      color="neutral"
      variant="outline"
      data-testid="work-calendar-open"
      @click="open = true"
    >
      Días laborales
    </UButton>

    <USlideover
      v-model:open="open"
      title="Días laborales"
      description="Calendario de esta sucursal para contar las vacaciones."
      side="right"
      inset
      :ui="{ content: 'hf-theme hf-ui hf-form-overlay employees-form-portal' }"
    >
      <template #body>
        <WorkCalendarPanel :can-update="canUpdate" />
      </template>
    </USlideover>
  </template>
</template>
