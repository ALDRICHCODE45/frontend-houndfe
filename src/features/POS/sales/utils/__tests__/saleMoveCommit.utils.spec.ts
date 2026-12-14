// ODD move-sale T3 (doc 79 §4, §11; board 04 states 11–17, board 07 states 4–5): the move request,
// its idempotency fingerprint and every refusal in words.
import { describe, expect, it } from 'vitest'
import type { SaleMovePreview } from '../../interfaces/sale-move.types'
import { SaleMoveBlockedError, SaleMoveRequestError } from '../../api/saleMove.api'
import { buildMoveRequest, moveFailureOf, moveFingerprint, needsSaleCheck } from '../saleMoveCommit.utils'
import type { MoveChoices } from '../saleMove.utils'

const preview: SaleMovePreview = {
  token: 'tok-1',
  expiresAt: null,
  saleId: 's1',
  folio: 'A-1',
  targetTenantId: 'norte',
  targetName: 'Sucursal Norte',
  nextFolio: 'A-31',
  warnings: [],
  lines: [
    { lineId: 'l1', name: 'Croquetas', variantName: null, quantity: 1, totalCents: 100, target: { status: 'LINKED', productId: 'p', variantId: null, stockOnHand: 1, stockAfter: 0, negativeWarning: false } },
    { lineId: 'l2', name: 'Collar', variantName: null, quantity: 1, totalCents: 100, target: { status: 'NOT_LINKED', options: ['COPY', 'LINK_EXISTING'], candidates: [] } },
    { lineId: 'l3', name: 'Shampoo', variantName: null, quantity: 1, totalCents: 100, target: { status: 'NOT_LINKED', options: ['COPY', 'LINK_EXISTING'], candidates: [] } },
  ],
  customer: { status: 'NOT_LINKED', targetCustomerId: null, name: 'Roberto', options: ['LINK_EXISTING', 'COPY', 'NO_CUSTOMER'], candidates: [] },
  payments: [
    { paymentId: 'cash', method: 'CASH', amountCents: 300, originMethodName: null, targetMethodOptions: null },
    { paymentId: 'card', method: 'CARD_DEBIT', amountCents: 189, originMethodName: 'T', targetMethodOptions: [{ paymentMethodId: 'm1', name: 'T', type: 'CARD_DEBIT', suggested: true }] },
  ],
  originTill: { cashSessionId: 'o', status: 'OPEN', registerName: 'Caja 1' },
  targetTills: [{ cashSessionId: 'n1', registerName: 'Caja 2', openedBy: 'Ana' }],
  totals: { subtotalCents: 0, discountCents: 0, totalCents: 489, paidCents: 489, changeDueCents: 0 },
}

const choices: MoveChoices = {
  lines: { l2: { mode: 'COPY', targetProductId: null }, l3: { mode: 'LINK_EXISTING', targetProductId: 'pn3' } },
  customer: { mode: 'LINK_EXISTING', targetCustomerId: 'cn', matchToken: 'mt' },
  methods: { card: 'm1' },
  tillId: 'n1',
}

const ctx = { originName: 'Sucursal Centro', targetName: 'Sucursal Norte', preview }

describe('the move body (§4, §11)', () => {
  it('only the decisions the server asks for: NOT_LINKED lines, the customer, non-cash payments, the till', () => {
    expect(buildMoveRequest(preview, choices, '  Se registró en Centro por error  ', 'norte')).toEqual({
      targetTenantId: 'norte',
      targetCashSessionId: 'n1',
      reason: 'Se registró en Centro por error',
      token: 'tok-1',
      productResolutions: [{ lineId: 'l2', mode: 'COPY' }, { lineId: 'l3', mode: 'LINK_EXISTING', targetProductId: 'pn3' }],
      customerResolution: { mode: 'LINK_EXISTING', targetCustomerId: 'cn', matchToken: 'mt' },
      paymentMethodResolutions: [{ paymentId: 'card', targetPaymentMethodId: 'm1' }],
    })
  })

  it('a linked customer goes as LINKED, no customer sends nothing', () => {
    const linked = buildMoveRequest({ ...preview, customer: { ...preview.customer, status: 'LINKED', targetCustomerId: 'x' } }, { ...choices, customer: { mode: 'LINKED', targetCustomerId: 'x', matchToken: null } }, 'abc', 'norte')
    expect(linked.customerResolution).toEqual({ mode: 'LINKED' })
    const none = buildMoveRequest({ ...preview, customer: { status: 'NONE', targetCustomerId: null, name: null, options: [], candidates: [] } }, { ...choices, customer: null }, 'abc', 'norte')
    expect(none.customerResolution).toBeUndefined()
  })

  it('the fingerprint ignores the token (a new preview of the same decisions is the same move) and follows every decision', () => {
    const body = buildMoveRequest(preview, choices, 'abc', 'norte')
    expect(moveFingerprint({ ...body, token: 'tok-2' })).toBe(moveFingerprint(body))
    expect(moveFingerprint({ ...body, reason: 'abcd' })).not.toBe(moveFingerprint(body))
    expect(moveFingerprint({ ...body, targetCashSessionId: 'n2' })).not.toBe(moveFingerprint(body))
  })
})

