// ODD move-sale T2: the words of the move panel (doc 79 §2, §3, §6; boards 02-b, 04, 05).
import { describe, expect, it } from 'vitest'
import type { SaleMovePreview } from '../../interfaces/sale-move.types'
import {
  MOVE_REASON_MAX,
  MOVE_REASON_MIN,
  branchShortName,
  cashMovedCents,
  cashNotice,
  cashPaymentSplits,
  cashSplitText,
  moneySummary,
  moveBlockerCopy,
  movePending,
  previewDeadline,
  reconcileMoveChoices,
  reasonState,
  signedCount,
  stockLine,
  targetBlockerReason,
  type MoveChoices,
} from '../saleMove.utils'

const base: SaleMovePreview = {
  token: 't',
  expiresAt: '2026-12-14T20:10:00.000Z',
  saleId: 's1',
  folio: 'A-1',
  targetTenantId: 'norte',
  targetName: 'Sucursal Norte',
  nextFolio: 'A-31',
  warnings: [],
  lines: [
    { lineId: 'l1', name: 'Croquetas', variantName: null, quantity: 1, totalCents: 100, target: { status: 'LINKED', productId: 'p', variantId: null, stockOnHand: 6, stockAfter: 5, negativeWarning: false } },
    { lineId: 'l2', name: 'Collar', variantName: null, quantity: 1, totalCents: 100, target: { status: 'NOT_LINKED', options: ['COPY', 'LINK_EXISTING'], candidates: [{ productId: 'pc', variantId: null, name: 'Collar S', sku: 'K', barcode: null, matchedBy: ['SKU'], linked: false }] } },
  ],
  customer: { status: 'NOT_LINKED', targetCustomerId: null, name: 'Roberto', options: ['LINK_EXISTING', 'COPY', 'NO_CUSTOMER'], candidates: [{ customerId: 'c1', customerName: 'Roberto P.', branchName: 'Sucursal Norte', matchedBy: ['PHONE'], access: 'EDIT', linkable: true, linkReason: null, matchToken: 'mt' }] },
  payments: [
    { paymentId: 'cash', method: 'CASH', amountCents: 50000, originMethodName: null, targetMethodOptions: null },
    { paymentId: 'card', method: 'CARD_DEBIT', amountCents: 18900, originMethodName: 'Terminal', targetMethodOptions: [{ paymentMethodId: 'm1', name: 'Terminal', type: 'CARD_DEBIT', suggested: false }, { paymentMethodId: 'm2', name: 'Clip', type: 'CARD_DEBIT', suggested: true }] },
  ],
  originTill: { cashSessionId: 'o', status: 'OPEN', registerName: 'Caja 1' },
  targetTills: [{ cashSessionId: 'n1', registerName: 'Caja 1', openedBy: 'Ana' }],
  totals: { subtotalCents: 0, discountCents: 0, totalCents: 48900, paidCents: 68900, changeDueCents: 20000 },
}

const empty = (): MoveChoices => ({ lines: {}, customer: null, methods: {}, tillId: null })

describe('reason (3–500)', () => {
  it('counts trimmed characters and says what is missing', () => {
    expect(MOVE_REASON_MIN).toBe(3)
    expect(MOVE_REASON_MAX).toBe(500)
    expect(reasonState('')).toEqual({ length: 0, valid: false, counter: '0 / 500' })
    expect(reasonState('  ok  ')).toEqual({ length: 2, valid: false, counter: '2 / 500' })
    expect(reasonState('Error de sucursal').valid).toBe(true)
    expect(reasonState('x'.repeat(501)).valid).toBe(false)
  })
})

describe('branch names and figures', () => {
  it('drops the «Sucursal» prefix for sentences', () => {
    expect(branchShortName('Sucursal Norte')).toBe('Norte')
    expect(branchShortName('Matriz')).toBe('Matriz')
    expect(branchShortName(null)).toBe('la otra sucursal')
  })

  it('uses the typographic minus for negative counts', () => {
    expect(signedCount(-1)).toBe('−1')
    expect(signedCount(5)).toBe('5')
  })
})

