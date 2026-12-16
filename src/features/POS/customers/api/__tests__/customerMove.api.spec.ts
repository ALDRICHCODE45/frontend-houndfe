// ODD move-user-customer T4 (doc 80 §4): every read of «Mover cliente», defensively.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { http } from '@/core/shared/api/http'
import { CustomerMoveBlockedError, CustomerMoveRequestError, customerMoveApi, customerMoveErrorOf, parseCustomerMoveLink } from '../customer-move.api'

vi.mock('@/core/shared/api/http', () => ({
  http: { post: vi.fn(), get: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}))

const get = vi.mocked(http.get)
const post = vi.mocked(http.post)

function axiosError(status: number, data: unknown) {
  return Object.assign(new Error('Request failed'), { isAxiosError: true, response: { status, data } })
}

beforeEach(() => {
  get.mockReset()
  post.mockReset()
})

describe('customerMoveApi.eligibility (§4.1)', () => {
  it('reads mode, money, blockers with cents and each target with its own mode', async () => {
    get.mockResolvedValue({
      data: {
        mode: 'COPY_AND_LINK',
        canMove: false,
        money: { openDebtCents: 45000, storeCreditCents: 8000 },
        blockers: [{ code: 'CUSTOMER_HAS_OPEN_DEBT', cents: 45000 }, { code: 'CUSTOMER_HAS_STORE_CREDIT', cents: 8000 }, { nope: 1 }],
        targets: [
          { tenantId: 'norte', name: 'Sucursal Norte', canMoveHere: true, blockers: [], linkedCustomerId: null },
          { tenantId: 'sur', name: 'Sucursal Sur', canMoveHere: true, blockers: [{ code: 'NO_PERMISSION' }], linkedCustomerId: 'c-sur', mode: 'USE_LINKED' },
          { name: 'sin id' },
        ],
      },
    })
    const result = await customerMoveApi.eligibility('c-1')
    expect(get).toHaveBeenCalledWith('/customers/c-1/move/eligibility', { params: {} })
    expect(result.mode).toBe('COPY_AND_LINK')
    expect(result.canMove).toBe(false)
    expect(result.money).toEqual({ openDebtCents: 45000, storeCreditCents: 8000 })
    expect(result.blockers.map((blocker) => [blocker.code, blocker.cents])).toEqual([
      ['CUSTOMER_HAS_OPEN_DEBT', 45000],
      ['CUSTOMER_HAS_STORE_CREDIT', 8000],
    ])
    expect(result.targets).toHaveLength(2)
    // A target with a blocker never reads as movable, whatever `canMoveHere` says.
    expect(result.targets[1]).toMatchObject({ tenantId: 'sur', canMoveHere: false, linkedCustomerId: 'c-sur', mode: 'USE_LINKED' })
    expect(result.targets[0]!.mode).toBeNull()
  })

  it('an unknown mode with money reads as COPY_AND_LINK (never a move with money)', async () => {
    get.mockResolvedValue({ data: { mode: 'WHAT', canMove: true, money: { openDebtCents: 100, storeCreditCents: 0 }, targets: [] } })
    const result = await customerMoveApi.eligibility('c-1', 'norte')
    expect(get).toHaveBeenCalledWith('/customers/c-1/move/eligibility', { params: { targetTenantId: 'norte' } })
    expect(result.mode).toBe('COPY_AND_LINK')
    expect(result.canMove).toBe(false)
  })

  it('ALREADY_MOVED keeps where it went', async () => {
    get.mockResolvedValue({ data: { mode: 'MOVE', canMove: false, blockers: [{ code: 'ALREADY_MOVED', movedTo: { tenantId: 'norte', name: 'Sucursal Norte' } }], targets: [] } })
    const result = await customerMoveApi.eligibility('c-1')
    expect(result.blockers[0]!.movedTo).toEqual({ tenantId: 'norte', name: 'Sucursal Norte' })
  })
})

describe('customerMoveApi.preview (§4.2)', () => {
  it('reads copies, matches, quotations (movable or with its reason) and what stays', async () => {
    post.mockResolvedValue({
      data: {
        token: 'tok-1',
        expiresAt: '2026-12-15T20:10:00.000Z',
        copies: { data: true, fiscal: true, commercial: true, notes: false, addresses: 2, pets: 1 },
        targetMatches: [{ customerId: 'n-1', name: 'Mariana Torres A.', matchedBy: ['phone', 'fax'] }, { name: 'sin id' }],
        quotations: [
          { id: 'q1', folio: 'C-202612-000052', status: 'SENT', totalCents: 124000, movable: true },
          { id: 'q2', folio: 'C-202612-000049', status: 'DRAFT', totalCents: 65000, movable: false, reason: { code: 'PRODUCT_NOT_IN_TARGET', message: '«Croqueta» no está vinculada en Norte.' } },
          { id: 'q3', status: 'ACCEPTED', totalCents: 1 },
        ],
        staysInOrigin: { sales: 14, drafts: 1 },
        warnings: [{ code: 'OPEN_DRAFTS_STAY', message: '1 borrador se queda en Centro.' }, 'x'],
      },
    })
    const result = await customerMoveApi.preview('c-1', 'norte')
    expect(post).toHaveBeenCalledWith('/customers/c-1/move/preview', { targetTenantId: 'norte' })
    expect(result.token).toBe('tok-1')
    expect(result.copies).toEqual({ data: true, fiscal: true, commercial: true, notes: false, addresses: 2, pets: 1 })
    // Phase 3 (98cff68d): a match without id keeps its name (customerId null); only empty rows drop.
    expect(result.targetMatches).toEqual([
      { customerId: 'n-1', name: 'Mariana Torres A.', matchedBy: ['phone'] },
      { customerId: null, name: 'sin id', matchedBy: [] },
    ])
    expect(result.quotations.map((quote) => [quote.id, quote.movable, quote.reason?.code ?? null])).toEqual([
      ['q1', true, null],
      ['q2', false, 'PRODUCT_NOT_IN_TARGET'],
    ])
    expect(result.staysInOrigin).toEqual({ sales: 14, drafts: 1, openOrders: 0, backorders: 0, chatbotRequests: 0 })
    expect(result.warnings).toEqual([{ code: 'OPEN_DRAFTS_STAY', message: '1 borrador se queda en Centro.' }])
  })

  it('a preview without a token is a failed read (it could never be confirmed)', async () => {
    post.mockResolvedValue({ data: { copies: {} } })
    await expect(customerMoveApi.preview('c-1', 'norte')).rejects.toBeInstanceOf(CustomerMoveRequestError)
  })

  it('422 MOVE_BLOCKED → CustomerMoveBlockedError with the blockers', async () => {
    post.mockRejectedValue(axiosError(422, { code: 'MOVE_BLOCKED', blockers: [{ code: 'CUSTOMER_HAS_OPEN_DEBT', cents: 100 }] }))
    const error = await customerMoveApi.preview('c-1', 'norte').catch((value: unknown) => value)
    expect(error).toBeInstanceOf(CustomerMoveBlockedError)
    expect((error as CustomerMoveBlockedError).blockers[0]).toMatchObject({ code: 'CUSTOMER_HAS_OPEN_DEBT', cents: 100 })
  })
})

describe('customerMoveApi.move (§4.3)', () => {
  const body = { token: 'tok-1', targetTenantId: 'norte', reason: 'Se registró en Centro por error', onDuplicate: { action: 'CREATE_NEW' as const } }

  it('sends ONE request with the Idempotency-Key and reads the 201', async () => {
    post.mockResolvedValue({
      data: {
        moveId: 'm-1', fromCustomerId: 'c-1', toCustomerId: 'n-9', toTenantId: 'norte',
        quotationsMoved: [{ fromId: 'q1', toId: 'nq1', toFolio: 'C-202612-000008' }, { nope: true }],
        quotationsKept: 1, movedAt: '2026-12-15T17:07:00.000Z',
      },
    })
    const result = await customerMoveApi.move('c-1', body, 'customer-move-key')
    expect(post).toHaveBeenCalledTimes(1)
    expect(post).toHaveBeenCalledWith('/customers/c-1/move', body, { headers: { 'Idempotency-Key': 'customer-move-key' } })
    expect(result).toMatchObject({ toCustomerId: 'n-9', toTenantId: 'norte', quotationsKept: 1 })
    expect(result.quotationsMoved).toEqual([{ fromId: 'q1', toId: 'nq1', toFolio: 'C-202612-000008' }])
  })

  it('a 201 without the destination customer is not a usable success', async () => {
    post.mockResolvedValue({ data: { moveId: 'm-1' } })
    const error = await customerMoveApi.move('c-1', body, 'k').catch((value: unknown) => value)
    expect(error).toBeInstanceOf(CustomerMoveRequestError)
    expect((error as CustomerMoveRequestError).status).toBe(201)
  })

  it('a refusal keeps its status, code and the changed parts', async () => {
    post.mockRejectedValue(axiosError(409, { code: 'CONFLICT', changed: ['quotations', 7] }))
    const error = customerMoveErrorOf(await customerMoveApi.move('c-1', body, 'k').catch((value: unknown) => value))
    expect(error).toBeInstanceOf(CustomerMoveRequestError)
    expect(error).toMatchObject({ status: 409, code: 'CONFLICT', changed: ['quotations'] })
  })

  it('no answer at all reads as status null', () => {
    expect(customerMoveErrorOf(new Error('Network Error'))).toMatchObject({ status: null, code: null })
  })

  it('the code may come as `error` (older answers)', () => {
    expect(customerMoveErrorOf(axiosError(409, { error: 'CUSTOMER_MOVED' }))).toMatchObject({ code: 'CUSTOMER_MOVED' })
  })
})

describe('customerMoveApi.linkedSales (§4.4)', () => {
  it('reads one page of the other branch, newest first as the server sends it', async () => {
    get.mockResolvedValue({
      data: {
        items: [
          { id: 's1', folio: 'A-202612-000141', status: 'CONFIRMED', paymentStatus: 'PAID', totalCents: 38900, confirmedAt: '2026-12-09T23:20:00.000Z' },
          { folio: 'sin id' },
        ],
        nextCursor: 'cur-2',
        total: 14,
      },
    })
    const page = await customerMoveApi.linkedSales('n-9', 'centro', 'cur-1')
    expect(get).toHaveBeenCalledWith('/customers/n-9/linked/centro/sales', { params: { cursor: 'cur-1' } })
    expect(page).toEqual({
      items: [{ id: 's1', folio: 'A-202612-000141', status: 'CONFIRMED', paymentStatus: 'PAID', totalCents: 38900, at: '2026-12-09T23:20:00.000Z' }],
      nextCursor: 'cur-2',
      total: 14,
    })
  })

  it('a null confirmedAt falls back to createdAt (backend 7cef17cf)', async () => {
    get.mockResolvedValue({ data: { items: [{ id: 's9', folio: 'A-1', status: 'CONFIRMED', paymentStatus: 'PAID', totalCents: 100, confirmedAt: null, createdAt: '2026-12-01T10:00:00.000Z' }], nextCursor: null, total: 1 } })
    const page = await customerMoveApi.linkedSales('n-9', 'centro')
    expect(get).toHaveBeenCalledWith('/customers/n-9/linked/centro/sales', { params: {} })
    expect(page.items[0]!.at).toBe('2026-12-01T10:00:00.000Z')
    expect(page.nextCursor).toBeNull()
  })

  it('403 NOT_A_MEMBER / NO_PERMISSION comes back as a typed error', async () => {
    get.mockRejectedValue(axiosError(403, { code: 'NOT_A_MEMBER' }))
    const error = await customerMoveApi.linkedSales('n-9', 'centro').catch((value: unknown) => value)
    expect(error).toMatchObject({ status: 403, code: 'NOT_A_MEMBER' })
  })
})

describe('parseCustomerMoveLink (§4.4 movedTo / movedFrom)', () => {
  it('reads the trail and drops an unusable one', () => {
    expect(
      parseCustomerMoveLink({ tenantId: 'norte', tenantName: 'Sucursal Norte', customerId: 'n-9', movedAt: '2026-12-15T17:07:00.000Z', reason: 'Por error', movedBy: { id: 'u-1', name: 'Laura Méndez' } }),
    ).toEqual({ tenantId: 'norte', tenantName: 'Sucursal Norte', customerId: 'n-9', movedAt: '2026-12-15T17:07:00.000Z', reason: 'Por error', movedBy: { id: 'u-1', name: 'Laura Méndez' } })
    expect(parseCustomerMoveLink({})).toBeNull()
    expect(parseCustomerMoveLink('x')).toBeNull()
  })
})