describe('refusals in words, never a resend (board 04/07)', () => {
  const failure = (error: unknown) => moveFailureOf(error, ctx)

  it('409 CONFLICT names what changed and asks to review again', () => {
    const f = failure(new SaleMoveRequestError(409, 'CONFLICT', 'x', { changed: ['STOCK', 'TILLS'] }))
    expect(f).toMatchObject({ action: 'recheck', changed: ['STOCK', 'TILLS'], refused: true })
    expect(f.title).toBe('La venta cambió mientras revisabas: revisa de nuevo')
    expect(f.text).toBe('Cambió el stock y las cajas. No se movió nada. Tu motivo y tus elecciones siguen aquí.')
  })

  it('token expired or invalid → «Revisar de nuevo»', () => {
    expect(failure(new SaleMoveRequestError(409, 'MOVE_TOKEN_EXPIRED'))).toMatchObject({ action: 'recheck', title: 'Esta vista previa ya venció' })
    expect(failure(new SaleMoveRequestError(400, 'MOVE_TOKEN_INVALID'))).toMatchObject({ action: 'recheck', title: 'Esta vista previa ya no sirve para mover' })
  })

  it('RESOLUTION_REQUIRED names what is missing and focuses the first one', () => {
    const f = failure(new SaleMoveRequestError(400, 'RESOLUTION_REQUIRED', 'x', { missing: { lines: ['l3'], customer: true, payments: [] } }))
    expect(f).toMatchObject({ action: 'focus', focus: 'line-l3' })
    expect(f.text).toBe('Falta decidir: «Shampoo» y el cliente. No se movió nada.')
    expect(failure(new SaleMoveRequestError(400, 'RESOLUTION_REQUIRED', 'x', { missing: { lines: [], customer: false, payments: ['card'] } }))).toMatchObject({ focus: 'pay-card' })
  })

  it('RESOLUTION_INVALID says which choice and why', () => {
    const f = failure(new SaleMoveRequestError(400, 'RESOLUTION_INVALID', 'x', { field: 'productResolutions', reason: 'SKU_TAKEN' }))
    expect(f).toMatchObject({ action: 'focus', focus: 'products' })
    expect(f.title).toBe('No se pudo usar lo que elegiste para un producto')
    expect(f.text).toBe('Sucursal Norte ya tiene un producto con ese SKU: vincúlalo en lugar de copiarlo. No se movió nada.')
    expect(failure(new SaleMoveRequestError(400, 'RESOLUTION_INVALID', 'x', { field: 'customerResolution', reason: 'MATCH_TOKEN_EXPIRED' }))).toMatchObject({ focus: 'customer', action: 'recheck' })
  })

  it('TARGET_TILL_CLOSED refreshes the tills; the origin closed cut cannot move yet', () => {
    expect(failure(new SaleMoveRequestError(409, 'TARGET_TILL_CLOSED'))).toMatchObject({
      action: 'refresh',
      title: 'Caja 2 de Norte se cerró mientras revisabas',
    })
    const origin = failure(new SaleMoveRequestError(409, 'ORIGIN_TILL_CLOSED_NOT_YET_SUPPORTED'))
    expect(origin).toMatchObject({ action: 'none', blocksMove: true })
    expect(origin.text).toContain('El corte de Centro ya se cerró: por ahora no se puede mover; pronto se podrá como corrección después del corte')
  })

  it('CONCURRENT_UPDATE_CONFLICT and IDEMPOTENCY_* are a new attempt by hand', () => {
    expect(failure(new SaleMoveRequestError(409, 'CONCURRENT_UPDATE_CONFLICT'))).toMatchObject({ action: 'retry', title: 'No se pudo mover porque otra operación usaba estos datos' })
    const idem = failure(new SaleMoveRequestError(409, 'IDEMPOTENCY_KEY_REUSED'))
    expect(idem).toMatchObject({ action: 'retry', title: 'No se pudo mover la venta' })
    expect(idem.text).not.toMatch(/idempotency|clave/i)
  })

  it('ALREADY_MOVED, MOVE_BLOCKED and 404 are said; nothing to retry', () => {
    expect(failure(new SaleMoveRequestError(409, 'ALREADY_MOVED'))).toMatchObject({ action: 'none', blocksMove: true, title: 'Esta venta ya se movió' })
    const blocked = failure(new SaleMoveBlockedError(['HAS_REFUNDS'], [{ code: 'HAS_REFUNDS', message: null }]))
    expect(blocked).toMatchObject({ action: 'recheck', title: 'Ya no se puede mover a Sucursal Norte' })
    expect(blocked.text).toContain('Tiene una devolución o reembolso')
    expect(failure(new SaleMoveRequestError(404, 'SALE_NOT_FOUND'))).toMatchObject({ action: 'none', blocksMove: true })
  })

  it('every refusal is marked refused (the next attempt gets a new key)', () => {
    expect(failure(new SaleMoveRequestError(400, 'INVALID_ARGUMENT'))).toMatchObject({ refused: true, focus: 'reason' })
  })

  it('no answer, a 5xx or a malformed 201 must be confirmed through the sale before saying anything', () => {
    expect(needsSaleCheck(new SaleMoveRequestError(null, null))).toBe(true)
    expect(needsSaleCheck(new SaleMoveRequestError(502, null))).toBe(true)
    expect(needsSaleCheck(new SaleMoveRequestError(201, 'MOVE_RESULT_MALFORMED'))).toBe(true)
    expect(needsSaleCheck(new SaleMoveRequestError(409, 'CONFLICT'))).toBe(false)
    expect(needsSaleCheck(new SaleMoveBlockedError([], []))).toBe(false)
  })
})
