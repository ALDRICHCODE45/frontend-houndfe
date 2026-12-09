<script setup lang="ts">
/**
 * SaleDetailStockSection — wires «Volver a apartar» (useSaleReReserve) to SaleDetailStockCard. Mounted by
 * the detail view only when the sale has something to say about its stock (handoff 70 §3, §8.3).
 */
import type { SaleDetail } from '../interfaces/sale.types'
import { useSaleReReserve } from '../composables/useSaleReReserve'
import SaleDetailStockCard from './SaleDetailStockCard.vue'

const props = defineProps<{ sale: SaleDetail; canReReserve: boolean }>()

const { reReserve, errorMessage, isPending } = useSaleReReserve(() => props.sale.id, () => props.sale.items)
</script>

<template>
  <SaleDetailStockCard
    :sale="sale"
    :can-re-reserve="canReReserve"
    :pending="isPending"
    :error-message="errorMessage"
    @re-reserve="reReserve"
  />
</template>
