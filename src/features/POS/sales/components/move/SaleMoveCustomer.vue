<script setup lang="ts">
/**
 * ODD move-sale T2 (doc 79 §3, §11; doc 76 §5.1; boards 02-b and 04 «Cliente»): the sale's customer in
 * the destination — linked there (said), not linked (copy, link with one of the duplicate-check
 * candidates with their reason, or no customer; never chosen for the person) or no customer.
 */
import { computed } from 'vue'
import StatusBadge from '@/core/shared/components/StatusBadge.vue'
import { HfRadioCards, type HfRadioCardItem } from '@/core/shared/components/selection'
import { matchReason } from '@/features/POS/customers/utils/linkedCustomers'
import { branchShortName } from '../../utils/saleMove.utils'
import type { SaleMoveCustomer, SaleMoveCustomerChoice } from '../../interfaces/sale-move.types'

const props = defineProps<{
  /** T3: a 409 CONFLICT said this part changed since the preview the person reviewed. */
  changed?: boolean
  customer: SaleMoveCustomer
  choice: SaleMoveCustomerChoice | null
  originName: string | null
  targetName: string | null
}>()

const emit = defineEmits<{ choose: [choice: SaleMoveCustomerChoice] }>()

const short = computed(() => branchShortName(props.targetName))
const full = computed(() => props.targetName ?? 'la otra sucursal')
const origin = computed(() => props.originName ?? 'esta sucursal')
const name = computed(() => props.customer.name ?? 'El cliente')
const linkable = computed(() => props.customer.candidates.filter((candidate) => candidate.customerId !== null && candidate.linkable))

const options = computed<HfRadioCardItem[]>(() => {
  const items: HfRadioCardItem[] = []
  const has = (option: string) => props.customer.options.includes(option as never)
  if (has('LINK_EXISTING'))
    items.push({
      value: 'LINK_EXISTING',
      label: `Es el mismo que uno de ${short.value}`,
      description:
        linkable.value.length === 1
          ? `1 parecido por teléfono o correo: ${linkable.value[0]!.customerName}.`
          : `${linkable.value.length} parecidos por teléfono o correo.`,
    })
  if (has('COPY'))
    items.push({
      value: 'COPY',
      label: `Crear copia en ${short.value}`,
      description: `Crea a ${name.value} en ${short.value}, vinculado con el de ${branchShortName(origin.value)}, sin mascotas. Saldos y crédito nunca se copian.${
        props.customer.candidates.length > 0 ? ' Los parecidos quedan como «es otro cliente».' : ''
      }`,
    })
  if (has('NO_CUSTOMER'))
    items.push({
      value: 'NO_CUSTOMER',
      label: 'Mover sin cliente',
      description: `La venta de ${short.value} queda sin cliente. En ${branchShortName(origin.value)} conserva a ${name.value} en la venta movida.`,
    })
  return items
})

const candidateItems = computed<HfRadioCardItem[]>(() =>
  props.customer.candidates.map((candidate, index) => ({
    value: candidate.customerId ?? `hidden-${index}`,
    label: candidate.customerName,
    description: matchReason(candidate),
    preview:
      candidate.customerId === null
        ? `No puedes ver este cliente en ${short.value}.`
        : !candidate.linkable
          ? 'Ya está vinculado con otro cliente de esa sucursal.'
          : undefined,
    disabled: candidate.customerId === null || !candidate.linkable,
  })),
)

function chooseMode(mode: string) {
  if (mode === 'LINK_EXISTING') {
    const only = linkable.value.length === 1 ? linkable.value[0]! : null
    const keep = props.choice?.mode === 'LINK_EXISTING' ? props.choice : null
    emit('choose', keep ?? { mode: 'LINK_EXISTING', targetCustomerId: only?.customerId ?? null, matchToken: only?.matchToken ?? null })
  } else if (mode === 'COPY' || mode === 'NO_CUSTOMER') {
    emit('choose', { mode, targetCustomerId: null, matchToken: null })
  }
}

function chooseCandidate(customerId: string) {
  const candidate = props.customer.candidates.find((item) => item.customerId === customerId && item.linkable)
  if (candidate) emit('choose', { mode: 'LINK_EXISTING', targetCustomerId: candidate.customerId, matchToken: candidate.matchToken })
}
</script>

<template>
  <section id="sale-move-customer" class="sale-move-sec" aria-labelledby="sale-move-customer-title" data-testid="sale-move-customer">
    <div class="sale-move-sech">
      <span class="sale-move-secnum" aria-hidden="true">3</span>
      <h3 id="sale-move-customer-title">Cliente</h3>
      <StatusBadge v-if="changed" label="Cambió" tone="warning" aria-prefix="Sección:" data-testid="sale-move-changed" />
    </div>

    <div v-if="customer.status === 'NONE'" class="sale-move-pnl">
      <span class="grow">Venta sin cliente: en {{ short }} también queda sin cliente.</span>
    </div>

    <div v-else-if="customer.status === 'LINKED'" class="sale-move-pnl">
      <span class="grow">
        <b>{{ name }}</b><br>
        <span class="text-(--hf-muted)">Mismo cliente que en {{ origin }}. La venta queda en su historial de {{ short }}.</span>
      </span>
      <StatusBadge :label="`Vinculado en ${short}`" tone="success" aria-prefix="Cliente:" />
    </div>

    <template v-else>
      <p class="sale-move-d"><b class="text-(--hf-heading)">{{ name }}</b> no está vinculado en {{ full }}.</p>
      <HfRadioCards
        :items="options"
        :model-value="choice?.mode ?? null"
        :label="`Qué hacer con el cliente en ${short}`"
        selected-label=""
        @update:model-value="chooseMode"
      />
      <template v-if="choice?.mode === 'LINK_EXISTING'">
        <HfRadioCards
          :items="candidateItems"
          :model-value="choice.targetCustomerId"
          :label="`Cliente de ${short} con quien vincular`"
          selected-label=""
          @update:model-value="chooseCandidate"
        />
        <p class="sale-move-hint">Quedan vinculados: en las dos sucursales es el mismo cliente.</p>
      </template>
      <p v-else-if="!customer.options.includes('LINK_EXISTING') && customer.candidates.length > 0" class="sale-move-hint">
        Hay {{ customer.candidates.length === 1 ? 'un parecido' : `${customer.candidates.length} parecidos` }} en {{ short }} que no puedes vincular desde aquí.
      </p>
    </template>
  </section>
</template>
