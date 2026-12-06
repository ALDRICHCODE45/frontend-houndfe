import type { RowAction } from '@/core/shared/components/RowActionsMenu.vue'
import type {
  PaymentMethodResponse,
  PaymentMethodTableRow,
} from '../interfaces/payment-method.types'

/**
 * payment-method-actions.utils.ts — sdd custom-payment-methods S3A (design §9.2)
 *
 * Pure helpers for:
 *   - Building the deactivate confirm description (REQ-PM-004).
 *   - Building the row actions menu gated on `*:PaymentMethod` permissions
 *     (REQ-PM-005 / REQ-PM-006).
 *
 * No coupling to the employees module or other bounded contexts; this file
 * intentionally avoids reaching into shared auth/i18n helpers.
 */

/**
 * buildPaymentMethodDeactivateDescription — Compose the ConfirmModal copy.
 *
 * Base copy mentions the method `name` + the bot/cobrar impact. Always
 * mentions "ya no aparecerá al cobrar" (REQ-PM-004) so the admin sees the
 * downstream effect at the point of confirmation.
 */
export function buildPaymentMethodDeactivateDescription(
  row: PaymentMethodTableRow,
  _rows: PaymentMethodResponse[],
): string {
  return `¿Desactivar el método "${row.name}"? Ya no aparecerá al cobrar en esta sucursal.`
}

export interface PaymentMethodRowActionContext {
  canUpdate: boolean
  canDelete: boolean
  /** An inactive method is not offered «Desactivar…» again (ADMIN-SISTEMA-07). */
  isActive?: boolean
}

/**
 * buildPaymentMethodPermanentDeleteDescription — ConfirmModal copy for
 * «Eliminar definitivamente…» (ADMIN-SISTEMA-17). States it cannot be undone
 * and that a method already used in sales can only be deactivated.
 */
export function buildPaymentMethodPermanentDeleteDescription(row: PaymentMethodTableRow): string {
  return `Se eliminará «${row.name}» de la lista y esta acción no se puede deshacer. Si el método ya se usó en ventas no se podrá eliminar; en ese caso desactívalo.`
}

/**
 * buildPaymentMethodRowActions — Build the ⋮ menu items per the gate contract
 * (all destructive entries require `delete:PaymentMethod`):
 *
 *   - `canUpdate` only → [ ] (opening the row already edits)
 *   - `canDelete`      → [ Desactivar… (active rows only), Eliminar definitivamente… ]
 *   - both             → [ Editar, …the `canDelete` entries ]
 *   - neither          → [ ] (no ⋮)
 *
 * «Desactivar…» is the logical DELETE; an inactive method does not get it
 * again (ADMIN-SISTEMA-07) — it is reactivated from «Editar» → Estado
 * (REQ-PM-005, no «Reactivar» entry). «Eliminar definitivamente…» is the hard
 * delete (handoff 58), offered for active and inactive rows; the backend
 * refuses it with 409 when the method was already used.
 */
export function buildPaymentMethodRowActions(ctx: PaymentMethodRowActionContext): RowAction[] {
  if (!ctx.canDelete) return []
  return [
    ...(ctx.canUpdate ? [{ key: 'edit', label: 'Editar', icon: 'i-lucide-pencil' }] : []),
    ...(ctx.isActive === false
      ? []
      : [{ key: 'delete', label: 'Desactivar…', icon: 'i-lucide-power', destructive: true }]),
    { key: 'permanent-delete', label: 'Eliminar definitivamente…', icon: 'i-lucide-trash-2', destructive: true },
  ]
}
