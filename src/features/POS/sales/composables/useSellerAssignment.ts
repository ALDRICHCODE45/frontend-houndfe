import { computed, ref, toValue } from 'vue'
import type { MaybeRefOrGetter } from 'vue'
import { useMutation, useQueryClient } from '@tanstack/vue-query'
import type { AxiosError } from 'axios'
import { saleApi } from '../api/sale.api'
import { saleQueryKeys } from '@/core/shared/constants/query-keys'
import { useSafeTenantId } from '@/features/auth/composables/useSafeTenantId'
import { SellerAssignmentError } from '../interfaces/sale.types'
import type { SellerAssignmentErrorCode } from '../interfaces/sale.types'

interface DomainErrorResponse {
  error?: string
}

const KNOWN_CODES: SellerAssignmentErrorCode[] = [
  'SELLER_NOT_FOUND',
  'SALE_NOT_FOUND',
  'SALE_UPDATE_FORBIDDEN',
  'SALE_CANCELED',
  // ODD move-sale T3 (doc 79 §11): a MOVED sale is read-only.
  'SALE_MOVED',
]

function parseSellerError(error: unknown): SellerAssignmentError | null {
  if (error instanceof SellerAssignmentError) {
    return error
  }
  const code = (error as AxiosError<DomainErrorResponse>)?.response?.data?.error
  if (code && KNOWN_CODES.includes(code as SellerAssignmentErrorCode)) {
    return new SellerAssignmentError(code as SellerAssignmentErrorCode)
  }
  return null
}

export function useSellerAssignment(saleId: MaybeRefOrGetter<string>) {
  const queryClient = useQueryClient()
  const tenantId = useSafeTenantId()
  const lastError = ref<SellerAssignmentError | null>(null)

  const invalidateDetail = async () => {
    await queryClient.invalidateQueries({
      queryKey: saleQueryKeys.detail(tenantId.value, toValue(saleId)),
    })
  }

  // The sale was cancelled meanwhile: reload it so the detail shows it read-only.
  const refreshIfCanceled = async () => {
    if (lastError.value?.code === 'SALE_CANCELED' || lastError.value?.code === 'SALE_MOVED') await invalidateDetail()
  }

  const assignSellerMutation = useMutation({
    mutationFn: async (sellerUserId: string) => {
      try {
        return await saleApi.assignSeller(toValue(saleId), { sellerUserId })
      } catch (error) {
        throw parseSellerError(error) ?? error
      }
    },
    onSuccess: async () => {
      lastError.value = null
      await invalidateDetail()
    },
    onError: async (error) => {
      lastError.value = parseSellerError(error)
      await refreshIfCanceled()
    },
  })

  const unassignSellerMutation = useMutation({
    mutationFn: async () => {
      try {
        await saleApi.unassignSeller(toValue(saleId))
      } catch (error) {
        throw parseSellerError(error) ?? error
      }
    },
    onSuccess: async () => {
      lastError.value = null
      await invalidateDetail()
    },
    onError: async (error) => {
      lastError.value = parseSellerError(error)
      await refreshIfCanceled()
    },
  })

  return {
    assignSeller: (sellerUserId: string) => assignSellerMutation.mutateAsync(sellerUserId),
    unassignSeller: () => unassignSellerMutation.mutateAsync(),
    isPending: computed(
      () => assignSellerMutation.isPending.value || unassignSellerMutation.isPending.value,
    ),
    lastError: computed(() => lastError.value),
  }
}
