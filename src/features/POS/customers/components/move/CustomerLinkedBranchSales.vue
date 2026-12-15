<script setup lang="ts">
/**
 * ODD move-user-customer T4 (doc 80 §4.4; board 07 «Norte · Ventas en Centro»; S5): on the record a
 * customer was moved to, the sales that stayed in the origin, read only and paginated
 * (`GET /customers/:id/linked/:tenantId/sales?cursor=`). Without membership there with read:Sale
 * (403 NOT_A_MEMBER / NO_PERMISSION) it says only the missing access; a 404 (read not live yet) is a calm line (no count, backend 7cef17cf);
 * nothing here can be changed.
 */
import { computed } from 'vue'
import { useInfiniteQuery } from '@tanstack/vue-query'
import EmptyState from '@/core/shared/components/EmptyState.vue'
import { formatShortDateTime } from '@/core/shared/utils/dateTime.utils'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import { formatCentsMXN } from '@/features/POS/sales/utils/currency.utils'
import { branchShortName } from '@/features/POS/sales/utils/saleMove.utils'
import { CustomerMoveRequestError, customerMoveApi } from '../../api/customer-move.api'
import type { LinkedBranchSale } from '../../interfaces/customer-move.types'
import '../../styles/customer-move.css'

const props = defineProps<{
  customerId: string
  tenantId: string
  branchName: string
  /** The move that brought it here (`movedFrom.movedAt`), for «Movido desde Centro · 15 dic». */
  movedAt?: string | null
}>()

const auth = useAuthStore()

const query = useInfiniteQuery({
  queryKey: computed(() => ['customer-linked-sales', auth.currentTenantId ?? '', props.customerId, props.tenantId] as const),
  queryFn: ({ pageParam }) => customerMoveApi.linkedSales(props.customerId, props.tenantId, pageParam),
  initialPageParam: null as string | null,
  getNextPageParam: (last) => last.nextCursor,
  retry: false,
  refetchOnWindowFocus: false,
})

const sales = computed<LinkedBranchSale[]>(() => query.data.value?.pages.flatMap((page) => page.items) ?? [])
const total = computed(() => query.data.value?.pages[0]?.total ?? null)
// Backend 80335f2c: 403 TENANT_INACTIVE is not a missing access; it says the other branch is off.
const inactive = computed(() => query.error.value instanceof CustomerMoveRequestError && query.error.value.status === 403 && query.error.value.code === 'TENANT_INACTIVE')
const forbidden = computed(() => query.error.value instanceof CustomerMoveRequestError && query.error.value.status === 403 && !inactive.value)
// Live 2026-12-15: before backend phase 4 the read answers 404; that is not a connection problem.
const unavailable = computed(() => query.error.value instanceof CustomerMoveRequestError && query.error.value.status === 404 && sales.value.length === 0)
const fromLine = computed(() => ['Movido desde ' + props.branchName, props.movedAt ? formatShortDateTime(props.movedAt) : null].filter(Boolean).join(' · '))

function statusWord(sale: LinkedBranchSale): string {
  if (sale.status === 'CANCELLED' || sale.status === 'CANCELED') return 'Cancelada'
  if (sale.status === 'MOVED') return 'Movida'
  if (sale.paymentStatus === 'PAID') return 'Pagada'
  if (sale.paymentStatus === 'PARTIAL') return 'Pago parcial'
  if (sale.paymentStatus === 'PENDING' || sale.paymentStatus === 'UNPAID') return 'Por cobrar'
  return 'Cobrada'
}
</script>

<template>
  <section class="customer-linked-sales" aria-labelledby="customer-linked-sales-title" data-testid="customer-linked-sales">
    <div class="customer-linked-sales-head">
      <h2 id="customer-linked-sales-title">Ventas en {{ branchName }}</h2>
      <span class="text-[13px] text-(--hf-muted)">
        <template v-if="total !== null">{{ total }} · </template>solo lectura
      </span>
      <p class="w-full text-[13px] text-(--hf-muted)" data-testid="customer-linked-sales-from">
        <UIcon name="i-lucide-arrow-left-right" class="me-1 inline size-3.5 align-[-2px]" aria-hidden="true" />{{ fromLine }}
      </p>
    </div>

    <div v-if="query.isPending.value" class="grid gap-2" aria-busy="true">
      <span class="sr-only" role="status">Cargando las ventas de {{ branchName }}…</span>
      <USkeleton v-for="index in 3" :key="index" class="h-14 w-full !rounded" />
    </div>

    <p v-else-if="inactive" class="text-[13px] text-(--hf-muted)" data-testid="customer-linked-sales-inactive">
      {{ branchName }} está desactivada, así que sus ventas no se pueden ver.
    </p>

    <p v-else-if="forbidden" class="text-[13px] text-(--hf-muted)" data-testid="customer-linked-sales-forbidden">
      Necesitas acceso a ventas de {{ branchShortName(branchName) }}.
    </p>

    <p v-else-if="unavailable" class="text-[13px] text-(--hf-muted)" data-testid="customer-linked-sales-unavailable">
      Todavía no se pueden ver aquí las ventas de {{ branchShortName(branchName) }}.
    </p>

    <EmptyState
      v-else-if="query.isError.value && sales.length === 0"
      kind="error"
      :title="`No pudimos cargar las ventas de ${branchName}`"
      description="Puede ser un problema temporal de conexión."
      action-label="Reintentar"
      @action="query.refetch()"
    />

    <p v-else-if="sales.length === 0" class="text-[13px] text-(--hf-muted)">No tiene ventas en {{ branchName }}.</p>

    <template v-else>
      <ul class="customer-linked-sales-list" :aria-label="`Ventas en ${branchName}`">
        <li v-for="sale in sales" :key="sale.id">
          <span class="min-w-0">
            <span class="customer-linked-sales-name">Venta {{ sale.folio ?? '' }} <span class="font-normal text-(--hf-muted)">de {{ branchName }}</span></span>
            <span class="customer-linked-sales-sub">{{ statusWord(sale) }}{{ sale.at ? ` · ${formatShortDateTime(sale.at)}` : '' }}</span>
          </span>
          <span class="customer-linked-sales-amount">{{ formatCentsMXN(sale.totalCents) }}</span>
        </li>
      </ul>
      <p v-if="query.isError.value" class="text-[13px] text-(--hf-danger)" role="alert">No pudimos cargar más ventas. Intenta de nuevo.</p>
      <UButton
        v-if="query.hasNextPage.value"
        color="neutral"
        variant="outline"
        class="min-h-11 justify-center justify-self-start"
        :loading="query.isFetchingNextPage.value"
        data-testid="customer-linked-sales-more"
        @click="query.fetchNextPage()"
      >
        Cargar más
      </UButton>
    </template>
  </section>
</template>
