// ODD move-user-customer T4 (doc 80 §4; boards 03, 05, 07, 08): the rules of «Mover clientes a otra sucursal», one per test.
import { describe, expect, it } from 'vitest'
import { CustomerMoveBlockedError, CustomerMoveRequestError } from '../../api/customer-move.api'
import type { CustomerMoveEligibility, CustomerMovePreview } from '../../interfaces/customer-move.types'
import {
  buildCustomerMoveRequest,
  customerBlockerText,
  customerMoveFailureOf,
  customerMovePending,
  customerMoveFingerprint,
  effectiveMoveMode,
  moneyStaysText,
  movePreviewDeadline,
  moveDoneCopy,
  targetBlockerText,
  CUSTOMER_MOVE_PREVIEW_TTL_MS,
} from '../customerMove.utils'

const ELIGIBILITY: CustomerMoveEligibility = {
  mode: 'MOVE',
  canMove: true,
  money: { openDebtCents: 0, storeCreditCents: 0 },
  blockers: [],
  targets: [
    { tenantId: 'norte', name: 'Sucursal Norte', canMoveHere: true, blockers: [], linkedCustomerId: null, mode: null },
    { tenantId: 'sur', name: 'Sucursal Sur', canMoveHere: true, blockers: [], linkedCustomerId: 'c-sur', mode: null },
  ],
}

function preview(overrides: Partial<CustomerMovePreview> = {}): CustomerMovePreview {
  return {
    token: 'tok-1',
    expiresAt: null,
    copies: { data: true, fiscal: true, commercial: true, notes: true, addresses: 2, pets: 1 },
    targetMatches: [],
    quotations: [],
    staysInOrigin: { sales: 14, drafts: 1, openOrders: 0, backorders: 0, chatbotRequests: 0 },
    warnings: [],
    ...overrides,
  }
}

const VALID_REASON = { length: 20, valid: true, counter: '20 / 500' }
const CTX = { originName: 'Sucursal Centro', targetName: 'Sucursal Norte', customerName: 'Mariana Torres' }

describe('effectiveMoveMode (§4.1)', () => {
  it('money always means COPY_AND_LINK, whatever the destination', () => {
    expect(effectiveMoveMode({ ...ELIGIBILITY, mode: 'COPY_AND_LINK' }, ELIGIBILITY.targets[1]!)).toBe('COPY_AND_LINK')
  })
  it('a destination where it is already linked is USE_LINKED (mode or linkedCustomerId)', () => {
    expect(effectiveMoveMode(ELIGIBILITY, ELIGIBILITY.targets[1]!)).toBe('USE_LINKED')
    expect(effectiveMoveMode(ELIGIBILITY, { ...ELIGIBILITY.targets[0]!, mode: 'USE_LINKED' })).toBe('USE_LINKED')
  })
  it('otherwise MOVE', () => {
    expect(effectiveMoveMode(ELIGIBILITY, ELIGIBILITY.targets[0]!)).toBe('MOVE')
    expect(effectiveMoveMode(ELIGIBILITY, null)).toBe('MOVE')
  })
})

describe('buildCustomerMoveRequest (§4.3)', () => {
  it('MOVE without possible duplicates sends CREATE_NEW', () => {
    expect(buildCustomerMoveRequest(preview(), 'MOVE', null, '  Por error  ', 'norte')).toEqual({
      token: 'tok-1', targetTenantId: 'norte', reason: 'Por error', onDuplicate: { action: 'CREATE_NEW' },
    })
  })
  it('MOVE with a possible duplicate sends what the person chose', () => {
    const withMatch = preview({ targetMatches: [{ customerId: 'n-1', name: 'Mariana T.', matchedBy: ['phone'] }] })
    expect(buildCustomerMoveRequest(withMatch, 'MOVE', { action: 'LINK_EXISTING', customerId: 'n-1' }, 'Por error', 'norte').onDuplicate)
      .toEqual({ action: 'LINK_EXISTING', customerId: 'n-1' })
    expect(buildCustomerMoveRequest(withMatch, 'MOVE', { action: 'CREATE_NEW' }, 'Por error', 'norte').onDuplicate).toEqual({ action: 'CREATE_NEW' })
  })
  it('USE_LINKED never sends onDuplicate (the server answers 400)', () => {
    const body = buildCustomerMoveRequest(preview(), 'USE_LINKED', { action: 'CREATE_NEW' }, 'Por error', 'sur')
    expect('onDuplicate' in body).toBe(false)
  })
  it('the Idempotency-Key follows the body without the token', () => {
    const a = buildCustomerMoveRequest(preview(), 'MOVE', null, 'Por error', 'norte')
    const b = buildCustomerMoveRequest(preview({ token: 'tok-2' }), 'MOVE', null, 'Por error', 'norte')
    const c = buildCustomerMoveRequest(preview(), 'MOVE', null, 'Por otro error', 'norte')
    expect(customerMoveFingerprint(a)).toBe(customerMoveFingerprint(b))
    expect(customerMoveFingerprint(a)).not.toBe(customerMoveFingerprint(c))
  })
})

