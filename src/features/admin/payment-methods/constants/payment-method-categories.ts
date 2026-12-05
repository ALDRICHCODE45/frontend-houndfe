import {
  PAYMENT_METHOD_CATEGORY_ICONS,
  PAYMENT_METHOD_CATEGORY_LABELS,
  PAYMENT_METHOD_CATEGORY_VALUES,
  type PaymentMethodCategory,
} from '@/core/shared/constants/payment-method-category'

/**
 * Admin catalog categories (D31, handoff 58 — ADMIN-SISTEMA-17).
 *
 * The backend accepts `voucher` («Vales») and `other` («Otro») on create and
 * update next to the original four. The shared enum in
 * `@/core/shared/constants/payment-method-category` still lists four values
 * (it is outside this module's edit surface), so the admin module extends it
 * locally. Icons match the POS tiles (`POS/sales/utils/paymentMethodMeta.ts`).
 */
export const ADMIN_PAYMENT_METHOD_CATEGORY_VALUES = [
  ...PAYMENT_METHOD_CATEGORY_VALUES,
  'voucher',
  'other',
] as const

export type AdminPaymentMethodCategory = (typeof ADMIN_PAYMENT_METHOD_CATEGORY_VALUES)[number]

const LABELS: Record<AdminPaymentMethodCategory, string> = {
  ...(PAYMENT_METHOD_CATEGORY_LABELS as Record<PaymentMethodCategory, string>),
  voucher: 'Vales',
  other: 'Otro',
}

const ICONS: Record<AdminPaymentMethodCategory, string> = {
  ...(PAYMENT_METHOD_CATEGORY_ICONS as Record<PaymentMethodCategory, string>),
  voucher: 'i-lucide-ticket',
  other: 'i-lucide-circle-ellipsis',
}

/** Spanish label for a catalog category; the raw value when it is unknown. */
export function adminPaymentMethodCategoryLabel(category: string): string {
  return LABELS[category as AdminPaymentMethodCategory] ?? category
}

/** Icon for a catalog category (same set as the POS tiles). */
export function adminPaymentMethodCategoryIcon(category: string): string {
  return ICONS[category as AdminPaymentMethodCategory] ?? 'i-lucide-circle-help'
}
