// Audit wave 1 (CAJA-01/02/07/09/21): the reconciliation rules read only from
// the session detail, so a reload shows the same state as the command response.
import { describe, expect, it } from 'vitest'
import {
  channelReconciliation,
  declarationNotesMissing,
  latestCount,
  originalDeclaration,
} from '../cashRules'
import type { CashSessionDetail } from '../../interfaces/cash.types'

function count(kind: 'DECLARATION' | 'VERIFICATION', revision: number, lines: [string, number][], notes: string | null = null, createdAt = `2026-12-05T14:5${revision}:00.000Z`) {
  return {
    id: `${kind}-${revision}`,
    kind,
    revision,
    actorUserId: kind === 'DECLARATION' ? 'cashier-1' : 'verifier-2',
    lines: lines.map(([channelKey, amountCents]) => ({ channelKey, amountCents })),
    denominations: null,
    notes,
    createdAt,
  }
}

function detail(overrides: Partial<CashSessionDetail> = {}): CashSessionDetail {
  return {
    session: {
      id: 's-1',
      tenantId: 't-1',
      registerId: 'r-1',
      status: 'SUBMITTED',
      cashierUserId: 'cashier-1',
      openingCents: 50000,
      frozenAt: '2026-12-05T14:50:00.000Z',
      drawerReleasedAt: null,
      blind: false,
      expectedCashCents: 87350,
      differenceCents: -1000,
    },
    register: { id: 'r-1', name: 'Audit Caja A', isActive: true },
    movements: [],
    counts: [],
    handovers: [],
    closing: null,
    channelSnapshot: [
      { channelKey: 'CASH', channelLabel: 'Efectivo', method: 'CASH', expectedCents: 87350 },
      { channelKey: 'PM:debit', channelLabel: 'Tarjeta de débito', method: 'CARD_DEBIT', expectedCents: 24900 },
    ],
    ...overrides,
  }
}

describe('cash reconciliation rules', () => {
  it('picks the latest revision of a count kind and the original declaration', () => {
    const d = detail({
      counts: [
        count('DECLARATION', 1, [['CASH', 86350]], 'faltan 10'),
        count('DECLARATION', 2, [['CASH', 86350]], 'nota posterior'),
      ],
    })
    expect(latestCount(d, 'DECLARATION')?.revision).toBe(2)
    expect(originalDeclaration(d)?.revision).toBe(1)
    expect(latestCount(d, 'VERIFICATION')).toBeNull()
  })

  it('reconciles every frozen channel: expected, declared, verified and both differences', () => {
    const rows = channelReconciliation(
      detail({
        counts: [
          count('DECLARATION', 1, [['CASH', 86350], ['PM:debit', 24900]]),
          count('VERIFICATION', 1, [['CASH', 86450], ['PM:debit', 24900]], 'un billete'),
        ],
      }),
    )
    expect(rows).toEqual([
      {
        channelKey: 'CASH',
        channelLabel: 'Efectivo',
        expectedCents: 87350,
        declaredCents: 86350,
        verifiedCents: 86450,
        declarationDifferenceCents: -1000,
        verificationDifferenceCents: 100,
      },
      {
        channelKey: 'PM:debit',
        channelLabel: 'Tarjeta de débito',
        expectedCents: 24900,
        declaredCents: 24900,
        verifiedCents: 24900,
        declarationDifferenceCents: 0,
        verificationDifferenceCents: 0,
      },
    ])
  })

  it('never reconciles a blind window', () => {
    const blind = detail({ counts: [count('DECLARATION', 1, [['CASH', 1]])] })
    blind.session.blind = true
    expect(channelReconciliation(blind)).toEqual([])
  })

  it('flags a submitted declaration with a difference and no note (the verifier would be blocked)', () => {
    expect(
      declarationNotesMissing(detail({ counts: [count('DECLARATION', 1, [['CASH', 86350], ['PM:debit', 24900]])] })),
    ).toBe(true)
  })

  it('a later note satisfies the rule; a declaration without difference never needs one', () => {
    expect(
      declarationNotesMissing(
        detail({
          counts: [
            count('DECLARATION', 1, [['CASH', 86350], ['PM:debit', 24900]]),
            count('DECLARATION', 2, [['CASH', 86350], ['PM:debit', 24900]], 'faltan 10 de cambio'),
          ],
        }),
      ),
    ).toBe(false)
    const even = detail({ counts: [count('DECLARATION', 1, [['CASH', 87350], ['PM:debit', 24900]])] })
    even.session.differenceCents = 0
    expect(declarationNotesMissing(even)).toBe(false)
  })

  it('any channel difference counts, not only cash', () => {
    const cardOnly = detail({ counts: [count('DECLARATION', 1, [['CASH', 87350], ['PM:debit', 20000]])] })
    cardOnly.session.differenceCents = 0
    expect(declarationNotesMissing(cardOnly)).toBe(true)
  })
})
