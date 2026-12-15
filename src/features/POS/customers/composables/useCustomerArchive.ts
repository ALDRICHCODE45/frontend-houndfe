/**
 * «Archivar» / «Restaurar» a customer (audit handoff 49 §1.2, owner decision D14): the way out when
 * a customer cannot be deleted because they owe money. `POST /customers/:id/archive|restore` need
 * update:Customer, take no body and are idempotent; both answer the customer detail.
 *
 * Archiving hides the customer from the customers list (unless «Archivados» asks) and from the POS
 * pickers; sales, debt, pets and addresses are not touched. The detail cache takes the answer as is,
 * and the customers list key (listing + pickers) is refreshed by prefix.
 */
import { computed } from 'vue'
import { useMutation, useQueryClient } from '@tanstack/vue-query'
import { customerQueryKeys } from '@/core/shared/constants/query-keys'
import { readApiErrorEnvelope } from '@/core/shared/utils/api-error-envelope'
import { readCustomerMoved } from '@/features/POS/sales/utils/customerMovedError'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import { customerApi } from '../api/customer.api'
import type { CustomerDetail } from '../interfaces/customer.types'

declare const useToast: () => {
  add: (options: {
    title: string
    description?: string
    color?: 'success' | 'error' | 'warning' | 'primary' | 'neutral'
  }) => void
}

export interface CustomerToArchive {
  id: string
  fullName: string
}

type ArchiveKind = 'archive' | 'restore'

const VERB: Record<ArchiveKind, string> = { archive: 'archivar', restore: 'restaurar' }

/** Spanish reason of a failed archive/restore, by status — never the server message. */
export function customerArchiveErrorMessage(error: unknown, kind: ArchiveKind): string {
  // ODD move-user-customer T4 (doc 80 §4.4): a moved customer is restored nowhere but worked there.
  const moved = kind === 'restore' ? readCustomerMoved(error) : null
  if (moved) return `Este cliente se movió a ${moved.branchName ?? 'otra sucursal'}: no se restaura aquí. Trabaja con su ficha de allá.`
  const { status } = readApiErrorEnvelope(error)
  if (status === 403) return `Tu rol no puede ${VERB[kind]} clientes. Pide acceso a quien administra tu cuenta.`
  if (status === 404) return 'El cliente ya no existe o es de otra sucursal.'
  return 'Puede ser un problema temporal de conexión. Reintenta en unos segundos.'
}

export function customerArchivedDescription(fullName: string): string {
  return `${fullName} ya no aparece en la lista de clientes ni al vender. Su deuda, sus ventas y sus mascotas se conservan; lo encuentras con el filtro «Archivados».`
}

export function customerRestoredDescription(fullName: string): string {
  return `${fullName} vuelve a aparecer en la lista de clientes y al vender.`
}

export function useCustomerArchive(
  options: { onDone?: (kind: ArchiveKind, customer: CustomerDetail) => void } = {},
) {
  const queryClient = useQueryClient()
  const toast = useToast()
  const authStore = useAuthStore()
  const tenantId = computed(() => authStore.currentTenantId ?? '')
  const canArchive = computed(() => authStore.userCan('update', 'Customer'))

  async function settle(kind: ArchiveKind, saved: CustomerDetail) {
    queryClient.setQueryData(customerQueryKeys.detail(tenantId.value, saved.id), saved)
    options.onDone?.(kind, saved)
    await queryClient.invalidateQueries({ queryKey: customerQueryKeys.paginated(tenantId.value) })
  }

  const archiveMutation = useMutation({
    mutationFn: (customer: CustomerToArchive) => customerApi.archive(customer.id),
    onSuccess: async (saved: CustomerDetail, customer: CustomerToArchive) => {
      toast.add({ title: 'Cliente archivado', description: customerArchivedDescription(customer.fullName), color: 'success' })
      await settle('archive', saved)
    },
    onError: (error) => {
      toast.add({
        title: 'No se pudo archivar al cliente',
        description: customerArchiveErrorMessage(error, 'archive'),
        color: 'error',
      })
    },
  })

  const restoreMutation = useMutation({
    mutationFn: (customer: CustomerToArchive) => customerApi.restore(customer.id),
    onSuccess: async (saved: CustomerDetail, customer: CustomerToArchive) => {
      toast.add({ title: 'Cliente restaurado', description: customerRestoredDescription(customer.fullName), color: 'success' })
      await settle('restore', saved)
    },
    onError: (error) => {
      toast.add({
        title: 'No se pudo restaurar al cliente',
        description: customerArchiveErrorMessage(error, 'restore'),
        color: 'error',
      })
    },
  })

  /** Nothing happens without update:Customer. */
  function archive(customer: CustomerToArchive) {
    if (!canArchive.value) return
    archiveMutation.mutate(customer)
  }

  function restore(customer: CustomerToArchive) {
    if (!canArchive.value) return
    restoreMutation.mutate(customer)
  }

  return {
    canArchive,
    archive,
    restore,
    isArchiving: archiveMutation.isPending,
    isRestoring: restoreMutation.isPending,
  }
}
