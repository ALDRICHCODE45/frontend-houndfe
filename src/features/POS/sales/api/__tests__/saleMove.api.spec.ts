// ODD move-sale T2 (doc 79 §2, §3, §11): eligibility and preview, read defensively.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { http } from '@/core/shared/api/http'
import { SaleMoveBlockedError, SaleMoveRequestError, saleMoveApi, saleMoveErrorOf } from '../saleMove.api'

vi.mock('@/core/shared/api/http', () => ({
  http: { post: vi.fn(), get: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}))

function axiosError(status: number, data: unknown) {
  return Object.assign(new Error('Request failed'), { isAxiosError: true, response: { status, data } })
}

const PREVIEW = {
  token: 'tok-1',
  expiresAt: '2026-12-14T20:10:00.000Z',
  saleId: 'sale-1',
  folio: 'A-202612-000157',
  targetTenantId: 'norte',
  targetName: 'Sucursal Norte',
  nextFolio: 'A-202612-000031',
  blockers: [],
  warnings: ['NEGATIVE_STOCK', 7],
  lines: [
    {
      lineId: 'l1', name: 'Croquetas 2kg', variantName: null, quantity: 2, totalCents: 50000,
      target: { status: 'LINKED', productId: 'p-n1', variantId: null, stockOnHand: 1, stockAfter: -1, negativeWarning: true },
    },
    {
      lineId: 'l2', name: 'Collar', variantName: 'M', quantity: 1, totalCents: 11100,
      target: {
        status: 'NOT_LINKED', options: ['COPY', 'LINK_EXISTING', 'DELETE'],
        candidates: [
          { productId: 'p-n2', variantId: null, name: 'Collar M', sku: 'KNG', barcode: null, matchedBy: ['SKU', 'WHAT'], linked: false },
          { name: 'sin id' },
        ],
      },
    },
    { lineId: 'l3', name: 'Shampoo', quantity: 1, totalCents: 14900, target: { status: 'LINKED', productId: 'p-n3', stockOnHand: null, stockAfter: null } },
    { name: 'sin lineId', quantity: 1, totalCents: 1, target: { status: 'LINKED' } },
  ],
  customer: {
    status: 'NOT_LINKED', targetCustomerId: null, name: 'Roberto Pérez',
    options: ['LINK_EXISTING', 'COPY', 'NO_CUSTOMER', 'OTHER'],
    candidates: [
      { customerId: 'c-n1', customerName: 'Roberto P.', branchName: 'Sucursal Norte', matchedBy: ['PHONE'], access: 'EDIT', linkable: true, decision: null, matchToken: 'mt-1' },
      { customerId: 'c-n2', customerName: 'Rob', branchName: 'Sucursal Norte', matchedBy: ['EMAIL'], access: 'READ', linkable: false, linkReason: 'GROUP_CONFLICT', matchToken: 'mt-2' },
      { customerId: 'c-hidden', customerName: 'Oculto', branchName: 'Sucursal Norte', matchedBy: ['PHONE'], access: 'NONE', linkable: true, matchToken: 'mt-3' },
      { customerId: 'c-x', customerName: 'Sin motivo', matchedBy: [] },
    ],
  },
  payments: [
    {
      paymentId: 'pay-1', method: 'CARD_DEBIT', amountCents: 18900, originMethodName: 'Terminal BBVA',
      targetMethodOptions: [
        { paymentMethodId: 'pm-1', name: 'Terminal BBVA', type: 'CARD_DEBIT', suggested: true },
        { paymentMethodId: 'pm-2', name: 'Clip', type: 'CARD_DEBIT', suggested: false },
        { name: 'sin id' },
      ],
    },
    { paymentId: 'pay-2', method: 'CASH', amountCents: 30000, originMethodName: null },
    { paymentId: 'pay-3', method: 'TRANSFER', amountCents: 100, originMethodName: null, targetMethodOptions: [] },
  ],
  originTill: { cashSessionId: 'cs-o', status: 'CLOSED', registerName: 'Caja 1' },
  targetTills: [{ cashSessionId: 'cs-n', registerName: 'Caja 1', openedBy: 'Ana' }, { registerName: 'sin id' }],
  totals: { subtotalCents: 50700, discountCents: 1800, totalCents: 48900, paidCents: 48900, changeDueCents: 0 },
}

describe('saleMoveApi.eligibility (§2)', () => {
  beforeEach(() => vi.clearAllMocks())

  it('GETs /sales/:id/move/eligibility without a target and keeps only well-formed rows', async () => {
    vi.mocked(http.get).mockResolvedValue({
      data: {
        canMove: true,
        blockers: [{ code: 'HAS_REFUNDS', message: 'La venta tiene un reembolso registrado.' }, { message: 'sin código' }],
        targets: [
          { tenantId: 'norte', name: 'Sucursal Norte', canMoveHere: true, blockers: [] },
          { tenantId: 'sur', name: 'Sucursal Sur', canMoveHere: true, blockers: [{ code: 'NO_OPEN_TILL_AT_TARGET', message: '…' }] },
          { name: 'sin id' },
        ],
      },
    })
    const result = await saleMoveApi.eligibility('sale-1')
    expect(http.get).toHaveBeenCalledWith('/sales/sale-1/move/eligibility', { params: {} })
    expect(result.blockers).toEqual([{ code: 'HAS_REFUNDS', message: 'La venta tiene un reembolso registrado.' }])
    // A blocked target never reads as movable, whatever `canMoveHere` says.
    expect(result.targets).toEqual([
      { tenantId: 'norte', name: 'Sucursal Norte', canMoveHere: true, blockers: [] },
      { tenantId: 'sur', name: 'Sucursal Sur', canMoveHere: false, blockers: [{ code: 'NO_OPEN_TILL_AT_TARGET', message: '…' }] },
    ])
    // A sale with blockers is never movable either.
    expect(result.canMove).toBe(false)
    expect(result.target).toBeNull()
  })

  it('sends targetTenantId and reads `target`; a missing body reads as nothing movable', async () => {
    vi.mocked(http.get).mockResolvedValueOnce({
      data: { canMove: true, blockers: [], targets: [], target: { tenantId: 'norte', name: null, canMoveHere: false, blockers: [{ code: 'NOT_A_MEMBER', message: 'x' }] } },
    })
    const result = await saleMoveApi.eligibility('sale-1', 'norte')
    expect(http.get).toHaveBeenCalledWith('/sales/sale-1/move/eligibility', { params: { targetTenantId: 'norte' } })
    expect(result.target).toEqual({ tenantId: 'norte', name: null, canMoveHere: false, blockers: [{ code: 'NOT_A_MEMBER', message: 'x' }] })
    expect(result.canMove).toBe(false)

    vi.mocked(http.get).mockResolvedValueOnce({ data: null })
    await expect(saleMoveApi.eligibility('sale-1')).resolves.toEqual({ canMove: false, blockers: [], targets: [], target: null })
  })
})

describe('saleMoveApi.preview (§3, §11)', () => {
  beforeEach(() => vi.clearAllMocks())

  it('POSTs the target and parses every section defensively', async () => {
    vi.mocked(http.post).mockResolvedValue({ data: PREVIEW })
    const preview = await saleMoveApi.preview('sale-1', 'norte')
    expect(http.post).toHaveBeenCalledWith('/sales/sale-1/move/preview', { targetTenantId: 'norte' })

    expect(preview.token).toBe('tok-1')
    expect(preview.expiresAt).toBe('2026-12-14T20:10:00.000Z')
    expect(preview.nextFolio).toBe('A-202612-000031')
    expect(preview.warnings).toEqual(['NEGATIVE_STOCK'])
    expect(preview.lines.map((line) => line.lineId)).toEqual(['l1', 'l2', 'l3'])
    expect(preview.lines[0]!.target).toEqual({
      status: 'LINKED', productId: 'p-n1', variantId: null, stockOnHand: 1, stockAfter: -1, negativeWarning: true,
    })
    expect(preview.lines[1]).toMatchObject({ variantName: 'M', quantity: 1, totalCents: 11100 })
    expect(preview.lines[1]!.target).toEqual({
      status: 'NOT_LINKED',
      options: ['COPY', 'LINK_EXISTING'],
      candidates: [{ productId: 'p-n2', variantId: null, name: 'Collar M', sku: 'KNG', barcode: null, matchedBy: ['SKU'], linked: false }],
    })
    // Non-stock product (or no read:Product there): no figures and never a warning.
    expect(preview.lines[2]!.target).toEqual({
      status: 'LINKED', productId: 'p-n3', variantId: null, stockOnHand: null, stockAfter: null, negativeWarning: false,
    })

    expect(preview.customer.options).toEqual(['LINK_EXISTING', 'COPY', 'NO_CUSTOMER'])
    expect(preview.customer.candidates).toEqual([
      { customerId: 'c-n1', customerName: 'Roberto P.', branchName: 'Sucursal Norte', matchedBy: ['PHONE'], access: 'EDIT', linkable: true, linkReason: null, matchToken: 'mt-1' },
      { customerId: 'c-n2', customerName: 'Rob', branchName: 'Sucursal Norte', matchedBy: ['EMAIL'], access: 'READ', linkable: false, linkReason: 'GROUP_CONFLICT', matchToken: 'mt-2' },
      // No access there: never an id, even if one came.
      { customerId: null, customerName: 'Oculto', branchName: 'Sucursal Norte', matchedBy: ['PHONE'], access: 'NONE', linkable: true, linkReason: null, matchToken: 'mt-3' },
    ])

    expect(preview.payments).toEqual([
      {
        paymentId: 'pay-1', method: 'CARD_DEBIT', amountCents: 18900, originMethodName: 'Terminal BBVA',
        targetMethodOptions: [
          { paymentMethodId: 'pm-1', name: 'Terminal BBVA', type: 'CARD_DEBIT', suggested: true },
          { paymentMethodId: 'pm-2', name: 'Clip', type: 'CARD_DEBIT', suggested: false },
        ],
      },
      { paymentId: 'pay-2', method: 'CASH', amountCents: 30000, originMethodName: null, targetMethodOptions: null },
      { paymentId: 'pay-3', method: 'TRANSFER', amountCents: 100, originMethodName: null, targetMethodOptions: [] },
    ])
    expect(preview.originTill).toEqual({ cashSessionId: 'cs-o', status: 'CLOSED', registerName: 'Caja 1' })
    expect(preview.targetTills).toEqual([{ cashSessionId: 'cs-n', registerName: 'Caja 1', openedBy: 'Ana' }])
    expect(preview.totals.totalCents).toBe(48900)
  })

  it('a preview without a token is unusable and throws', async () => {
    vi.mocked(http.post).mockResolvedValue({ data: { ...PREVIEW, token: '' } })
    await expect(saleMoveApi.preview('sale-1', 'norte')).rejects.toBeInstanceOf(SaleMoveRequestError)
  })

  it('a null origin till and a sale without customer read as such', async () => {
    vi.mocked(http.post).mockResolvedValue({
      data: { ...PREVIEW, originTill: null, customer: { status: 'NONE', targetCustomerId: null, name: null, options: [], candidates: [] } },
    })
    const preview = await saleMoveApi.preview('sale-1', 'norte')
    expect(preview.originTill).toBeNull()
    expect(preview.customer).toEqual({ status: 'NONE', targetCustomerId: null, name: null, options: [], candidates: [] })
  })

  it('422 MOVE_BLOCKED throws SaleMoveBlockedError with the codes and blockers', async () => {
    vi.mocked(http.post).mockRejectedValue(
      axiosError(422, {
        statusCode: 422, code: 'MOVE_BLOCKED', codes: ['CANCELED', 'NO_OPEN_TILL_AT_TARGET'],
        blockers: [
          { code: 'CANCELED', message: 'La venta está cancelada.' },
          { code: 'NO_OPEN_TILL_AT_TARGET', message: 'No tienes una caja abierta en esa sucursal.' },
        ],
      }),
    )
    const error = await saleMoveApi.preview('sale-1', 'norte').catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(SaleMoveBlockedError)
    expect((error as SaleMoveBlockedError).codes).toEqual(['CANCELED', 'NO_OPEN_TILL_AT_TARGET'])
    expect((error as SaleMoveBlockedError).blockers).toHaveLength(2)
  })

  it('MOVE_BLOCKED with only `codes` still lists them; other failures keep status and code', async () => {
    vi.mocked(http.post).mockRejectedValueOnce(axiosError(422, { code: 'MOVE_BLOCKED', codes: ['HAS_LOTS'] }))
    const blocked = await saleMoveApi.preview('sale-1', 'norte').catch((caught: unknown) => caught)
    expect((blocked as SaleMoveBlockedError).blockers).toEqual([{ code: 'HAS_LOTS', message: null }])

    vi.mocked(http.post).mockRejectedValueOnce(axiosError(404, { code: 'SALE_NOT_FOUND' }))
    const notFound = await saleMoveApi.preview('sale-1', 'norte').catch((caught: unknown) => caught)
    expect(notFound).toBeInstanceOf(SaleMoveRequestError)
    expect(notFound).toMatchObject({ status: 404, code: 'SALE_NOT_FOUND' })

    const network = saleMoveErrorOf(new Error('Network Error'))
    expect(network).toMatchObject({ status: null, code: null })
  })
})

// ODD move-sale T3 (doc 79 §4, §11): the commit.
describe('saleMoveApi.move (§4, §11)', () => {
  beforeEach(() => vi.mocked(http.post).mockReset())

  const BODY = {
    targetTenantId: 'norte',
    targetCashSessionId: 'cs-n',
    reason: 'Se registró en Centro por error',
    token: 'tok-1',
    productResolutions: [{ lineId: 'l2', mode: 'COPY' as const }],
    customerResolution: { mode: 'NO_CUSTOMER' as const },
    paymentMethodResolutions: [{ paymentId: 'pay-card', targetPaymentMethodId: 'pm-1' }],
  }

  it('POSTs /sales/:id/move with the Idempotency-Key header and parses the 201', async () => {
    vi.mocked(http.post).mockResolvedValueOnce({
      data: { originSaleId: 'sale-1', targetSaleId: 'sale-n', targetFolio: 'A-202612-000031', warnings: ['IMAGES_NOT_COPIED', 'NEGATIVE_STOCK', 3] },
    })
    const result = await saleMoveApi.move('sale-1', BODY, 'key-1')
    expect(http.post).toHaveBeenCalledTimes(1)
    expect(http.post).toHaveBeenCalledWith('/sales/sale-1/move', BODY, { headers: { 'Idempotency-Key': 'key-1' } })
    expect(result).toEqual({ originSaleId: 'sale-1', targetSaleId: 'sale-n', targetFolio: 'A-202612-000031', warnings: ['IMAGES_NOT_COPIED', 'NEGATIVE_STOCK'] })
  })

  it('a refusal keeps its details: changed[], missing{}, field/reason', async () => {
    vi.mocked(http.post).mockRejectedValueOnce(axiosError(409, { code: 'CONFLICT', changed: ['STOCK', 'TILLS', 'NOPE'] }))
    const conflict = await saleMoveApi.move('sale-1', BODY, 'k').catch((error) => error)
    expect(conflict).toBeInstanceOf(SaleMoveRequestError)
    expect(conflict).toMatchObject({ status: 409, code: 'CONFLICT', changed: ['STOCK', 'TILLS'] })

    vi.mocked(http.post).mockRejectedValueOnce(
      axiosError(400, { code: 'RESOLUTION_REQUIRED', missing: { lines: ['l2', 4], customer: true, payments: ['pay-card'] } }),
    )
    const missing = await saleMoveApi.move('sale-1', BODY, 'k').catch((error) => error)
    expect(missing).toMatchObject({ status: 400, code: 'RESOLUTION_REQUIRED', missing: { lines: ['l2'], customer: true, payments: ['pay-card'] } })

    vi.mocked(http.post).mockRejectedValueOnce(axiosError(400, { error: 'RESOLUTION_INVALID', field: 'productResolutions', reason: 'SKU_TAKEN' }))
    const invalid = await saleMoveApi.move('sale-1', BODY, 'k').catch((error) => error)
    expect(invalid).toMatchObject({ status: 400, code: 'RESOLUTION_INVALID', field: 'productResolutions', reason: 'SKU_TAKEN' })
  })

  it('a network failure has no status (the caller must confirm through the sale)', async () => {
    vi.mocked(http.post).mockRejectedValueOnce(Object.assign(new Error('Network Error'), { isAxiosError: true }))
    const error = await saleMoveApi.move('sale-1', BODY, 'k').catch((caught) => caught)
    expect(error).toMatchObject({ status: null, code: null })
  })

  it('a 201 without the new sale is read as malformed (never as a success)', async () => {
    vi.mocked(http.post).mockResolvedValueOnce({ data: { originSaleId: 'sale-1' } })
    const error = await saleMoveApi.move('sale-1', BODY, 'k').catch((caught) => caught)
    expect(error).toMatchObject({ status: 201, code: 'MOVE_RESULT_MALFORMED' })
  })
})

// ODD move-sale T3 item 8 (doc 79 §3.1): search a product of the destination for LINK_EXISTING.
describe('saleMoveApi.targetProducts (§3.1)', () => {
  beforeEach(() => vi.mocked(http.get).mockReset())

  it('GETs with the target, the trimmed text and the cursor; keeps only well-formed rows', async () => {
    vi.mocked(http.get).mockResolvedValueOnce({
      data: {
        items: [
          { productId: 'p1', name: 'Croquetas 2kg', variantId: null, variantName: null, sku: 'CRO-2', barcode: '750', linked: true, stock: -1 },
          { productId: 'p2', name: 'Collar', variantId: 'v1', variantName: 'M', sku: null, barcode: null, linked: false, stock: null },
          { name: 'sin id' },
        ],
        nextCursor: 'c2',
      },
    })
    const page = await saleMoveApi.targetProducts('sale-1', 'norte', '  croq ', 'c1')
    expect(http.get).toHaveBeenCalledWith('/sales/sale-1/move/target-products', { params: { targetTenantId: 'norte', q: 'croq', limit: 20, cursor: 'c1' } })
    expect(page).toEqual({
      items: [
        { productId: 'p1', name: 'Croquetas 2kg', variantId: null, variantName: null, sku: 'CRO-2', barcode: '750', linked: true, stock: -1 },
        { productId: 'p2', name: 'Collar', variantId: 'v1', variantName: 'M', sku: null, barcode: null, linked: false, stock: null },
      ],
      nextCursor: 'c2',
    })
  })

  it('a refusal keeps status and code', async () => {
    vi.mocked(http.get).mockRejectedValueOnce(axiosError(403, { code: 'NO_PERMISSION' }))
    await expect(saleMoveApi.targetProducts('sale-1', 'norte', 'x')).rejects.toMatchObject({ status: 403, code: 'NO_PERMISSION' })
  })
})
