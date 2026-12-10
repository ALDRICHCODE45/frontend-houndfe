interface MethodMeta {
  label: string
  icon: string
}

// A payment method is not a state, so it carries no status color: its chip is neutral.
const METHOD_META = {
  CASH: { label: 'Efectivo', icon: 'i-lucide-banknote' },
  CARD_DEBIT: { label: 'Débito', icon: 'i-lucide-credit-card' },
  CARD_CREDIT: { label: 'T. Crédito', icon: 'i-lucide-credit-card' },
  TRANSFER: { label: 'Transferencia', icon: 'i-lucide-arrow-left-right' },
  VOUCHER: { label: 'Vales', icon: 'i-lucide-ticket' },
  OTHER: { label: 'Otro', icon: 'i-lucide-circle-ellipsis' },
  CREDIT: { label: 'Crédito', icon: 'i-lucide-hand-coins' },
  // Handoff 74 §8.4: a payment made with the customer's «Saldo a favor».
  STORE_CREDIT: { label: 'Saldo a favor', icon: 'i-lucide-piggy-bank' },
} as const satisfies Record<string, MethodMeta>

const FALLBACK_META: MethodMeta = {
  label: 'Otro',
  icon: 'i-lucide-circle-help',
}

export function getMethodMeta(code: string): MethodMeta {
  return (METHOD_META as Record<string, MethodMeta>)[code] ?? FALLBACK_META
}

// ── custom-payment-methods S5B (REQ-CAT-005 / REQ-CAT-006) ─────────────────────
// Catalog-snapshot display rule, shared by `PaymentsListSection` and
// `SaleDetailTimeline` so the two surfaces cannot drift: prefer the snapshot
// name (`paymentMethodName`) over the surface's base label, and render the
// trimmed subtitle as a grey sub-line only when it is truthy after trimming.
// The base label is passed per surface (`getMethodMeta(method).label` for the
// sale-detail list, `formatPaymentMethod(method)` for the timeline) so legacy
// output stays byte-identical on each surface.

export interface PaymentMethodLabelDisplay {
  label: string
  subtitle: string | null
}

/**
 * Trimmed-or-null subtitle (REQ-CAT-006 truthy-trim rule): `null`,
 * `undefined`, or whitespace-only input yields `null` — no placeholder, no
 * empty sub-line.
 */
export function paymentMethodSubtitleText(payment: {
  paymentMethodSubtitle?: string | null
}): string | null {
  const subtitle = payment.paymentMethodSubtitle
  if (subtitle === undefined || subtitle === null) return null
  const trimmed = subtitle.trim()
  return trimmed.length > 0 ? trimmed : null
}

/**
 * Resolve a row's display: `paymentMethodName ?? baseLabel`, plus the
 * trimmed-or-null subtitle. `baseLabel` must be the surface's existing
 * legacy label (see header comment).
 */
export function paymentMethodDisplayLabel(
  payment: { paymentMethodName?: string; paymentMethodSubtitle?: string | null },
  baseLabel: string,
): PaymentMethodLabelDisplay {
  return {
    label: payment.paymentMethodName ?? baseLabel,
    subtitle: paymentMethodSubtitleText(payment),
  }
}
