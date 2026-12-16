<script setup lang="ts">
/** Board 03 «De la persona»: every reason at once, each with what to do and a link when there is one. */
import type { StaffMoveBlocker } from '../interfaces/staff-move.types'
import { personBlockerCopy, type StaffMoveContext } from '../utils/staffMove.utils'

defineProps<{ blockers: readonly StaffMoveBlocker[]; ctx: StaffMoveContext }>()
</script>

<template>
  <ul class="staff-move-blockers" data-testid="staff-move-blockers">
    <li v-for="(blocker, index) in blockers" :key="`${blocker.code}-${index}`" :data-code="blocker.code">
      <UIcon name="i-lucide-ban" class="size-4" aria-hidden="true" />
      <div class="min-w-0">
        <b>{{ personBlockerCopy(blocker, ctx).title }}</b>
        <p>{{ personBlockerCopy(blocker, ctx).text }}</p>
        <p>{{ personBlockerCopy(blocker, ctx).next }}</p>
        <RouterLink
          v-if="personBlockerCopy(blocker, ctx).link"
          :to="personBlockerCopy(blocker, ctx).link!.to"
          class="staff-move-link mt-1 inline-block"
        >
          {{ personBlockerCopy(blocker, ctx).link!.label }}
        </RouterLink>
      </div>
    </li>
  </ul>
</template>
