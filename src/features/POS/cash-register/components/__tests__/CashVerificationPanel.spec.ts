/* eslint-disable @typescript-eslint/ban-ts-comment */
// @ts-nocheck — mounted SFC spec (repo convention; vitest resolves `.vue` through
// the Vue plugin while the plain TS server used by tooling cannot).
// CashVerificationPanel: independent-person only, access-gated, notes required on
// a difference, and the two differences rendered separately. The nested recount
// form is entered in HUMAN PESOS and its emitted payload stays in wire cents.
import { describe, expect, it } from 'vitest'
import { mountWithUApp } from '@/test/mountWithUApp'
import CashVerificationPanel from '../CashVerificationPanel.vue'
import type { CashComparison, CashSession, CashSessionDetail } from '../../interfaces/cash.types'

function makeSession(overrides: Partial<CashSession> = {}): CashSession {
  return {
    id: 's-1',
    tenantId: 't-1',
    registerId: 'r-1',
    status: 'SUBMITTED',
    cashierUserId: 'cashier-1',
    openingCents: 50000,
    frozenAt: '2026-10-07T18:30:00.000Z',
    drawerReleasedAt: null,
    blind: false,
    ...overrides,
  }
}

function makeDetail(overrides: Partial<CashSessionDetail> = {}): CashSessionDetail {
  return {
    session: makeSession(),
    register: { id: 'r-1', name: 'Caja principal', isActive: true },
    movements: [],
    counts: [],
    handovers: [],
    closing: null,
    channelSnapshot: [
      { channelKey: 'CASH', channelLabel: 'Efectivo', method: 'CASH', expectedCents: 157500 },
    ],
    ...overrides,
  }
}

const COMPARISON: CashComparison = {
  expectedCents: 157500,
  declaredCents: 158000,
  verifiedCents: 158300,
  declarationDifferenceCents: 500,
  verificationDifferenceCents: 300,
  verifiedVsExpectedDifferenceCents: 800,
  requiresDeclarationNotes: true,
  requiresVerificationNotes: true,
  hasDiscrepancy: true,
}

async function fillRecount(wrapper, value, notes) {
  await wrapper.get('[data-testid="cash-count-input-CASH"]').setValue(value)
  if (notes !== undefined) {
    await wrapper.get('[data-testid="cash-count-notes"]').setValue(notes)
  }
}

describe('CashVerificationPanel', () => {
  it('shows the access state without the derived verification abilities', () => {
    const wrapper = mountWithUApp(CashVerificationPanel, {
      props: { detail: makeDetail(), canVerify: false, currentUserId: 'verifier-2' },
    })
    expect(wrapper.find('[data-testid="cash-verification-forbidden"]').exists()).toBe(true)
    expect(wrapper.get('.hf-empty-state[data-kind="forbidden"]').text()).toContain(
      'Sin permiso para verificar',
    )
    expect(wrapper.find('[data-testid="cash-count-form"]').exists()).toBe(false)
  })

  it('blocks self-verification for the cashier', () => {
    const wrapper = mountWithUApp(CashVerificationPanel, {
      props: { detail: makeDetail(), canVerify: true, currentUserId: 'cashier-1' },
    })
    expect(wrapper.find('[data-testid="cash-verification-self"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="cash-count-form"]').exists()).toBe(false)
  })

  it('refuses to verify a session that is not SUBMITTED', () => {
    const wrapper = mountWithUApp(CashVerificationPanel, {
      props: {
        detail: makeDetail({ session: makeSession({ status: 'COUNTING', blind: true }) }),
        canVerify: true,
        currentUserId: 'verifier-2',
      },
    })
    expect(wrapper.find('[data-testid="cash-verification-state"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="cash-count-form"]').exists()).toBe(false)
  })

  it('renders the two differences as separate numbers', () => {
    const wrapper = mountWithUApp(CashVerificationPanel, {
      props: {
        detail: makeDetail(),
        canVerify: true,
        currentUserId: 'verifier-2',
        comparison: COMPARISON,
      },
    })
    expect(wrapper.get('[data-testid="cash-verification-declaration-difference"]').text()).toMatch(
      /5[.,]00/,
    )
    expect(wrapper.get('[data-testid="cash-verification-verification-difference"]').text()).toMatch(
      /3[.,]00/,
    )
  })

  it('shows no comparison figures before the recount (blind, D13)', () => {
    const wrapper = mountWithUApp(CashVerificationPanel, {
      props: { detail: makeDetail(), canVerify: true, currentUserId: 'verifier-2', comparison: null },
    })
    expect(wrapper.find('[data-testid="cash-verification-declared"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="cash-verification-expected"]').exists()).toBe(false)
    // The recount form is still there: this is the step that produces the comparison.
    expect(wrapper.find('[data-testid="cash-count-form"]').exists()).toBe(true)
  })

  it('a declare comparison still in memory (no recount yet) keeps the form, not the grid', () => {
    const wrapper = mountWithUApp(CashVerificationPanel, {
      props: {
        detail: makeDetail(),
        canVerify: true,
        currentUserId: 'verifier-2',
        comparison: { expectedCents: 157500, declaredCents: 158000, verifiedCents: null },
      },
    })
    expect(wrapper.find('[data-testid="cash-verification-expected"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="cash-count-form"]').exists()).toBe(true)
  })

  it('after the recount shows the original declaration per channel, read-only', () => {
    const wrapper = mountWithUApp(CashVerificationPanel, {
      props: {
        detail: makeDetail({
          counts: [
            {
              id: 'c-1',
              kind: 'DECLARATION',
              revision: 2,
              actorUserId: 'cashier-1',
              lines: [{ channelKey: 'CASH', amountCents: 158000 }],
              denominations: null,
              notes: null,
              createdAt: '2026-10-07T18:40:00.000Z',
            },
          ],
        }),
        canVerify: true,
        currentUserId: 'verifier-2',
        comparison: COMPARISON,
      },
    })
    const row = wrapper.get('[data-testid="cash-verification-row-CASH"]')
    expect(row.text()).toMatch(/1,580[.,]00/)
    expect(row.find('input').exists()).toBe(false)
    expect(wrapper.find('[data-testid="cash-count-form"]').exists()).toBe(false)
  })

  it('keeps the nested recount entry in pesos with an integer-cent payload', () => {
    const wrapper = mountWithUApp(CashVerificationPanel, {
      props: {
        detail: makeDetail(),
        canVerify: true,
        currentUserId: 'verifier-2',
      },
    })
    expect(wrapper.find('[data-testid="cash-count-input-CASH"]').attributes('inputmode')).toBe(
      'decimal',
    )
    expect(wrapper.text()).not.toMatch(/centavos/i)
  })
})

