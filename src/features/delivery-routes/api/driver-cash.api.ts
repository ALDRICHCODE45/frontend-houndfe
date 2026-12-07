/**
 * driver-cash.api.ts — handoff 63 §3 (ODD owner-decisions-permissions T4).
 *
 *   GET  /driver-cash/me                       create:DriverCashHandover — my cash in hands
 *   POST /driver-cash/handovers                create:DriverCashHandover — hand over all of it
 *   GET  /driver-cash/handovers?status=        update:DriverCashHandover — handovers to receive
 *   POST /driver-cash/handovers/:id/receive    update:DriverCashHandover — receive into my open till
 *   GET  /driver-cash/custody                  read:DriverCashCustody   — who holds route cash
 *
 * Both commands carry the caller-owned `Idempotency-Key` (one per attempt). Bodies are
 * whitelisted: the acting user is always the JWT one and never crosses the wire.
 */
import { http } from '@/core/shared/api/http'
import type {
  DriverCashCustody,
  DriverCashHandover,
  DriverCashHandoverPayload,
  DriverCashHandoverStatus,
  DriverCashMine,
  DriverCashReceivePayload,
} from '../interfaces/driver-cash.types'

function idempotency(key: string) {
  return { headers: { 'Idempotency-Key': key } }
}

/** Trimmed notes, or nothing when blank (never sends an empty string). */
function cleanNotes(notes: string | undefined): { notes?: string } {
  const text = notes?.trim()
  return text ? { notes: text } : {}
}

export const driverCashApi = {
  async getMine(): Promise<DriverCashMine> {
    const { data } = await http.get<DriverCashMine>('/driver-cash/me')
    return data
  },

  async createHandover(payload: DriverCashHandoverPayload, idempotencyKey: string): Promise<DriverCashHandover> {
    const body = { declaredCents: payload.declaredCents, ...cleanNotes(payload.notes) }
    const { data } = await http.post<DriverCashHandover>('/driver-cash/handovers', body, idempotency(idempotencyKey))
    return data
  },

  async listHandovers(status: DriverCashHandoverStatus): Promise<DriverCashHandover[]> {
    const { data } = await http.get<{ items: DriverCashHandover[] }>('/driver-cash/handovers', {
      params: { status },
    })
    return data.items
  },

  async receiveHandover(
    id: string,
    payload: DriverCashReceivePayload,
    idempotencyKey: string,
  ): Promise<DriverCashHandover> {
    const body = {
      cashSessionId: payload.cashSessionId,
      receivedCents: payload.receivedCents,
      ...cleanNotes(payload.notes),
    }
    const { data } = await http.post<DriverCashHandover>(
      `/driver-cash/handovers/${encodeURIComponent(id)}/receive`,
      body,
      idempotency(idempotencyKey),
    )
    return data
  },

  async getCustody(): Promise<DriverCashCustody> {
    const { data } = await http.get<DriverCashCustody>('/driver-cash/custody')
    return data
  },
}
