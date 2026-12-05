/**
 * PRODUCTOS-07: a repeated SKU or barcode comes back as 409 ENTITY_ALREADY_EXISTS with an English
 * message («SKU "X" already exists», «Barcode "X" already exists»). The code decides it is a
 * duplicate; the message only says which field. The same Spanish copy everywhere (quick create,
 * full editor, toast).
 */
export type ProductCodeField = 'sku' | 'barcode'

export const DUPLICATE_CODE_MESSAGES: Record<ProductCodeField, string> = {
  sku: 'Ya existe un producto o variante con ese SKU.',
  barcode: 'Ya existe un producto o variante con ese código de barras.',
}

export function productDuplicateCodeError(error: unknown): { field: ProductCodeField; message: string } | null {
  const data = (error as { response?: { data?: { error?: unknown; message?: unknown } } } | null)?.response?.data
  if (data?.error !== 'ENTITY_ALREADY_EXISTS' || typeof data.message !== 'string') return null
  const message = data.message.toLowerCase()
  const field: ProductCodeField | null = message.includes('barcode') ? 'barcode' : message.includes('sku') ? 'sku' : null
  return field ? { field, message: DUPLICATE_CODE_MESSAGES[field] } : null
}
