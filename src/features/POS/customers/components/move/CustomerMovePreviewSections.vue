<script setup lang="ts">
/**
 * ODD move-user-customer T4 (doc 80 §4.2; board 05 caso 1; S5, S11): what the preview says, in
 * numbered sections — ¿Ya existe en Norte? (MOVE with possible duplicates, nothing preselected) ·
 * Qué se copia (MOVE) · Cotizaciones abiertas (pass with a new folio, or stay with the reason) ·
 * Se queda en Centro (sales never move). USE_LINKED says which linked record receives them.
 */
import { computed } from 'vue'
import StatusBadge from '@/core/shared/components/StatusBadge.vue'
import { HfRadioCards, type HfRadioCardItem } from '@/core/shared/components/selection'
import { formatCentsMXN } from '@/features/POS/sales/utils/currency.utils'
import { branchShortName } from '@/features/POS/sales/utils/saleMove.utils'
import type { CustomerMoveMode, CustomerMoveOnDuplicate, CustomerMovePreview } from '../../interfaces/customer-move.types'

const props = defineProps<{
  preview: CustomerMovePreview
  mode: CustomerMoveMode
  duplicate: CustomerMoveOnDuplicate | null
  customerName: string
  originName: string | null
  targetName: string | null
  /** USE_LINKED: the name of the linked record there, when known. */
  linkedName: string | null
  /** Number of the first section (1 is «A dónde y por qué»). */
  start: number
}>()

const emit = defineEmits<{ duplicate: [choice: CustomerMoveOnDuplicate] }>()

const NEW = '__create_new__'
const targetShort = computed(() => branchShortName(props.targetName))
const originShort = computed(() => branchShortName(props.originName))
const matches = computed(() => (props.mode === 'MOVE' ? props.preview.targetMatches : []))
const showCopies = computed(() => props.mode === 'MOVE')

const matchWords = (matchedBy: readonly string[]) =>
  matchedBy.includes('phone') && matchedBy.includes('email') ? 'Mismo teléfono y correo' : matchedBy.includes('email') ? 'Mismo correo' : 'Mismo teléfono'

const duplicateItems = computed<HfRadioCardItem[]>(() => [
  ...matches.value.map((match, index) => ({
    value: match.customerId ?? `hidden-${index}`,
    label: `Usar «${match.name}» de ${targetShort.value}`,
    description: `${matchWords(match.matchedBy)}. No se copia nada: se vincula con este cliente, pasan las cotizaciones y ${originShort.value} queda archivado.`,
    // Phase 3: without read:Customer there the id is not sent, so it cannot be linked.
    ...(match.customerId ? {} : { preview: `No puedes ver los clientes de ${targetShort.value}, así que no puedes usar este.`, disabled: true }),
  })),
  {
    value: NEW,
    label: `Crear uno nuevo en ${targetShort.value}`,
    description: `Es otra persona: se crea ${props.customerName} en ${targetShort.value} con sus datos.`,
  },
])
const duplicateValue = computed(() => {
  if (!props.duplicate) return null
  return props.duplicate.action === 'CREATE_NEW' ? NEW : props.duplicate.customerId
})

function chooseDuplicate(value: string) {
  if (value === NEW) return emit('duplicate', { action: 'CREATE_NEW' })
  // LINK_EXISTING only accepts a readable match of the preview (phase 3).
  if (matches.value.some((match) => match.customerId === value)) emit('duplicate', { action: 'LINK_EXISTING', customerId: value })
}

const copyRows = computed(() => {
  const copies = props.preview.copies
  const rows: string[] = []
  if (copies.data) rows.push('Datos y contacto')
  if (copies.fiscal) rows.push('Datos fiscales')
  if (copies.commercial) rows.push('Lista de precios y crédito (sin saldo)')
  if (copies.notes) rows.push('Notas')
  if (copies.addresses > 0) rows.push(copies.addresses === 1 ? '1 dirección' : `${copies.addresses} direcciones`)
  if (copies.pets > 0) rows.push(copies.pets === 1 ? '1 mascota' : `${copies.pets} mascotas`)
  return rows
})

