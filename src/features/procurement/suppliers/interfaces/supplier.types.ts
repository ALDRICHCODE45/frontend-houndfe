type SupplierStatus = 'ACTIVE' | 'ARCHIVED'
// D29 / COMPRAS-07: optional contact details; null clears a value, an empty string is rejected by the server.
export interface SupplierContact {
  contactName?: string | null
  phone?: string | null
  email?: string | null
}
export interface SupplierInput extends SupplierContact {
  displayName: string
  termsText: string | null
  status: SupplierStatus
}
export interface Supplier extends SupplierInput {
  id: string
  version: number
  createdAt: string
  updatedAt: string
}
export interface SupplierPatch {
  expectedVersion: number
  changes: Partial<SupplierInput>
}
export interface SupplierListInput {
  status: SupplierStatus | 'ALL'
  search?: string
  cursor?: string
  limit?: number
}
export interface SupplierPage {
  items: Supplier[]
  nextCursor: string | null
}
// D28 / COMPRAS-06: suppliers that already carry a name (archived too), at most 20, oldest first.
export interface SupplierNameCheck {
  displayName: string
  duplicates: Array<{ id: string; displayName: string; status: SupplierStatus }>
}
// COMPRAS-20: newest first, up to 200 entries.
export type SupplierHistoryEvent = 'CREATED' | 'UPDATED' | 'ARCHIVED' | 'REACTIVATED' | 'DELETED'
export interface SupplierHistoryEntry {
  version: number
  event: SupplierHistoryEvent
  changedFields: string[]
  actor: { displayName: string } | null
  occurredAt: string
}
export interface SupplierHistory {
  supplierId: string
  items: SupplierHistoryEntry[]
}
