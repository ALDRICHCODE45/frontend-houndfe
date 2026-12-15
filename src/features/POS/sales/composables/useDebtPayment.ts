import { isSaleMovedError, SALE_MOVED_TEXT, SALE_MOVED_TITLE } from '../utils/saleMoveTrail.utils'
import { normalizeApiError } from '@/core/shared/utils/error.utils'
import { computed, ref } from 'vue'
import { useMutation, useQueryClient } from '@tanstack/vue-query'
import type { AxiosError } from 'axios'
import { saleApi } from '../api/sale.api'
import { analyticsQueryKeys, interBranchQueryKeys, saleQueryKeys } from '@/core/shared/constants/query-keys'
import { useSafeTenantId } from '@/features/auth/composables/useSafeTenantId'
import type {
  DebtPaymentDomainErrorCode,
  DebtPaymentPayload,
  DebtPaymentResponse,
} from '../interfaces/sale.types'
import { SALE_PAYMENT_STATUS } from '../constants/sale.constants' // sdd/magic-string-constants slice 3
import { getSalePaymentErrorAction } from '../utils/salePaymentErrors.utils'
import { applyCatalogChargeErrorAction } from '../utils/paymentMethodChargeErrors.utils' // sdd custom-payment-methods S5A
import { readStoreCreditError, type StoreCreditError } from '@/core/shared/payments/storeCredit'
import { refreshStoreCreditReadings, usesStoreCredit } from '@/features/POS/customers/utils/storeCreditReadings'
import {
  readLinkedStoreCreditError,
  storeCreditPartLabel,
  usesOtherBranchStoreCredit,
  type LinkedStoreCreditError,
  type StoreCreditSource,
} from '@/core/shared/components/payments/linkedStoreCredit'

// useToast is auto-imported by @nuxt/ui/vite plugin (unplugin-auto-import).
// In tests, stub via vi.stubGlobal('useToast', () => ({ add: mockFn })).
declare const useToast: () => {
  add: (options: {
    title: string
    description?: string
    color?: 'success' | 'error' | 'warning' | 'primary' | 'neutral'
  }) => void
}

interface DomainErrorResponse {
  error?: string
  message?: string
}

interface DebtPaymentMutationInput {
  payload: DebtPaymentPayload
  idempotencyKey: string
}

const CLOSE_CODES: ReadonlySet<string> = new Set([
  'NO_OUTSTANDING_DEBT',
  'SALE_NOT_CONFIRMABLE_FOR_PAYMENT',
  'SALE_NOT_FOUND',
])

const REFETCH_DETAIL_CODES: ReadonlySet<string> = new Set([
  'PAYMENT_EXCEEDS_DEBT',
  'NO_OUTSTANDING_DEBT',
  'SALE_NOT_CONFIRMABLE_FOR_PAYMENT',
])

const INVALIDATE_LIST_CODES: ReadonlySet<string> = new Set(['SALE_NOT_FOUND'])

export interface UseDebtPaymentOptions {
  /** The sale's customer, whose store-credit readings refresh after paying with it. */
  customerId?: () => string | null | undefined
  /**
   * linked-customers T3b (handoff 76 §9.7): the sheet's store-credit sources (`null` without
   * `linkedStoreCredit`). With them the linked refusals are read in words and a success names each part.
   */
  linkedSources?: () => readonly StoreCreditSource[] | null | undefined
}

/** «Saldo a favor · Sucursal Norte $170.00 · Saldo a favor · Sucursal Centro $130.00» of an abono. */
function storeCreditPartsText(payload: DebtPaymentPayload, sources: readonly StoreCreditSource[]): string {
  const nameOf = (tenantId: string | undefined) =>
    sources.find((source) => (tenantId ? source.tenantId === tenantId : source.current))?.name ??
    (tenantId ? 'otra sucursal' : 'esta sucursal')
  return payload.payments
    .filter((payment) => payment.method === 'store_credit')
    .map((payment) => storeCreditPartLabel(nameOf(payment.sourceTenantId), payment.amountCents))
    .join(' · ')
}

