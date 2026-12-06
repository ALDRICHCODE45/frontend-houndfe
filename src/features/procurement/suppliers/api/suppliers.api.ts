import { http } from '@/core/shared/api/http'
import type { Supplier, SupplierHistory, SupplierInput, SupplierListInput, SupplierNameCheck, SupplierPage, SupplierPatch } from '../interfaces/supplier.types'

const base = '/procurement/suppliers'
const CONTACT_FIELDS = ['contactName', 'phone', 'email'] as const

// Commands receive the immutable attempt's key from their context owner.
// Neither this adapter nor a refresh of credentials creates a new intent.
export const suppliersApi = {
  async list(input: SupplierListInput, signal?: AbortSignal): Promise<SupplierPage> {
    const { search, status, cursor, limit } = input
    const response = await http.get<SupplierPage>(base, {
      params: { search, status, cursor, limit }, signal,
    })
    return response.data
  },
  // D28 / COMPRAS-06: the server compares names ignoring case and spaces; it never blocks a duplicate.
  async nameCheck(displayName: string, excludeId?: string, signal?: AbortSignal): Promise<SupplierNameCheck> {
    const params: Record<string, string> = { displayName }
    if (excludeId) params.excludeId = excludeId
    const response = await http.get<SupplierNameCheck>(base + '/name-check', { params, signal })
    return response.data
  },
  async history(id: string, signal?: AbortSignal): Promise<SupplierHistory> {
    const response = await http.get<SupplierHistory>(base + '/' + encodeURIComponent(id) + '/history', { signal })
    return response.data
  },
  async get(id: string, signal?: AbortSignal): Promise<Supplier> {
    const response = await http.get<Supplier>(base + '/' + encodeURIComponent(id), { signal })
    return response.data
  },
  // The signal lets the attempt's owner cancel a credential-refresh replay
  // once its context retires (see http.ts refresh interceptor).
  async create(input: SupplierInput, key: string, signal?: AbortSignal): Promise<Supplier> {
    const { displayName, termsText, status } = input
    // A body without the contact keys keeps the request hash older retries were sent with.
    const contact: Partial<SupplierInput> = {}
    for (const field of CONTACT_FIELDS) if (input[field] !== undefined) contact[field] = input[field]
    const response = await http.post<Supplier>(base, { displayName, termsText, status, ...contact }, {
      headers: { 'Idempotency-Key': key }, signal,
    })
    return response.data
  },
  async delete(id: string, input: { expectedVersion: number }, key: string, signal?: AbortSignal): Promise<void> {
    await http.delete(base + '/' + encodeURIComponent(id), {
      data: { expectedVersion: input.expectedVersion }, headers: { 'Idempotency-Key': key }, signal,
    })
  },
  async update(id: string, input: SupplierPatch, key: string, signal?: AbortSignal): Promise<Supplier> {
    const changes: Partial<SupplierInput> = {}
    for (const field of ['displayName', 'termsText', 'status', ...CONTACT_FIELDS] as const) {
      if (Object.prototype.hasOwnProperty.call(input.changes, field)) {
        Object.assign(changes, { [field]: input.changes[field] })
      }
    }
    const response = await http.patch<Supplier>(base + '/' + encodeURIComponent(id),
      { expectedVersion: input.expectedVersion, changes },
      { headers: { 'Idempotency-Key': key }, signal })
    return response.data
  },
}
