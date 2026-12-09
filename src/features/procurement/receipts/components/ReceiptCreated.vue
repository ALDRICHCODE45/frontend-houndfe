<script setup lang="ts">
import { computed } from 'vue'
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import type { GoodsReceipt } from '../interfaces/goods-receipt.types'
import { formatDay, paymentText } from '../utils/receipt-presentation'
// Design 04 · 6: the folio, what entered, cost and lot changes, the total, and the way back. Everything comes
// from the server's answer; parts it does not carry are left out.
const props = defineProps<{ receipt: GoodsReceipt; canView: boolean; fromOrder: boolean }>()
const emit = defineEmits<{ view: []; back: []; another: [] }>()
const lines = computed(() => props.receipt.lines ?? [])
const units = computed(() => lines.value.reduce((sum, line) => sum + (line.receivedQuantity ?? 0), 0))
const name = (line: GoodsReceipt['lines'][number]) => [line.productName, line.variantName].filter(Boolean).join(' · ')
const costs = computed(() => lines.value
  .filter(line => typeof line.previousCostNetCents === 'number' && typeof line.newCostNetCents === 'number' && line.previousCostNetCents !== line.newCostNetCents)
  .map(line => `${name(line)} · ${formatCentsMXN(line.previousCostNetCents!)} → ${formatCentsMXN(line.newCostNetCents!)}`))
const lots = computed(() => lines.value.flatMap(line => (line.lots ?? []).filter(lot => lot.lotCreated)
  .map(lot => `${lot.lotNumber}${lot.expirationDate ? ` · cad. ${formatDay(lot.expirationDate)}` : ''}`)))
// Report 7.8: the receipt total includes taxes, and says so («con imp.»), since the form summed «sin imp.».
const total = computed(() => props.receipt.totals && props.receipt.payment ? `${formatCentsMXN(props.receipt.totals.totalCents)} con imp. · ${paymentText(props.receipt.payment).toLowerCase()}` : '')
</script>

<template>
  <div data-testid="receipt-created" class="rc-created">
    <div class="rc-done" role="status">
      <span class="rc-done-tile"><UIcon name="i-lucide-circle-check" aria-hidden="true" /></span>
      <h2>Recepción {{ receipt.folio }} registrada</h2>
      <p>La mercancía ya se sumó al inventario.</p>
    </div>
    <ul v-if="lines.length || total" class="rc-done-list" aria-label="Resumen de la recepción">
      <li v-if="lines.length"><span>Entraron al inventario</span><b class="hf-figure">{{ units }} {{ units === 1 ? 'pieza' : 'piezas' }} · {{ lines.length }} {{ lines.length === 1 ? 'producto' : 'productos' }}</b></li>
      <li v-for="cost in costs" :key="cost"><span>Costo actualizado</span><b class="hf-figure">{{ cost }}</b></li>
      <li v-for="lot in lots" :key="lot"><span>Lote nuevo</span><b>{{ lot }}</b></li>
      <li v-if="total"><span>Total</span><b class="hf-figure">{{ total }}</b></li>
    </ul>
    <p class="rc-done-note"><UIcon name="i-lucide-undo-2" aria-hidden="true" />¿Algo salió mal? Se puede revertir desde su detalle mientras la mercancía no se haya vendido. El costo no se revierte.</p>
    <div class="order-actions rc-done-actions">
      <UButton v-if="fromOrder" type="button" color="neutral" variant="outline" @click="emit('back')">Volver a las órdenes</UButton>
      <UButton v-else type="button" color="neutral" variant="outline" data-testid="another-receipt" @click="emit('another')">Registrar otra compra</UButton>
      <UButton v-if="canView" type="button" data-testid="view-created-receipt" class="hf-primary-control" @click="emit('view')">Ver recepción</UButton>
    </div>
  </div>
</template>
