/**
 * Wire fixtures of handoff 74 §5 (one refund per cancelled sale) and of the legacy
 * `GET /sales/refunds/pending` row (handoff 06, one refund per payment).
 */

export const REFUND_ID = 'cmw4k2a0b0000r9a1x2y3z4w5'
export const SALE_ID = '6f1d2c3b-4a5e-4f60-8172-93a4b5c6d7e8'

/** The §5.1 object exactly as the contract example (list row; no `history`). */
export function newRefund(patch: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: REFUND_ID,
    version: 3,
    origin: 'SALE_CANCEL',
    status: 'PARTIALLY_SETTLED',
    grossCents: 89800,
    deductions: [
      {
        kind: 'SHIPPING',
        amountCents: 9900,
        percent: null,
        // Doc 74 «Diferencias (T2)» #4: a policy deduction has no reason and no user.
        reason: null,
        byUser: null,
        at: '2026-12-10T18:02:11.000Z',
      },
    ],
    netCents: 79900,
    settledCents: 40000,
    remainingCents: 39900,
    canceledVia: 'BOT',
    cancelReason: 'CUSTOMER_REQUEST',
    sale: { id: SALE_ID, folio: 'A-2612-000031', deliveryMethod: 'OWN_ROUTE' },
    customer: { id: 'c1d2e3f4-0000-4000-8000-000000000001', name: 'Juan Pérez', phone: '55 **** 9901' },
    destination: {
      type: 'BANK_TRANSFER',
      holderName: 'Juan Pérez López',
      bankName: 'BBVA MEXICO',
      clabeLast4: '7891',
    },
    originalMethods: ['transfer'],
    createdAt: '2026-12-10T18:02:11.000Z',
    settledAt: null,
    settlements: [
      {
        id: 'a1b2c3d4-0000-4000-8000-000000000002',
        amountCents: 40000,
        method: 'bank_transfer',
        reference: 'SPEI 0012345601',
        byUser: { id: 'u1', name: 'Laura' },
        at: '2026-12-10T22:00:00.000Z',
      },
    ],
    saleId: SALE_ID,
    method: 'transfer',
    amountCents: 79900,
    outstandingCents: 39900,
    reason: 'CUSTOMER_REQUEST',
    ...patch,
  }
}

/** §5.3 detail: the list object plus `history`, newest first. */
export function refundDetail(patch: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    ...newRefund(),
    history: [
      {
        at: '2026-12-11T09:10:00.000Z',
        byUser: { id: 'u1', name: 'Laura' },
        action: 'DEDUCTIONS_CHANGED',
        reason: 'Se acordó no cobrar el envío',
        before: { deductions: [{ kind: 'SHIPPING', amountCents: 9900 }], netCents: 79900 },
        after: { deductions: [], netCents: 89800 },
      },
      {
        at: '2026-12-10T22:00:00.000Z',
        byUser: { id: 'u1', name: 'Laura' },
        action: 'SETTLEMENT',
        reason: null,
        before: null,
        after: { amountCents: 40000, method: 'bank_transfer', reference: 'SPEI 0012345601' },
      },
      {
        at: '2026-12-10T18:02:11.000Z',
        byUser: null,
        action: 'CREATED',
        reason: null,
        before: null,
        after: { grossCents: 89800, netCents: 79900, destination: { type: 'BANK_TRANSFER', clabeLast4: '7891' } },
      },
    ],
    ...patch,
  }
}

/**
 * Doc 74 «Diferencias (T2)» #10: the exact `PATCH /sales/refunds/:id/deductions` answer of backend T2,
 * a partial refund (the rest of §5.1 comes with T3) plus the legacy fields (`amountCents` = net).
 */
export function t2PatchResponse(patch: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: REFUND_ID,
    version: 4,
    origin: 'SALE_CANCEL',
    status: 'PARTIALLY_SETTLED',
    grossCents: 89800,
    deductions: [
      { kind: 'PERCENT', amountCents: 4490, percent: 5, reason: 'Se acordó cobrar solo el 5 %', byUser: { id: 'u1', name: 'Laura' }, at: '2026-12-11T09:10:00.000Z' },
    ],
    netCents: 85310,
    settledCents: 40000,
    remainingCents: 45310,
    createdAt: '2026-12-10T18:02:11.000Z',
    saleId: SALE_ID,
    method: 'transfer',
    amountCents: 85310,
    outstandingCents: 45310,
    reason: 'CUSTOMER_REQUEST',
    ...patch,
  }
}

/**
 * Doc 74 «Diferencias (T3)» #5/#7: a T3 list row with the full phone (`read:CustomerPhone`), the
 * original methods in payment order without repeats, a settlement whose user was deleted
 * (`byUser: null`) and `settledAt` = the last payment's date.
 */
