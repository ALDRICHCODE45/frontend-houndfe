import {
  PAYMENT_METHOD_CATEGORY_ICONS,
  PAYMENT_METHOD_CATEGORY_LABELS,
  PAYMENT_METHOD_CATEGORY_VALUES,
  type PaymentMethodCategory,
} from '@/core/shared/constants/payment-method-category'

/**
 * Admin catalog categories (D31, handoff 58 — ADMIN-SISTEMA-17).
 *
 * The shared enum in `@/core/shared/constants/payment-method-category` is the
 * single source of truth: the four original categories plus `voucher`
 * («Vales») and `other` («Otro»). The admin module reuses its values, labels
 * and icons (same as the POS tiles) without local additions.
 */
export const ADMIN_PAYMENT_METHOD_CATEGORY_VALUES = PAYMENT_METHOD_CATEGORY_VALUES

export type AdminPaymentMethodCategory = PaymentMethodCategory

/** Spanish label for a catalog category; the raw value when it is unknown. */
export function adminPaymentMethodCategoryLabel(category: string): string {
  return PAYMENT_METHOD_CATEGORY_LABELS[category as PaymentMethodCategory] ?? category
}

/** Icon for a catalog category (same set as the POS tiles). */
export function adminPaymentMethodCategoryIcon(category: string): string {
  return PAYMENT_METHOD_CATEGORY_ICONS[category as PaymentMethodCategory] ?? 'i-lucide-circle-help'
}
