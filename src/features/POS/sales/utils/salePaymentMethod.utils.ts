const paymentMethodLabels: Record<string, string> = {
  CASH: 'Efectivo',
  CARD_CREDIT: 'Tarjeta de crédito',
  CARD_DEBIT: 'Tarjeta de débito',
  TRANSFER: 'Transferencia',
  VOUCHER: 'Vales',
  OTHER: 'Otro',
  CREDIT: 'Crédito',
  // Handoff 74 §8.4.
  STORE_CREDIT: 'Saldo a favor',
}

export function formatPaymentMethod(method: string): string {
  return paymentMethodLabels[method] ?? method
}
