<script setup lang="ts">
/**
 * ODD move-sale T2 (board 05, doc 79 §2): every reason the sale cannot move, at once, each in words
 * with its next step. Text comes from the code (`moveBlockerCopy`), never the raw server message
 * (it only names a product for TARGET_PRODUCT_*).
 */
import { computed } from 'vue'
import type { SaleMoveBlocker } from '../../interfaces/sale-move.types'
import { moveBlockerCopy } from '../../utils/saleMove.utils'

const props = defineProps<{
  blockers: readonly SaleMoveBlocker[]
  scope: 'sale' | 'target'
  originName: string | null
  targetName: string | null
  /** T4 B1: the origin branch's closed-till limit (CLOSED_TILL_TOO_OLD), when readable. */
  closedTillMaxDays?: number | null
}>()

const rows = computed(() =>
  props.blockers.map((blocker, index) => ({
    key: `${blocker.code}-${index}`,
    ...moveBlockerCopy(blocker, props.scope, {
      originName: props.originName,
      targetName: props.targetName,
      closedTillMaxDays: props.closedTillMaxDays,
    }),
  })),
)
</script>

<template>
  <ul class="sale-move-blockers" aria-label="Motivos" data-testid="sale-move-blockers">
    <li v-for="row in rows" :key="row.key">
      <UIcon name="i-lucide-circle-x" class="size-5" aria-hidden="true" />
      <div>
        <b>{{ row.title }}</b>
        <p>{{ row.why }}</p>
        <p><strong>Qué hacer:</strong> {{ row.next }}</p>
      </div>
    </li>
  </ul>
</template>