describe('stock line (S6)', () => {
  it('reads before → after and warns in words when it goes negative', () => {
    expect(stockLine({ status: 'LINKED', productId: 'p', variantId: null, stockOnHand: 6, stockAfter: 5, negativeWarning: false }, 'Sucursal Norte')).toEqual({
      text: 'Stock 6 → 5', label: 'Stock en Norte: 6, quedará en 5', warning: null,
    })
    expect(stockLine({ status: 'LINKED', productId: 'p', variantId: null, stockOnHand: 0, stockAfter: -1, negativeWarning: true }, 'Sucursal Norte')).toEqual({
      text: 'Stock 0 → −1',
      label: 'Stock en Norte: 0, quedará en −1',
      warning: 'Norte tiene 0: quedará en −1. Se permite y queda el aviso en el kardex.',
    })
  })

  it('says when there is no figure to show', () => {
    expect(stockLine({ status: 'LINKED', productId: 'p', variantId: null, stockOnHand: null, stockAfter: null, negativeWarning: false }, 'Sucursal Norte')).toEqual({
      text: 'Sin stock que mostrar', label: 'No lleva stock en Norte o no puedes verlo', warning: null,
    })
  })
})

describe('cash (doc 79 §6)', () => {
  it('moves only what stayed in the drawer (paid minus change)', () => {
    expect(cashMovedCents(base)).toBe(30000)
    expect(cashMovedCents({ ...base, payments: [base.payments[1]!] })).toBe(0)
  })

  it('open origin till: expected cash goes down there and up in the chosen till', () => {
    expect(cashNotice(base, { originName: 'Sucursal Centro', tillName: 'Caja 1' })).toEqual({
      tone: 'warning',
      text: 'Centro esperará $300.00 menos en su caja y tu Caja 1 de Norte $300.00 más: asegúrate de que el efectivo esté ahí.',
    })
  })

  it('closed origin till: a correction after the cut, never a reopened cut', () => {
    expect(cashNotice({ ...base, originTill: { cashSessionId: 'o', status: 'CLOSED', registerName: 'Caja 1' } }, { originName: 'Sucursal Centro', tillName: 'Caja 1' })).toEqual({
      tone: 'warning',
      // T4 B1: the phase-3 sentence (the original cut never changes).
      text: 'El corte de Centro ya se cerró: la salida quedará como corrección después del corte; el corte original no cambia. Tu Caja 1 de Norte esperará $300.00 más: asegúrate de que el efectivo esté ahí.',
    })
  })

  it('no till movement or no cash: says so plainly', () => {
    expect(cashNotice({ ...base, originTill: null }, { originName: 'Sucursal Centro', tillName: 'Caja 1' })).toEqual({
      tone: 'neutral',
      text: 'Esta venta no dejó movimientos en ninguna caja: no se mueve dinero de caja.',
    })
    expect(cashNotice({ ...base, payments: [base.payments[1]!] }, { originName: 'Sucursal Centro', tillName: 'Caja 1' })).toBeNull()
  })

  it('without a chosen till, names the destination generically', () => {
    expect(cashNotice(base, { originName: 'Sucursal Centro', tillName: null })?.text).toBe(
      'Centro esperará $300.00 menos en su caja y tu caja de Norte $300.00 más: asegúrate de que el efectivo esté ahí.',
    )
  })
})

