/**
 * D18 (handoff 56 §12.2): `promotionNotices` only comes on draft responses that recomputed
 * promotions; a plain re-read of `GET /sales/drafts` answers `[]`. The notice the cashier just got
 * stays while the draft did not change since (same `updatedAt`), and goes once it changed.
 */
import { describe, expect, it } from 'vitest'
import { mergeDraftListWithCache } from '../useSalesDrafts'
import type { Sale } from '../../interfaces/sale.types'

const NOTICE = {
  code: 'PROMOTION_CAPACITY_PARTIAL',
  promotionId: 'promo-20',
  title: 'Promo 20 %',
  remainingUnits: 3,
  requestedUnits: 5,
  appliedUnits: 3,
}

function draft(extra: Record<string, unknown> = {}): Sale {
  return {
    id: 'sale-1',
    userId: 'u',
    status: 'DRAFT',
    items: [],
    createdAt: '2026-12-05T10:00:00.000Z',
    updatedAt: '2026-12-05T10:05:00.000Z',
    ...extra,
  } as unknown as Sale
}

describe('mergeDraftListWithCache — promotion notices (D18)', () => {
  it('keeps the cached notice when the re-read draft did not change', () => {
    const [merged] = mergeDraftListWithCache([draft({ promotionNotices: [] })], [draft({ promotionNotices: [NOTICE] })])
    expect(merged!.promotionNotices).toEqual([NOTICE])
  })

  it('drops the cached notice once the draft changed', () => {
    const [merged] = mergeDraftListWithCache(
      [draft({ promotionNotices: [], updatedAt: '2026-12-05T10:09:00.000Z' })],
      [draft({ promotionNotices: [NOTICE] })],
    )
    expect(merged!.promotionNotices).toEqual([])
  })

  it('a fresh response that carries its own notices wins', () => {
    const other = { ...NOTICE, appliedUnits: 2, remainingUnits: 2 }
    const [merged] = mergeDraftListWithCache([draft({ promotionNotices: [other] })], [draft({ promotionNotices: [NOTICE] })])
    expect(merged!.promotionNotices).toEqual([other])
  })
})