describe('customerMovePending (S11: nothing preselected)', () => {
  const withMatch = preview({ targetMatches: [{ customerId: 'n-1', name: 'Mariana T.', matchedBy: ['phone'] }] })
  it('a possible duplicate waits for a decision', () => {
    expect(customerMovePending(withMatch, 'MOVE', null, VALID_REASON, 'Sucursal Norte').map((item) => item.anchor)).toEqual(['duplicate'])
  })
  it('the reason (3–500) is pending until valid', () => {
    expect(customerMovePending(preview(), 'MOVE', null, { length: 2, valid: false, counter: '2 / 500' }, 'Sucursal Norte').map((item) => item.anchor)).toEqual(['reason'])
  })
  it('USE_LINKED asks no duplicate decision', () => {
    expect(customerMovePending(withMatch, 'USE_LINKED', null, VALID_REASON, 'Sucursal Norte')).toEqual([])
  })
  it('resolved → nothing pending', () => {
    expect(customerMovePending(withMatch, 'MOVE', { action: 'CREATE_NEW' }, VALID_REASON, 'Sucursal Norte')).toEqual([])
  })
})

describe('blockers in words (board 03)', () => {
  it('names only the money there is, never «$0.00»', () => {
    expect(moneyStaysText({ openDebtCents: 45000, storeCreditCents: 0 })).toBe('Debe $450.00 aquí')
    expect(moneyStaysText({ openDebtCents: 0, storeCreditCents: 8000 })).toBe('Tiene $80.00 de saldo a favor aquí')
    expect(moneyStaysText({ openDebtCents: 45000, storeCreditCents: 8000 })).toBe('Debe $450.00 y tiene $80.00 de saldo a favor aquí')
  })
  it('every customer blocker says why and never shows the code', () => {
    for (const code of ['NO_PERMISSION', 'ARCHIVED', 'ALREADY_MOVED', 'CUSTOMER_HAS_OPEN_DEBT', 'CUSTOMER_HAS_STORE_CREDIT', 'SOMETHING_NEW']) {
      const words = customerBlockerText({ code, message: null, cents: 100, movedTo: { tenantId: 'norte', name: 'Sucursal Norte' } }, CTX)
      expect(words).not.toMatch(/[A-Z]{3,}_/)
      expect(words.length).toBeGreaterThan(10)
    }
    expect(customerBlockerText({ code: 'ALREADY_MOVED', message: null, cents: null, movedTo: { tenantId: 'norte', name: 'Sucursal Norte' } }, CTX)).toContain('Sucursal Norte')
  })
  it('every destination blocker names the branch', () => {
    for (const code of ['NOT_A_MEMBER', 'NO_PERMISSION', 'TARGET_INACTIVE', 'SAME_BRANCH', 'OTHER']) {
      expect(targetBlockerText([{ code, message: null, cents: null, movedTo: null }], 'Sucursal Sur')).toMatch(/Sur|sucursal/)
    }
    expect(targetBlockerText([{ code: 'NO_PERMISSION', message: null, cents: null, movedTo: null }], 'Sucursal Sur')).toBe('Te falta el permiso «Mover clientes a otra sucursal» en Sucursal Sur.')
  })
})

