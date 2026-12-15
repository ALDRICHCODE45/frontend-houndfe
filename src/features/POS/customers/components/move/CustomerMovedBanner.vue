<script setup lang="ts">
/**
 * ODD move-user-customer T4 (doc 80 §4.4; board 07 «Centro · ficha archivada»; S5): the archived origin
 * of a move. Read only: «Vender», «Editar» and «Restaurar» are not offered (the page hides them);
 * this banner says where the customer is now, who moved it, when and why, and opens it there.
 */
import { computed } from 'vue'
import { formatShortDateTime } from '@/core/shared/utils/dateTime.utils'
import type { CustomerMoveLink } from '../../interfaces/customer-move.types'
import { branchShortName } from '@/features/POS/sales/utils/saleMove.utils'
import '../../styles/customer-move.css'

const props = defineProps<{
  movedTo: CustomerMoveLink
  /** «Ver en Norte» only when this person belongs there and the record id is known. */
  canOpen: boolean
  opening?: boolean
  /** This tab just moved it: what happened to the quotations. */
  quotationsLine?: string | null
}>()

const emit = defineEmits<{ open: [] }>()

const where = computed(() => props.movedTo.tenantName ?? 'otra sucursal')
const short = computed(() => branchShortName(props.movedTo.tenantName))
const byLine = computed(() =>
  [props.movedTo.movedBy?.name ? `por ${props.movedTo.movedBy.name}` : null, props.movedTo.movedAt ? formatShortDateTime(props.movedTo.movedAt) : null]
    .filter(Boolean)
    .join(' · '),
)
</script>

<template>
  <div class="customer-moved-banner" role="status" data-testid="customer-moved-banner">
    <UIcon name="i-lucide-arrow-left-right" class="size-5 shrink-0 text-(--hf-active)" aria-hidden="true" />
    <div class="grid min-w-0 flex-1 gap-1">
      <p class="customer-moved-banner-title">Movido a {{ where }}</p>
      <p v-if="movedTo.reason" class="customer-moved-banner-text"><b>Motivo:</b> {{ movedTo.reason }}</p>
      <p v-if="byLine" class="customer-moved-banner-text">{{ byLine }}</p>
      <p v-if="quotationsLine" class="customer-moved-banner-text">{{ quotationsLine }}</p>
      <p class="customer-moved-banner-text">
        Sus ventas siguen aquí con sus folios. Ya no se le puede vender aquí: trabaja con su ficha de {{ short }}.
      </p>
    </div>
    <UButton
      v-if="canOpen"
      color="neutral"
      variant="outline"
      icon="i-lucide-external-link"
      class="customer-moved-banner-action min-h-11 shrink-0 justify-center"
      :loading="opening"
      data-testid="customer-moved-open"
      @click="emit('open')"
    >
      Ver en {{ short }}
    </UButton>
  </div>
</template>