const movable = computed(() => props.preview.quotations.filter((quote) => quote.movable).length)
const quotationsSummary = computed(() => {
  const total = props.preview.quotations.length
  if (total === 0) return ''
  return movable.value === total ? (total === 1 ? `Pasa a ${targetShort.value}` : `Las ${total} pasan a ${targetShort.value}`) : `${movable.value} de ${total} pasa${movable.value === 1 ? '' : 'n'} a ${targetShort.value}`
})
const receiver = computed(() => (props.mode === 'USE_LINKED' && props.linkedName ? `a «${props.linkedName}» de ${targetShort.value}` : `a ${targetShort.value}`))

/** The server's sentence without its closing period, so it reads «…en Norte, así que…» (live 2026-12-15). */
function stayReason(message: string | null | undefined): string {
  return (message ?? `Tiene un producto que no está vinculado en ${targetShort.value}`).trim().replace(/[.。]+$/, '')
}

const stays = computed(() => {
  const counts = props.preview.staysInOrigin
  const plural = (count: number, one: string, many: string) => (count === 1 ? `1 ${one}` : `${count} ${many}`)
  const rows = [
    counts.sales > 0 ? plural(counts.sales, 'venta y sus cobros', 'ventas y sus cobros') : null,
    counts.drafts > 0 ? plural(counts.drafts, 'borrador', 'borradores') : null,
    counts.openOrders > 0 ? plural(counts.openOrders, 'pedido por entregar', 'pedidos por entregar') : null,
    counts.backorders > 0 ? plural(counts.backorders, 'pendiente de surtir', 'pendientes de surtir') : null,
    counts.chatbotRequests > 0 ? plural(counts.chatbotRequests, 'solicitud del bot', 'solicitudes del bot') : null,
  ].filter((row): row is string => row !== null)
  // Never «0 ventas»: only what really stays, or one line saying there is nothing.
  return rows.length > 0 ? rows : ['Sin ventas, borradores ni pedidos']
})

/** A warning in words; the server's own sentence first (doc 80 §4.2 OPEN_DRAFTS_STAY). */
function warningText(warning: { code: string; message: string | null }): string {
  if (warning.message) return warning.message
  if (warning.code === 'OPEN_DRAFTS_STAY') {
    const drafts = props.preview.staysInOrigin.drafts
    return `${drafts === 1 ? '1 borrador' : `${drafts} borradores`} de ${props.customerName} se ${drafts === 1 ? 'queda' : 'quedan'} en ${originShort.value}: termínalo${drafts === 1 ? '' : 's'} o descártalo${drafts === 1 ? '' : 's'} allá.`
  }
  return `Algo se queda pendiente en ${originShort.value}.`
}

const numbers = computed(() => {
  let next = props.start
  return {
    duplicate: matches.value.length > 0 ? next++ : 0,
    copies: showCopies.value ? next++ : 0,
    quotations: next++,
    stays: next++,
  }
})
</script>