export function t3SettledRow(patch: Record<string, unknown> = {}): Record<string, unknown> {
  return newRefund({
    id: 'cmw4k2a0b0000r9a1x2y3z4w6',
    version: 5,
    status: 'SETTLED',
    settledCents: 79900,
    remainingCents: 0,
    outstandingCents: 0,
    customer: { id: 'c1d2e3f4-0000-4000-8000-000000000001', name: 'Juan Pérez', phone: '+525512349931' },
    originalMethods: ['transfer', 'cash'],
    settledAt: '2026-12-11T10:00:00.000Z',
    settlements: [
      { id: 'a1b2c3d4-0000-4000-8000-000000000002', amountCents: 40000, method: 'bank_transfer', reference: 'SPEI 0012345601', byUser: null, at: '2026-12-10T22:00:00.000Z' },
      { id: 'a1b2c3d4-0000-4000-8000-000000000003', amountCents: 39900, method: 'cash', reference: null, byUser: { id: 'u1', name: 'Laura' }, at: '2026-12-11T10:00:00.000Z' },
    ],
    ...patch,
  })
}

/** T3 #5/#7: a net of 0 with no payments is SETTLED, with `settledAt` = `createdAt`. */
export function t3ZeroNetRow(patch: Record<string, unknown> = {}): Record<string, unknown> {
  return newRefund({
    id: 'cmw4k2a0b0000r9a1x2y3z4w7',
    version: 1,
    status: 'SETTLED',
    grossCents: 9900,
    deductions: [{ kind: 'SHIPPING', amountCents: 9900, percent: null, reason: null, byUser: null, at: '2026-12-10T18:02:11.000Z' }],
    netCents: 0,
    settledCents: 0,
    remainingCents: 0,
    amountCents: 0,
    outstandingCents: 0,
    customer: { id: 'c1d2e3f4-0000-4000-8000-000000000001', name: 'Juan Pérez', phone: '55 **** 9931' },
    destination: null,
    settledAt: '2026-12-10T18:02:11.000Z',
    settlements: [],
    ...patch,
  })
}

/** T3 #8: one history entry of each type, with the exact before/after shapes. */
export function t3History(): Record<string, unknown>[] {
  const laura = { id: 'u1', name: 'Laura' }
  return [
    { at: '2026-12-12T09:00:00.000Z', byUser: null, action: 'STORE_CREDITED', reason: null, before: null, after: { amountCents: 39900, method: 'store_credit', reference: null } },
    { at: '2026-12-11T12:00:00.000Z', byUser: laura, action: 'BANK_DETAILS_REVEALED', reason: null, before: null, after: { clabeLast4: '1234' } },
    { at: '2026-12-11T11:00:00.000Z', byUser: laura, action: 'SETTLEMENT', reason: null, before: null, after: { amountCents: 40000, method: 'transfer', reference: 'SPEI 0012345601' } },
    { at: '2026-12-11T10:30:00.000Z', byUser: laura, action: 'DESTINATION_CHANGED', reason: 'El cliente mandó otra cuenta', before: { destination: { type: 'BANK_TRANSFER', clabeLast4: '7891' } }, after: { destination: { type: 'BANK_TRANSFER', clabeLast4: '1234' } } },
    { at: '2026-12-11T09:10:00.000Z', byUser: laura, action: 'DEDUCTIONS_CHANGED', reason: 'Acuerdo con el cliente', before: { deductions: [{ kind: 'SHIPPING', amountCents: 9900 }], netCents: 79900 }, after: { deductions: [], netCents: 89800, removed: [{ kind: 'SHIPPING', amountCents: 9900, percent: null, reason: 'Cortesía de envío' }] } },
    { at: '2026-12-10T18:02:11.000Z', byUser: null, action: 'CREATED', reason: null, before: null, after: { grossCents: 89800, netCents: 79900, destination: null } },
  ]
}

/** A pre-T1 refund (one per payment), exactly as handoff 06 serializes it. */
export function legacyRow(patch: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 'cmw2iwsa00000r965efhf292s',
    saleId: '291e8f35-0c17-46df-8c87-6ad6cbfdcd46',
    method: 'cash',
    amountCents: 6555,
    settledCents: 2000,
    outstandingCents: 4555,
    reason: 'CUSTOMER_REQUEST',
    status: 'PENDING',
    createdAt: '2026-10-21T20:42:00.000Z',
    ...patch,
  }
}

export function listResponse(
  data: Record<string, unknown>[] = [newRefund()],
  patch: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    data,
    pagination: { page: 1, limit: 20, total: data.length, totalPages: data.length ? 1 : 0 },
    counts: { pending: 5, partiallySettled: 2 },
    ...patch,
  }
}

/** An axios-like error as the http client rejects it. */
export function apiError(status: number, body: Record<string, unknown> = {}): Error {
  return Object.assign(new Error(`HTTP ${status}`), {
    isAxiosError: true,
    response: { status, data: body },
  })
}