describe('CashVerificationPanel · direction A', () => {
  const props = () => ({
    detail: makeDetail({
      counts: [
        {
          id: 'c-1',
          kind: 'DECLARATION',
          revision: 1,
          actorUserId: 'cashier-1',
          lines: [{ channelKey: 'CASH', amountCents: 158000 }],
          denominations: null,
          notes: null,
          createdAt: '2026-10-07T18:40:00.000Z',
        },
      ],
    }),
    canVerify: true,
    currentUserId: 'verifier-2',
  })

  it('reads the original declaration first, read-only, before the second count', () => {
    const wrapper = mountWithUApp(CashVerificationPanel, { props: props() })
    const original = wrapper.get('[data-testid="cash-verification-original"]')
    expect(original.find('input').exists()).toBe(false)
    const html = wrapper.html()
    expect(html.indexOf('cash-verification-original')).toBeLessThan(html.indexOf('cash-count-form'))
  })

  it('shows a server error once, inside the recount summary', () => {
    const wrapper = mountWithUApp(CashVerificationPanel, {
      props: { ...props(), errorMessage: 'No puedes verificar tu propia sesión.' },
    })
    const error = wrapper.get('[data-testid="cash-verification-error"]')
    expect(error.element.closest('[role="alert"]')).not.toBeNull()
    expect(wrapper.text().split('No puedes verificar tu propia sesión.')).toHaveLength(2)
  })

  it('marks a non-zero difference in words (faltante / sobrante), never by color alone', () => {
    const wrapper = mountWithUApp(CashVerificationPanel, {
      props: { ...props(), comparison: COMPARISON },
    })
    expect(wrapper.get('[data-testid="cash-verification-declaration-difference"]').text()).toMatch(
      /sobrante/,
    )
  })
})

// ─── Audit wave 1: CAJA-01, CAJA-02, CAJA-03, CAJA-21, CAJA-26 (D13) ──────────
import { formatShortDateTime } from '@/core/shared/utils/dateTime.utils'

function declaration(revision: number, cents: number, notes: string | null, createdAt: string) {
  return {
    id: `d-${revision}`,
    kind: 'DECLARATION',
    revision,
    actorUserId: 'cashier-1',
    lines: [{ channelKey: 'CASH', amountCents: cents }],
    denominations: null,
    notes,
    createdAt,
  }
}

const VERIFICATION_COUNT = {
  id: 'v-1',
  kind: 'VERIFICATION',
  revision: 1,
  actorUserId: 'verifier-2',
  lines: [{ channelKey: 'CASH', amountCents: 158000 }],
  denominations: null,
  notes: null,
  createdAt: '2026-10-07T19:05:00.000Z',
}