<template>
  <!-- USE_LINKED (S11 «Pasar las cotizaciones a esa copia y archivar»): nothing is created. -->
  <section v-if="mode === 'USE_LINKED'" class="sale-move-sec" data-testid="customer-move-use-linked">
    <div class="sale-move-notice" data-tone="info" role="status">
      <UIcon name="i-lucide-link" class="size-4" aria-hidden="true" />
      <span>
        <b>Ya tiene su ficha vinculada en {{ targetName ?? 'la otra sucursal' }}</b>
        {{ linkedName ? `«${linkedName}». ` : '' }}No se crea nada: sus cotizaciones abiertas pasan a esa ficha y aquí queda archivado.
      </span>
    </div>
  </section>

  <section v-if="matches.length > 0" id="customer-move-duplicate" class="sale-move-sec" aria-labelledby="customer-move-duplicate-title" data-testid="customer-move-duplicate">
    <div class="sale-move-sech">
      <span class="sale-move-secnum" aria-hidden="true">{{ numbers.duplicate }}</span>
      <h3 id="customer-move-duplicate-title">¿Ya existe en {{ targetShort }}?</h3>
      <StatusBadge v-if="!duplicate" label="Falta elegir" tone="warning" aria-prefix="Sección:" />
    </div>
    <p class="sale-move-d">
      Encontramos {{ matches.length === 1 ? 'un cliente' : `${matches.length} clientes` }} en {{ targetShort }} con el mismo teléfono o correo. Elige si es otra persona o la misma.
    </p>
    <HfRadioCards
      :items="duplicateItems"
      :model-value="duplicateValue"
      :label="`¿${customerName} ya existe en ${targetShort}?`"
      selected-label=""
      @update:model-value="chooseDuplicate"
    />
    <!-- Phase 3: onDuplicate is required with matches; the disabled «Mover» points here. -->
    <p v-if="!duplicate" id="customer-move-duplicate-hint" class="sale-move-hint">Elige una opción para poder mover a {{ targetShort }}.</p>
  </section>

  <section v-if="showCopies" class="sale-move-sec" aria-labelledby="customer-move-copies-title" data-testid="customer-move-copies">
    <div class="sale-move-sech">
      <span class="sale-move-secnum" aria-hidden="true">{{ numbers.copies }}</span>
      <h3 id="customer-move-copies-title">Qué se copia a {{ targetShort }}</h3>
    </div>
    <p v-if="matches.length > 0" class="sale-move-hint">Si eliges crear uno nuevo. Con «Usar este» no se copia nada.</p>
    <ul v-if="copyRows.length > 0" class="customer-move-copies">
      <li v-for="row in copyRows" :key="row"><UIcon name="i-lucide-check" class="size-4" aria-hidden="true" />{{ row }}</li>
    </ul>
    <p v-else class="sale-move-hint">Solo su nombre: no tiene más datos que copiar.</p>
  </section>

  <section class="sale-move-sec" aria-labelledby="customer-move-quotes-title" data-testid="customer-move-quotations">
    <div class="sale-move-sech">
      <span class="sale-move-secnum" aria-hidden="true">{{ numbers.quotations }}</span>
      <h3 id="customer-move-quotes-title">Cotizaciones abiertas</h3>
      <span v-if="quotationsSummary" class="sale-move-count">{{ quotationsSummary }}</span>
    </div>
    <p v-if="preview.quotations.length === 0" class="sale-move-d">No tiene cotizaciones en borrador ni enviadas.</p>
    <ul v-else class="customer-move-quotes">
      <li v-for="quote in preview.quotations" :key="quote.id" :data-movable="quote.movable ? 'true' : 'false'">
        <span class="min-w-0">
          <span class="sale-move-nm">{{ quote.folio ?? 'Cotización' }} <span class="text-(--hf-muted) font-normal">{{ quote.status === 'SENT' ? 'Enviada' : 'Borrador' }}</span></span>
          <span class="sale-move-sub">
            <template v-if="quote.movable">Pasa {{ receiver }} con folio nuevo de allá, mismas líneas y precios. Aquí queda cancelada con «Movida a {{ targetShort }}».</template>
            <template v-else>{{ stayReason(quote.reason?.message) }}, así que esta se queda en {{ originShort }} a nombre del cliente archivado.</template>
          </span>
        </span>
        <span class="customer-move-quote-end">
          <span class="hf-figure">{{ formatCentsMXN(quote.totalCents) }}</span>
          <StatusBadge :label="quote.movable ? `Pasa a ${targetShort}` : 'Se queda'" :tone="quote.movable ? 'info' : 'warning'" aria-prefix="Cotización:" />
        </span>
      </li>
    </ul>
    <p v-if="movable < preview.quotations.length" class="sale-move-hint">
      Para que pase, vincula ese producto con uno de {{ targetShort }} y vuelve a revisar.
    </p>
  </section>

  <section class="sale-move-sec" aria-labelledby="customer-move-stays-title" data-testid="customer-move-stays">
    <div class="sale-move-sech">
      <span class="sale-move-secnum" aria-hidden="true">{{ numbers.stays }}</span>
      <h3 id="customer-move-stays-title">Se queda en {{ originShort }}</h3>
    </div>
    <p class="sale-move-d">
      Sus ventas nunca se mueven: su folio, su caja y su stock son de {{ originShort }}. Desde su ficha de {{ targetShort }} se ven en «Ventas en {{ originShort }}», solo lectura.
    </p>
    <ul class="customer-move-copies" data-tone="neutral">
      <li v-for="row in stays" :key="row"><UIcon name="i-lucide-lock" class="size-4" aria-hidden="true" />{{ row }}</li>
    </ul>
    <p v-for="warning in preview.warnings" :key="warning.code" class="sale-move-hint sale-move-hint--warn">
      <UIcon name="i-lucide-triangle-alert" class="size-3.5" aria-hidden="true" />
      <span>{{ warningText(warning) }}</span>
    </p>
  </section>
</template>
