<script setup lang="ts">
import { computed } from 'vue'
import HfSectionCard from '@/core/shared/components/form/HfSectionCard.vue'
import { formatCentsMXN } from '../utils/currency.utils'
import { formatSaleDueDateLong } from '../utils/saleDate.utils'

const props = defineProps<{
  subtotalCents: number
  discountCents: number
  totalCents: number
  paidCents: number
  debtCents: number
  changeDueCents: number
  /** Live audit M10 (handoff 72 §6): when the debt is due; shown only while there is debt. */
  dueDate?: string | null
}>()

const dueDateText = computed(() =>
  props.debtCents > 0 && props.dueDate ? `Vence el ${formatSaleDueDateLong(props.dueDate)}` : null,
)

// Discount is a positive number coming from the backend (e.g. 14000 ==
// $140.00). We render it with a leading minus so it reads as a deduction,
// matching the POS draft footer convention ("Descuentos -$140.00").
// UX audit 4.4: the typographic minus (U+2212), as in the POS.
const discountLabel = computed(() => `\u2212${formatCentsMXN(props.discountCents)}`)

// An outstanding balance is pending, not wrong: warning ink. A settled one
// reads as success.
const debtClass = computed(() =>
  props.debtCents > 0 ? 'text-(--hf-warning)' : 'text-(--hf-success)',
)

const showChangeRow = computed(() => props.changeDueCents > 0)
// ENVIOS-09: an order's total also carries the shipping charge (shipping + insurance); without its
// row the figures did not add up. Derived from the totals, so a counter sale shows nothing.
const shippingCents = computed(() =>
  Math.max(0, props.totalCents - (props.subtotalCents - props.discountCents)),
)
</script>

<template>
  <!-- T6c: a key/value list (muted label left, tabular figure right) inside the
       shared section card; hairlines separate the subtotal, total and payment groups. -->
  <HfSectionCard title="Totales">
    <dl class="grid gap-2 text-sm">
      <div class="flex items-center justify-between gap-4">
        <dt class="text-(--hf-muted)">Subtotal</dt>
        <dd class="hf-figure text-(--hf-ink)" data-testid="totals-subtotal-value">
          {{ formatCentsMXN(subtotalCents) }}
        </dd>
      </div>
      <div
        v-if="discountCents > 0"
        data-testid="totals-discount-row"
        class="flex items-center justify-between gap-4"
      >
        <dt class="text-(--hf-muted)">Descuentos</dt>
        <dd class="hf-figure text-(--hf-ink)" data-testid="totals-discount-value">{{ discountLabel }}</dd>
      </div>

      <div
        v-if="shippingCents > 0"
        data-testid="totals-shipping-row"
        class="flex items-center justify-between gap-4"
      >
        <dt class="text-(--hf-muted)">Envío</dt>
        <dd class="hf-figure text-(--hf-ink)">{{ formatCentsMXN(shippingCents) }}</dd>
      </div>

      <div class="flex items-center justify-between gap-4 border-y border-(--hf-border) py-3">
        <dt class="font-semibold text-(--hf-heading)">Total</dt>
        <dd class="hf-figure text-2xl font-semibold text-(--hf-heading)" data-testid="totals-total-value">
          {{ formatCentsMXN(totalCents) }}
        </dd>
      </div>

      <div class="flex items-center justify-between gap-4" data-testid="totals-paid-row">
        <dt class="text-(--hf-muted)">Pagado</dt>
        <dd class="hf-figure text-(--hf-ink)">{{ formatCentsMXN(paidCents) }}</dd>
      </div>
      <div class="flex items-center justify-between gap-4" data-testid="totals-debt-row">
        <dt class="text-(--hf-muted)">Deuda</dt>
        <dd class="hf-figure">
          <span :class="debtClass" class="font-semibold">
            {{ formatCentsMXN(debtCents) }}
          </span>
        </dd>
      </div>
      <p v-if="dueDateText" class="text-right text-[13px] text-(--hf-muted)" data-testid="totals-due-date">
        {{ dueDateText }}
      </p>
      <div
        v-if="showChangeRow"
        class="flex items-center justify-between gap-4"
        data-testid="totals-change-row"
      >
        <dt class="text-(--hf-muted)">Cambio</dt>
        <dd class="hf-figure text-(--hf-ink)">{{ formatCentsMXN(changeDueCents) }}</dd>
      </div>
    </dl>
  </HfSectionCard>
</template>