describe('CashVerificationPanel · audit wave 1', () => {
  const base = (counts, sessionOverrides = {}) => ({
    detail: makeDetail({
      session: makeSession({ cashierDisplayName: 'Audit Cajero', expectedCashCents: 157500, differenceCents: 500, ...sessionOverrides }),
      counts,
    }),
    canVerify: true,
    currentUserId: 'verifier-2',
  })

  it('CAJA-01: once the detail carries a verification (e.g. after a reload) it is read-only, with no second submit', () => {
    const wrapper = mountWithUApp(CashVerificationPanel, {
      props: base([declaration(1, 158000, 'sobran 5', '2026-10-07T18:40:00.000Z'), VERIFICATION_COUNT]),
    })
    const done = wrapper.get('[data-testid="cash-verification-done"]')
    expect(done.text()).toContain('Verificación enviada')
    expect(done.text()).toContain(formatShortDateTime('2026-10-07T19:05:00.000Z'))
    expect(wrapper.find('[data-testid="cash-count-form"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="cash-count-submit"]').exists()).toBe(false)
    // The comparison comes from the detail itself, without the command response.
    expect(wrapper.get('[data-testid="cash-verification-declared"]').text()).toMatch(/1,580[.,]00/)
    expect(wrapper.get('[data-testid="cash-verification-verified"]').text()).toMatch(/1,580[.,]00/)
    expect(wrapper.get('[data-testid="cash-verification-expected"]').text()).toMatch(/1,575[.,]00/)
    expect(wrapper.get('[data-testid="cash-verification-declaration-difference"]').text()).toContain('sobrante')
    expect(wrapper.get('[data-testid="cash-verification-verification-difference"]').text()).toBe('Sin diferencia')
  })

  it('CAJA-01: the verified state also holds for a closed session', () => {
    const wrapper = mountWithUApp(CashVerificationPanel, {
      props: base([declaration(1, 158000, 'x', '2026-10-07T18:40:00.000Z'), VERIFICATION_COUNT], { status: 'CLOSED' }),
    })
    expect(wrapper.find('[data-testid="cash-verification-done"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="cash-verification-state"]').exists()).toBe(false)
  })

  it('CAJA-26 (D13): before the recount the declared amounts are hidden; who and when are shown', () => {
    const wrapper = mountWithUApp(CashVerificationPanel, {
      props: base([declaration(1, 158000, 'sobran 5', '2026-10-07T18:40:00.000Z')]),
    })
    const original = wrapper.get('[data-testid="cash-verification-original"]')
    expect(original.text()).toContain('Audit Cajero')
    expect(original.find('[data-testid="cash-verification-original-CASH"]').exists()).toBe(false)
    expect(wrapper.text()).not.toMatch(/1,580[.,]00/)
    expect(original.text()).toContain('después de enviar tu recuento')
    expect(wrapper.find('[data-testid="cash-count-form"]').exists()).toBe(true)
  })

  it('CAJA-21: the declaration time is the original revision, not the latest note', () => {
    const wrapper = mountWithUApp(CashVerificationPanel, {
      props: base([
        declaration(1, 158000, null, '2026-10-07T18:40:00.000Z'),
        declaration(2, 158000, 'nota posterior', '2026-10-07T18:58:00.000Z'),
      ]),
    })
    const original = wrapper.get('[data-testid="cash-verification-original"]')
    expect(original.text()).toContain(formatShortDateTime('2026-10-07T18:40:00.000Z'))
    expect(original.text()).not.toContain(formatShortDateTime('2026-10-07T18:58:00.000Z'))
  })

  it('CAJA-03: a declaration difference alone never makes the verifier note mandatory', async () => {
    const wrapper = mountWithUApp(CashVerificationPanel, {
      props: {
        ...base([declaration(1, 158000, 'sobran 5', '2026-10-07T18:40:00.000Z')]),
        // The declare response still in memory: no recount yet.
        comparison: { ...COMPARISON, verifiedCents: null, verificationDifferenceCents: null },
      },
    })
    expect(wrapper.find('[data-testid="cash-verification-notes-required"]').exists()).toBe(false)
    await fillRecount(wrapper, '1580.00')
    await wrapper.get('[data-testid="cash-count-form-element"]').trigger('submit')
    expect(wrapper.emitted('submit')[0][0]).toEqual({ lines: [{ channelKey: 'CASH', amountCents: 158000 }] })
  })

  it('CAJA-02: a declaration with a difference and no note says whose note is missing', () => {
    const wrapper = mountWithUApp(CashVerificationPanel, {
      props: base([declaration(1, 158000, null, '2026-10-07T18:40:00.000Z')]),
    })
    const callout = wrapper.get('[data-testid="cash-verification-declaration-note-missing"]')
    expect(callout.text()).toContain('Audit Cajero')
    expect(callout.text()).toContain('nota')
    // The amount of the difference stays hidden (blind recount).
    expect(callout.text()).not.toMatch(/5[.,]00/)
  })
})