describe('blockers in words (board 05)', () => {
  it('every sale code has a title, a why and a next step, never the code', () => {
    for (const code of ['NOT_CONFIRMED', 'CANCELED', 'ALREADY_MOVED', 'INVOICED', 'HAS_REFUNDS', 'NOT_FULLY_PAID', 'HAS_LATER_PAYMENTS', 'STORE_CREDIT_PAID', 'IN_FULFILLMENT', 'HAS_LOTS', 'HAS_BULK', 'HAS_BACKORDERS', 'PENDING_REQUESTS', 'NO_PERMISSION']) {
      const copy = moveBlockerCopy({ code, message: 'x' }, 'sale', { originName: 'Sucursal Centro', targetName: 'Sucursal Norte' })
      expect(copy.title.length).toBeGreaterThan(3)
      expect(copy.next.length).toBeGreaterThan(3)
      expect(`${copy.title} ${copy.why} ${copy.next}`).not.toContain(code)
    }
    expect(moveBlockerCopy({ code: 'CANCELED', message: null }, 'sale', { originName: 'Sucursal Centro', targetName: null }).title).toBe('Está cancelada')
    expect(moveBlockerCopy({ code: 'NO_PERMISSION', message: null }, 'sale', { originName: 'Sucursal Centro', targetName: null }).title).toBe(
      'No tienes permiso para mover ventas en Sucursal Centro',
    )
  })

  it('target codes name the destination; the no-own-till one says how to fix it', () => {
    expect(moveBlockerCopy({ code: 'NO_OPEN_TILL_AT_TARGET', message: null }, 'target', { originName: 'Sucursal Centro', targetName: 'Sucursal Norte' })).toEqual({
      title: 'No tienes una caja abierta en Sucursal Norte',
      why: 'El dinero de la venta entra a una caja abierta tuya en Norte.',
      next: 'Abre tu caja en Sucursal Norte para mover esta venta; luego presiona «Revisar de nuevo».',
    })
    expect(moveBlockerCopy({ code: 'NO_PERMISSION', message: null }, 'target', { originName: 'Sucursal Centro', targetName: 'Sucursal Norte' }).title).toBe(
      'No tienes permiso para mover ventas en Sucursal Norte',
    )
  })

  it('a product blocker uses the server sentence that names the product', () => {
    const copy = moveBlockerCopy({ code: 'TARGET_PRODUCT_HAS_LOTS', message: '«Alimento» lleva lotes en el destino.' }, 'target', { originName: 'Sucursal Centro', targetName: 'Sucursal Norte' })
    expect(copy.title).toBe('Un producto lleva lotes en Sucursal Norte')
    expect(copy.why).toBe('«Alimento» lleva lotes en el destino.')
  })

  it('an unknown code still explains in words', () => {
    const copy = moveBlockerCopy({ code: 'SOMETHING_NEW', message: null }, 'sale', { originName: 'Sucursal Centro', targetName: null })
    expect(copy.title).toBe('No se puede mover por ahora')
    expect(copy.why).not.toContain('SOMETHING_NEW')
  })

  it('a disabled destination card says its reason in one sentence', () => {
    expect(targetBlockerReason([{ code: 'NO_OPEN_TILL_AT_TARGET', message: null }], 'Sucursal Norte')).toBe('Abre tu caja en Sucursal Norte para mover esta venta.')
    expect(targetBlockerReason([{ code: 'TARGET_INACTIVE', message: null }], 'Sucursal Sur')).toBe('Está desactivada: no recibe ventas.')
    expect(targetBlockerReason([{ code: 'NO_PERMISSION', message: null }], 'Sucursal Sur')).toBe(
      'No tienes permiso para mover ventas aquí. Pídelo a quien administra los permisos de Sucursal Sur.',
    )
    expect(targetBlockerReason([], 'Sucursal Sur')).toBe('')
  })
})

describe('choices across previews', () => {
  it('preselects the suggested method and the only till; never chooses a product or a customer', () => {
    const choices = reconcileMoveChoices(base, empty())
    expect(choices.methods).toEqual({ card: 'm2' })
    expect(choices.tillId).toBe('n1')
    expect(choices.lines).toEqual({})
    expect(choices.customer).toBeNull()
  })

  it('keeps the person’s choices that are still valid and drops the rest', () => {
    const kept = reconcileMoveChoices(base, {
      lines: { l2: { mode: 'LINK_EXISTING', targetProductId: 'pc' }, l1: { mode: 'COPY', targetProductId: null }, gone: { mode: 'COPY', targetProductId: null } },
      customer: { mode: 'LINK_EXISTING', targetCustomerId: 'c1', matchToken: 'old' },
      methods: { card: 'm1', gone: 'x' },
      tillId: 'n1',
    })
    expect(kept.lines).toEqual({ l2: { mode: 'LINK_EXISTING', targetProductId: 'pc' } })
    expect(kept.customer).toEqual({ mode: 'LINK_EXISTING', targetCustomerId: 'c1', matchToken: 'mt' })
    expect(kept.methods).toEqual({ card: 'm1' })

    const next: SaleMovePreview = {
      ...base,
      lines: [base.lines[0]!, { ...base.lines[1]!, target: { status: 'NOT_LINKED', options: ['COPY', 'LINK_EXISTING'], candidates: [] } }],
      customer: { ...base.customer, candidates: [] , options: ['COPY', 'NO_CUSTOMER'] },
      targetTills: [{ cashSessionId: 'n2', registerName: 'Caja 2', openedBy: null }, { cashSessionId: 'n3', registerName: 'Caja 3', openedBy: null }],
    }
    const dropped = reconcileMoveChoices(next, kept)
    // The candidate is gone: the line keeps the mode but asks for a product again.
    expect(dropped.lines).toEqual({ l2: { mode: 'LINK_EXISTING', targetProductId: null } })
    expect(dropped.customer).toBeNull()
    // Two tills: the person picks.
    expect(dropped.tillId).toBeNull()
  })

  it('a linked customer defaults to LINKED', () => {
    const linked = reconcileMoveChoices({ ...base, customer: { status: 'LINKED', targetCustomerId: 'c9', name: 'R', options: ['LINKED', 'NO_CUSTOMER'], candidates: [] } }, empty())
    expect(linked.customer).toEqual({ mode: 'LINKED', targetCustomerId: 'c9', matchToken: null })
  })
})