describe('customerMoveFailureOf (every error code in words)', () => {
  const err = (status: number | null, code: string | null, changed: string[] = []) => new CustomerMoveRequestError(status, code, changed)
  const cases: Array<[string, unknown, string]> = [
    ['MOVE_BLOCKED', new CustomerMoveBlockedError([{ code: 'CUSTOMER_HAS_OPEN_DEBT', message: null, cents: 45000, movedTo: null }]), 'recheck'],
    ['CONFLICT', err(409, 'CONFLICT', ['quotations']), 'recheck'],
    ['MOVE_TOKEN_EXPIRED', err(409, 'MOVE_TOKEN_EXPIRED'), 'recheck'],
    ['MOVE_TOKEN_INVALID', err(400, 'MOVE_TOKEN_INVALID'), 'recheck'],
    ['CONCURRENT_UPDATE_CONFLICT', err(409, 'CONCURRENT_UPDATE_CONFLICT'), 'retry'],
    ['IDEMPOTENCY_KEY_REQUIRED', err(400, 'IDEMPOTENCY_KEY_REQUIRED'), 'retry'],
    ['IDEMPOTENCY_KEY_TOO_LONG', err(400, 'IDEMPOTENCY_KEY_TOO_LONG'), 'retry'],
    ['IDEMPOTENCY_KEY_REUSED', err(409, 'IDEMPOTENCY_KEY_REUSED'), 'retry'],
    ['INVALID_ARGUMENT', err(400, 'INVALID_ARGUMENT'), 'focus'],
    ['ALREADY_MOVED', err(409, 'ALREADY_MOVED'), 'none'],
    ['CUSTOMER_MOVED', err(409, 'CUSTOMER_MOVED'), 'none'],
    ['ARCHIVED', err(409, 'ARCHIVED'), 'none'],
    ['CUSTOMER_NOT_FOUND', err(404, 'CUSTOMER_NOT_FOUND'), 'none'],
    ['NO_PERMISSION', err(403, 'NO_PERMISSION'), 'none'],
    ['NOT_A_MEMBER', err(403, 'NOT_A_MEMBER'), 'none'],
    ['RESOLUTION_INVALID', err(400, 'RESOLUTION_INVALID'), 'recheck'],
    ['UNKNOWN', err(400, 'WHO_KNOWS'), 'retry'],
  ]
  it.each(cases)('%s → words and its own recovery', (_name, error, action) => {
    const failure = customerMoveFailureOf(error, CTX)
    expect(failure.action).toBe(action)
    expect(`${failure.title} ${failure.text}`).not.toMatch(/[A-Z]{3,}_[A-Z]/)
    expect(failure.title.length).toBeGreaterThan(5)
  })
  it('CONCURRENT_UPDATE_CONFLICT keeps the key (the server may replay it); a refusal does not', () => {
    expect(customerMoveFailureOf(err(409, 'CONCURRENT_UPDATE_CONFLICT'), CTX).refused).toBe(false)
    expect(customerMoveFailureOf(err(409, 'CONFLICT'), CTX).refused).toBe(true)
  })
  it('the blocking ones stop the move from this panel', () => {
    expect(customerMoveFailureOf(err(409, 'ALREADY_MOVED'), CTX).blocksMove).toBe(true)
    expect(customerMoveFailureOf(err(403, 'NO_PERMISSION'), CTX).text).toContain('«Mover clientes a otra sucursal»')
  })
  it('INVALID_ARGUMENT points at the reason', () => {
    expect(customerMoveFailureOf(err(400, 'INVALID_ARGUMENT'), CTX).focus).toBe('reason')
  })
})

describe('movePreviewDeadline (§3.2: 10 minutes)', () => {
  it('uses expiresAt when sane and 10 minutes from arrival otherwise', () => {
    const now = Date.parse('2026-12-15T20:00:00.000Z')
    expect(movePreviewDeadline('2026-12-15T20:10:00.000Z', now)).toBe(Date.parse('2026-12-15T20:10:00.000Z'))
    expect(movePreviewDeadline(null, now)).toBe(now + CUSTOMER_MOVE_PREVIEW_TTL_MS)
    expect(movePreviewDeadline('2026-12-15T19:00:00.000Z', now)).toBe(now + CUSTOMER_MOVE_PREVIEW_TTL_MS)
  })
})

describe('moveDoneCopy (board 08 state 11)', () => {
  it('says where it is and what happened to the quotations', () => {
    expect(moveDoneCopy({ customerName: 'Mariana Torres', targetName: 'Sucursal Norte', moved: 1, kept: 1 })).toEqual({
      title: 'Mariana Torres quedó en Sucursal Norte',
      description: '1 cotización pasó a Norte; 1 se quedó aquí.',
    })
    expect(moveDoneCopy({ customerName: 'Mariana Torres', targetName: 'Sucursal Norte', moved: 0, kept: 0 }).description).toBe('Aquí queda archivado y sus ventas siguen aquí.')
    expect(moveDoneCopy({ customerName: 'M', targetName: 'Sucursal Norte', moved: 2, kept: 0 }).description).toBe('2 cotizaciones pasaron a Norte.')
  })
})