export function useDebtPayment(saleId: string, options: UseDebtPaymentOptions = {}) {
  const tenantId = useSafeTenantId()
  const queryClient = useQueryClient()
  const toast = useToast()

  // sdd custom-payment-methods S5A (design §8.3 / REQ-CAT-007..009): the
  // clear-selection signal handed to DebtPaymentModal. Incremented in the
  // catalog-error branch of onError; the modal's watch drops every entry
  // carrying a `paymentMethodId` (custom tiles).
  const catalogClearSignal = ref(0)

  const externalErrorCode = ref<DebtPaymentDomainErrorCode | null>(null)
  const shouldClose = ref(false)
  /**
   * bot-cancellations-refunds T11 (doc 74 «Diferencias (T4)» 5): the store-credit refusal of the last
   * attempt (STORE_CREDIT_INSUFFICIENT {availableCents}, STORE_CREDIT_CUSTOMER_REQUIRED,
   * PAYMENT_METHOD_NOT_SUPPORTED). The sheet shows it in place; nothing was written.
   */
  const storeCreditError = ref<StoreCreditError | null>(null)
  /**
   * linked-customers T3b (§9.7): the linked store-credit refusal of the last attempt, in words
   * (STORE_CREDIT_INSUFFICIENT {tenantId, availableCents}, CONCURRENT_UPDATE_CONFLICT, the source
   * refusals). Nothing was written and nothing is re-sent: the cashier adjusts and confirms again.
   */
  const linkedStoreCreditError = ref<LinkedStoreCreditError | null>(null)

  const mutation = useMutation({
    mutationFn: async (input: DebtPaymentMutationInput) => {
      return await saleApi.registerDebtPayment(saleId, input.payload, input.idempotencyKey)
    },
    onSuccess: (data: DebtPaymentResponse, input: DebtPaymentMutationInput) => {
      void queryClient.invalidateQueries({ queryKey: saleQueryKeys.detail(tenantId.value, saleId) })
      // T11 verify finding 1: store credit was spent; the customer's balance and movements changed.
      if (usesStoreCredit(input.payload.payments) || typeof data.storeCreditAppliedCents === 'number') {
        refreshStoreCreditReadings(queryClient, tenantId.value, options.customerId?.(), data.storeCreditBalanceCents)
      }
      void queryClient.invalidateQueries({ queryKey: saleQueryKeys.confirmed(tenantId.value) })
      // ODD branch-sales-summary A4: a registered debt payment changes the
      // branch totals for every date range. Tenant-scoped prefix only.
      void queryClient.invalidateQueries({
        queryKey: analyticsQueryKeys.salesSummaryPrefix(tenantId.value),
      })

      const title =
        data.paymentStatus === SALE_PAYMENT_STATUS.PAID ? 'Venta pagada' : 'Pago parcial registrado'
      // §9.7: store credit of another branch was used — say each part, and refresh that branch's
      // customer readings and the inter-branch account («Centro le debe a Norte»).
      const otherBranches =
        (data.storeCreditSources?.length ?? 0) > 0 || usesOtherBranchStoreCredit(input.payload.payments)
      if (otherBranches) {
        void queryClient.invalidateQueries({ queryKey: ['customers'] })
        void queryClient.invalidateQueries({ queryKey: interBranchQueryKeys.all(tenantId.value) })
        toast.add({ title, description: storeCreditPartsText(input.payload, options.linkedSources?.() ?? []), color: 'success' })
        return
      }
      toast.add({ title, color: 'success' })
    },
    onError: (error: AxiosError<DomainErrorResponse>) => {
      // sdd custom-payment-methods S5A (REQ-CAT-011): catalog charge errors
      // resolve FIRST — clear/refetch/toast per design §8.2 — and short-circuit
      // BEFORE the legacy getSalePaymentErrorAction path.
      if (
        applyCatalogChargeErrorAction(error, { queryClient, tenantId, toast, catalogClearSignal })
          .handled
      ) {
        return
      }

      const sources = options.linkedSources?.()
      const linkedRefusal = sources ? readLinkedStoreCreditError(error, sources) : null
      if (linkedRefusal) {
        linkedStoreCreditError.value = linkedRefusal
        shouldClose.value = false
        // Fresh per-branch balances (the sale detail carries the customer's linkedStoreCredit).
        void queryClient.invalidateQueries({ queryKey: saleQueryKeys.detail(tenantId.value, saleId) })
        return
      }

      const storeCredit = readStoreCreditError(error)
      if (storeCredit) {
        storeCreditError.value = storeCredit
        shouldClose.value = false
        // The balance or the customer changed under the sheet: re-read the sale.
        void queryClient.invalidateQueries({ queryKey: saleQueryKeys.detail(tenantId.value, saleId) })
        return
      }

      const code = error.response?.data?.error

      // ODD move-sale T3 (doc 79 §11): the sale was moved meanwhile; close, say it, re-read it.
      if (isSaleMovedError(error)) {
        shouldClose.value = true
        void queryClient.invalidateQueries({ queryKey: saleQueryKeys.detail(tenantId.value, saleId) })
        toast.add({ title: SALE_MOVED_TITLE, description: SALE_MOVED_TEXT, color: 'warning' })
        return
      }

      if (code && REFETCH_DETAIL_CODES.has(code)) {
        void queryClient.invalidateQueries({
          queryKey: saleQueryKeys.detail(tenantId.value, saleId),
        })
      }

      if (code && INVALIDATE_LIST_CODES.has(code)) {
        void queryClient.invalidateQueries({ queryKey: saleQueryKeys.confirmed(tenantId.value) })
      }

      if (code === 'PAYMENT_EXCEEDS_DEBT') {
        externalErrorCode.value = code
        shouldClose.value = false
        return
      }

      if (code && CLOSE_CODES.has(code)) {
        shouldClose.value = true
      }

      if (code) {
        const action = getSalePaymentErrorAction(
          code as Parameters<typeof getSalePaymentErrorAction>[0],
        )
        // S5A TRIANGULATE: an unknown code yields undefined here (the map is
        // total over ChargeDomainErrorCode only) — fall through to the generic
        // toast instead of crashing on action.message.
        if (action) {
          toast.add({ title: action.message, color: 'error' })
          return
        }
      }

      toast.add({
        title: 'No pudimos registrar el pago',
        // §3.1: an English server message reaches the cashier in Spanish.
        description: normalizeApiError(error, 'Reintenta en unos segundos.').message,
        color: 'error',
      })
    },
  })

  function resetError() {
    externalErrorCode.value = null
    shouldClose.value = false
    storeCreditError.value = null
    linkedStoreCreditError.value = null
  }

  async function submitSafe(
    input: DebtPaymentMutationInput,
  ): Promise<DebtPaymentResponse | undefined> {
    try {
      return await mutation.mutateAsync(input)
    } catch {
      // Error already handled by onError — swallow rejection so callers don't need try/catch
      return undefined
    }
  }

  return {
    submit: mutation.mutateAsync,
    submitSafe,
    isSubmitting: computed(() => mutation.isPending.value),
    externalErrorCode,
    shouldClose,
    resetError,
    storeCreditError,
    linkedStoreCreditError,
    // sdd custom-payment-methods S5A (design §8.3): consumed by
    // DebtPaymentModal's watch to drop custom entries after a catalog error.
    catalogClearSignal,
  }
}