describe('pending items (footer, «Resolver»)', () => {
  it('lists what is missing, in order, with the section to go to', () => {
    const pending = movePending(base, reconcileMoveChoices(base, empty()), reasonState(''))
    expect(pending.map((item) => item.label)).toEqual(['Falta el motivo', 'Falta elegir qué hacer con «Collar»', 'Falta elegir qué hacer con el cliente'])
    expect(pending.map((item) => item.anchor)).toEqual(['reason', 'line-l2', 'customer'])
    expect(pending.every((item) => !item.blocking)).toBe(true)
  })

  it('a link without a product, a method without options and no own till are pending too', () => {
    const preview: SaleMovePreview = {
      ...base,
      payments: [{ ...base.payments[1]!, targetMethodOptions: [] }],
      targetTills: [],
    }
    const pending = movePending(
      preview,
      { lines: { l2: { mode: 'LINK_EXISTING', targetProductId: null } }, customer: { mode: 'COPY', targetCustomerId: null, matchToken: null }, methods: {}, tillId: null },
      reasonState('Error de sucursal'),
    )
    expect(pending.map((item) => [item.label, item.blocking])).toEqual([
      ['Falta elegir el producto de Norte para «Collar»', false],
      ['Norte no tiene un método para Tarjeta de débito', true],
      ['Abre tu caja en Sucursal Norte para mover esta venta', true],
    ])
  })

  it('T4 B1 (phase 3): a closed origin cut no longer blocks the move', () => {
    const choices: MoveChoices = { ...reconcileMoveChoices(base, empty()), lines: { l2: { mode: 'COPY', targetProductId: null } }, customer: { mode: 'NO_CUSTOMER', targetCustomerId: null, matchToken: null } }
    const closed = { ...base, originTill: { cashSessionId: 'o', status: 'CLOSED' as const, registerName: 'Caja 1' } }
    expect(movePending(closed, choices, reasonState('Error de sucursal'), 'Sucursal Centro')).toEqual([])
  })

  it('nothing pending when everything is chosen', () => {
    const choices: MoveChoices = { ...reconcileMoveChoices(base, empty()), lines: { l2: { mode: 'COPY', targetProductId: null } }, customer: { mode: 'NO_CUSTOMER', targetCustomerId: null, matchToken: null } }
    expect(movePending(base, choices, reasonState('Error de sucursal'))).toEqual([])
  })
})

describe('preview expiry (15 min, expiresAt)', () => {
  const received = Date.parse('2026-12-14T19:55:00.000Z')
  it('uses expiresAt when it is sane', () => {
    expect(previewDeadline('2026-12-14T20:10:00.000Z', received)).toBe(Date.parse('2026-12-14T20:10:00.000Z'))
  })
  it('falls back to 15 minutes from receipt with a missing or skewed clock', () => {
    expect(previewDeadline(null, received)).toBe(received + 15 * 60_000)
    expect(previewDeadline('2026-12-14T19:00:00.000Z', received)).toBe(received + 15 * 60_000)
    expect(previewDeadline('2026-12-15T19:00:00.000Z', received)).toBe(received + 15 * 60_000)
  })
})

