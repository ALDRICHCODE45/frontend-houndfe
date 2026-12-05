/**
 * «Eliminar…» of a customer (customers-module T4): the confirmation, `DELETE /customers/:id`, its
 * toasts and the S10 backorders refusal. Moved out of CustomersView so the customer page reuses it;
 * `onDeleted` lets the page go back to the list.
 *
 * Audit CLIENTES-01 / D14: while the customer owes money (`openDebtCents > 0`, known to readers of
 * sales) the dialog refuses instead of asking, so the debt keeps an owner; `blockedAction` offers
 * the next step (collect, or open the customer). «Archivar» needs a backend endpoint that does not
 * exist yet. CLIENTES-12: a proper title and what the delete does.
 */
import { computed, ref } from 'vue'
import { useMutation, useQueryClient } from '@tanstack/vue-query'
import { customerQueryKeys } from '@/core/shared/constants/query-keys'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import { customerApi } from '../api/customer.api'
import { mapCustomerDomainError } from '../utils/customerFormError'
import {
  CUSTOMER_HAS_ACTIVE_BACKORDERS_MESSAGE,
  isCustomerHasActiveBackordersError,
} from '../utils/customerDeleteError'
import type { Customer } from '../interfaces/customer.types'

declare const useToast: () => {
  add: (options: {
    title: string
    description?: string
    color?: 'success' | 'error' | 'warning' | 'primary' | 'neutral'
  }) => void
}

/** The customer to delete; `openDebtCents` is absent when the user cannot read sales. */
export type CustomerToDelete = Pick<Customer, 'id' | 'fullName'> & { openDebtCents?: number | null }

/** What the refusal dialog offers instead of deleting (e.g. «Cobrar deuda»). */
export interface CustomerDeleteBlockedAction {
  label: string
  run: (customerId: string) => void
}

interface ConfirmState {
  open: boolean
  blocked: boolean
  title: string
  description: string
  confirmLabel: string
  cancelLabel: string
  confirmColor: 'error' | 'primary'
  onConfirm: () => void
}

export const CUSTOMER_DELETE_TITLE = 'Eliminar cliente'
export const CUSTOMER_DELETE_BLOCKED_TITLE = 'No se puede eliminar al cliente'

export function customerDeleteDescription(fullName: string): string {
  return `¿Eliminar a ${fullName}? Se borran sus datos, direcciones y mascotas. Sus ventas se conservan, pero quedan como «Público en general». No se puede deshacer.`
}

export function customerDeleteBlockedDescription(fullName: string, debtCents: number): string {
  return `${fullName} debe ${formatCentsMXN(debtCents)}. Mientras tenga deuda no se puede eliminar, para que sus ventas y su estado de cuenta sigan a su nombre. Cóbrale la deuda primero.`
}

export function useCustomerDelete(
  options: {
    onDeleted?: (customerId: string) => void
    blockedAction?: () => CustomerDeleteBlockedAction | null
  } = {},
) {
  const queryClient = useQueryClient()
  const toast = useToast()
  const authStore = useAuthStore()
  const tenantId = computed(() => authStore.currentTenantId)
  const canDelete = computed(() => authStore.userCan('delete', 'Customer'))

  const confirmState = ref<ConfirmState>({
    open: false,
    blocked: false,
    title: CUSTOMER_DELETE_TITLE,
    description: '',
    confirmLabel: 'Eliminar',
    cancelLabel: 'Cancelar',
    confirmColor: 'error',
    onConfirm: () => {},
  })

  const deleteMutation = useMutation({
    mutationFn: (customerId: string) => customerApi.remove(customerId),
    onSuccess: async (_, customerId) => {
      toast.add({
        title: 'Cliente eliminado',
        description: 'El cliente fue eliminado correctamente.',
        color: 'success',
      })
      options.onDeleted?.(customerId)

      await queryClient.invalidateQueries({ queryKey: customerQueryKeys.paginated(tenantId.value) })
    },
    onError: (error) => {
      // S10: the customer has a backorder WAITING or RESERVED; say what to do and keep it in the list.
      if (isCustomerHasActiveBackordersError(error)) {
        toast.add({
          title: 'Cliente con pedido por reposición',
          description: CUSTOMER_HAS_ACTIVE_BACKORDERS_MESSAGE,
          color: 'warning',
        })
        return
      }
      const { message } = mapCustomerDomainError(error)
      toast.add({ title: 'Error al eliminar cliente', description: message, color: 'error' })
    },
  })

  /** Asks first (or refuses while there is debt); nothing happens without delete:Customer. */
  function requestDelete(customer: CustomerToDelete) {
    if (!canDelete.value) return
    const debtCents = customer.openDebtCents ?? 0
    if (debtCents > 0) {
      const action = options.blockedAction?.() ?? null
      confirmState.value = {
        open: true,
        blocked: true,
        title: CUSTOMER_DELETE_BLOCKED_TITLE,
        description: customerDeleteBlockedDescription(customer.fullName, debtCents),
        confirmLabel: action?.label ?? 'Entendido',
        cancelLabel: 'Cerrar',
        confirmColor: 'primary',
        onConfirm: () => action?.run(customer.id),
      }
      return
    }
    confirmState.value = {
      open: true,
      blocked: false,
      title: CUSTOMER_DELETE_TITLE,
      description: customerDeleteDescription(customer.fullName),
      confirmLabel: 'Eliminar',
      cancelLabel: 'Cancelar',
      confirmColor: 'error',
      onConfirm: () => deleteMutation.mutate(customer.id),
    }
  }

  function confirm() {
    confirmState.value.onConfirm()
    confirmState.value.open = false
  }

  function setConfirmOpen(open: boolean) {
    confirmState.value.open = open
  }

  return {
    confirmState,
    isDeleting: deleteMutation.isPending,
    requestDelete,
    confirm,
    setConfirmOpen,
  }
}