// ODD move-sale T3 Part A (L7 findings L1, L2).
describe('L1: what each cash payment moves (tendered, change, moves)', () => {
  it('a cash payment with change says the tendered amount AND what moves', () => {
    const splits = cashPaymentSplits(base)
    expect(splits.get('cash')).toEqual({ tenderedCents: 50000, changeCents: 20000, movedCents: 30000 })
    expect(splits.has('card')).toBe(false)
    expect(cashSplitText(splits.get('cash')!)).toBe('Recibido $500.00 · cambio $200.00 · se mueve $300.00')
  })

  it('the change comes back from the cash payments in order (like the server)', () => {
    const two = {
      ...base,
      payments: [
        { paymentId: 'c1', method: 'CASH', amountCents: 30000, originMethodName: null, targetMethodOptions: null },
        { paymentId: 'c2', method: 'CASH', amountCents: 20000, originMethodName: null, targetMethodOptions: null },
      ],
      totals: { ...base.totals, changeDueCents: 40000 },
    }
    const splits = cashPaymentSplits(two)
    expect(splits.get('c1')).toEqual({ tenderedCents: 30000, changeCents: 30000, movedCents: 0 })
    expect(splits.get('c2')).toEqual({ tenderedCents: 20000, changeCents: 10000, movedCents: 10000 })
  })

  it('without change there is no extra line (the amount is what moves)', () => {
    const splits = cashPaymentSplits({ ...base, totals: { ...base.totals, changeDueCents: 0 } })
    expect(cashSplitText(splits.get('cash')!)).toBeNull()
  })
})

describe('L2: the «Dinero» line only claims what leaves the origin till', () => {
  const ctx = { originName: 'Sucursal Centro', tillName: 'Caja 1' }
  it('open origin till: per method, cash net of the change, never the tendered sum', () => {
    const text = moneySummary(base, ctx)
    expect(text).toBe(
      'Lo que esta venta dejó en Caja 1 de Centro (Efectivo $300.00, Tarjeta de débito $189.00) sale de su registro y entra al de tu Caja 1 de Norte. Un pago que no quedó registrado en esa caja no mueve dinero de caja.',
    )
    expect(text).not.toContain('$689.00')
  })

  it('no till movement: said in words, no amount claimed', () => {
    expect(moneySummary({ ...base, originTill: null }, ctx)).toBe(
      'Esta venta no dejó movimientos en ninguna caja de Centro: los pagos quedan registrados en tu Caja 1 de Norte sin mover dinero de caja.',
    )
  })

  it('closed origin cut (T4 B1, phase 3): a correction after the cut, with what leaves the till', () => {
    expect(moneySummary({ ...base, originTill: { cashSessionId: 'o', status: 'CLOSED', registerName: 'Caja 1' } }, ctx)).toBe(
      'Lo que esta venta dejó en Caja 1 de Centro (Efectivo $300.00, Tarjeta de débito $189.00) sale como corrección después del corte y entra al registro de tu Caja 1 de Norte. El corte de Centro ya se cerró: la salida quedará como corrección después del corte; el corte original no cambia.',
    )
  })
})

// ODD move-sale T3 item 8 (doc 79 §3, §3.1): LINK_EXISTING accepts any readable product of the destination.
describe('a product found by search survives a new preview', () => {
  it('keeps a searched pick (with its name) even when it is not a candidate', () => {
    const previous: MoveChoices = { ...empty(), lines: { l2: { mode: 'LINK_EXISTING', targetProductId: 'p-searched', targetName: 'Collar Kong · M' } } }
    expect(reconcileMoveChoices(base, previous).lines.l2).toEqual({ mode: 'LINK_EXISTING', targetProductId: 'p-searched', targetName: 'Collar Kong · M' })
  })
  it('an unknown id without a name (not from search) is still dropped', () => {
    const previous: MoveChoices = { ...empty(), lines: { l2: { mode: 'LINK_EXISTING', targetProductId: 'gone' } } }
    expect(reconcileMoveChoices(base, previous).lines.l2).toEqual({ mode: 'LINK_EXISTING', targetProductId: null })
  })
})
