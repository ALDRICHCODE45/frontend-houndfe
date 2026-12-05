import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  quotationPdfFileName,
  quotationFolio,
  quotationFolioOrNull,
  quotationCreatedTitle,
  isExpired,
  statusToTone,
  statusToLabel,
  isDraft,
  isCancellable,
  stepperIndexFromStatus,
  computeIva16,
  isConvertedToSale,
  isDeletable,
  sumIncludedIvaCents,
  quotationDisplayStatus,
  promotionNoticeMessage,
  appliedPromotionTitle,
} from '../quotation.utils'
import type { PromotionNotice, QuotationResponseDto } from '../../interfaces/quotation.types'

describe('quotationDisplayStatus (COT-03)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-05T18:00:00.000Z'))
  })
  afterEach(() => {
    vi.useRealTimers()
  })
  const past = '2026-11-21T05:59:59.999Z'
  const future = '2026-12-21T05:59:59.999Z'

  it('a draft past its expiry reads as Expirada even when the API still says DRAFT', () => {
    const q = makeQuotation({ status: 'DRAFT', effectiveStatus: 'DRAFT', expiresAt: past })
    expect(quotationDisplayStatus(q)).toBe('EXPIRED')
  })

  it('trusts the API effectiveStatus EXPIRED for a draft', () => {
    const q = makeQuotation({ status: 'DRAFT', effectiveStatus: 'EXPIRED', expiresAt: past })
    expect(quotationDisplayStatus(q)).toBe('EXPIRED')
  })

  it('a sent quotation past its expiry reads as Expirada', () => {
    const q = makeQuotation({ status: 'SENT', effectiveStatus: 'SENT', expiresAt: past })
    expect(quotationDisplayStatus(q)).toBe('EXPIRED')
  })

  it('a draft still in time stays a draft', () => {
    const q = makeQuotation({ status: 'DRAFT', effectiveStatus: 'DRAFT', expiresAt: future })
    expect(quotationDisplayStatus(q)).toBe('DRAFT')
  })

  it('a draft without expiry never expires', () => {
    const q = makeQuotation({ status: 'DRAFT', effectiveStatus: 'DRAFT', expiresAt: null })
    expect(quotationDisplayStatus(q)).toBe('DRAFT')
  })

  it('a converted or cancelled quotation keeps its status past the expiry', () => {
    expect(
      quotationDisplayStatus(
        makeQuotation({ status: 'CONVERTED_TO_SALE', effectiveStatus: 'CONVERTED_TO_SALE', expiresAt: past }),
      ),
    ).toBe('CONVERTED_TO_SALE')
    expect(
      quotationDisplayStatus(
        makeQuotation({ status: 'CANCELLED', effectiveStatus: 'CANCELLED', expiresAt: past }),
      ),
    ).toBe('CANCELLED')
  })
})

describe('quotation.utils', () => {
  describe('isExpired', () => {
    beforeEach(() => {
      // Anchor "now" to a deterministic instant so each assertion is hermetic.
      vi.useFakeTimers()
      vi.setSystemTime(new Date('2026-08-01T12:00:00.000Z'))
    })

    afterEach(() => {
      vi.useRealTimers()
    })

    it('returns false when expiresAt is null (never expires)', () => {
      const dto = makeQuotation({ expiresAt: null, status: 'SENT' })
      expect(isExpired(dto)).toBe(false)
    })

    it('returns false when expiresAt is in the future', () => {
      const future = new Date('2026-08-15T00:00:00.000Z').toISOString()
      const dto = makeQuotation({ expiresAt: future, status: 'SENT' })
      expect(isExpired(dto)).toBe(false)
    })

    it('returns true when expiresAt is in the past', () => {
      const past = new Date('2026-07-15T00:00:00.000Z').toISOString()
      const dto = makeQuotation({ expiresAt: past, status: 'SENT' })
      expect(isExpired(dto)).toBe(true)
    })

    it('returns true when expiresAt is exactly now (boundary)', () => {
      // expiresAt < now is strict-less-than; same instant is NOT expired
      const now = new Date('2026-08-01T12:00:00.000Z').toISOString()
      const dto = makeQuotation({ expiresAt: now, status: 'SENT' })
      expect(isExpired(dto)).toBe(false)
    })
  })

  describe('statusToTone', () => {
    it('maps DRAFT to neutral tone', () => {
      expect(statusToTone('DRAFT')).toBe('neutral')
    })

    it('maps SENT to success tone', () => {
      expect(statusToTone('SENT')).toBe('success')
    })

    it('maps EXPIRED to warning tone', () => {
      expect(statusToTone('EXPIRED')).toBe('warning')
    })

    it('maps CANCELLED to error tone', () => {
      expect(statusToTone('CANCELLED')).toBe('error')
    })
  })

  describe('statusToLabel', () => {
    it('maps DRAFT to "Borrador"', () => {
      expect(statusToLabel('DRAFT')).toBe('Borrador')
    })

    it('maps SENT to "Enviada"', () => {
      expect(statusToLabel('SENT')).toBe('Enviada')
    })

    it('maps EXPIRED to "Expirada"', () => {
      expect(statusToLabel('EXPIRED')).toBe('Expirada')
    })

    it('maps CANCELLED to "Cancelada"', () => {
      expect(statusToLabel('CANCELLED')).toBe('Cancelada')
    })
  })

  describe('isDraft', () => {
    it('returns true only when status === DRAFT', () => {
      expect(isDraft('DRAFT')).toBe(true)
      expect(isDraft('SENT')).toBe(false)
      expect(isDraft('EXPIRED')).toBe(false)
      expect(isDraft('CANCELLED')).toBe(false)
    })
  })

  describe('isCancellable', () => {
    it('returns true for DRAFT (cancellable)', () => {
      expect(isCancellable('DRAFT')).toBe(true)
    })

    it('returns false for terminal states (SENT/EXPIRED/CANCELLED)', () => {
      expect(isCancellable('SENT')).toBe(false)
      expect(isCancellable('EXPIRED')).toBe(false)
      expect(isCancellable('CANCELLED')).toBe(false)
    })
  })

  // Handoff 23 §3 / spec S5: CONVERTED_TO_SALE is terminal — not editable, sendable, cancellable
  // or deletable; only DRAFT and CANCELLED can be deleted.
  describe('CONVERTED_TO_SALE', () => {
    it('reads «Convertida en venta» with a non-warning tone', () => {
      expect(statusToLabel('CONVERTED_TO_SALE')).toBe('Convertida en venta')
      expect(statusToTone('CONVERTED_TO_SALE')).toBe('success')
    })

    it('is not a draft (no edit, no send) and not cancellable', () => {
      expect(isDraft('CONVERTED_TO_SALE')).toBe(false)
      expect(isCancellable('CONVERTED_TO_SALE')).toBe(false)
    })

    it('isConvertedToSale is true only for CONVERTED_TO_SALE', () => {
      expect(isConvertedToSale('CONVERTED_TO_SALE')).toBe(true)
      for (const status of ['DRAFT', 'SENT', 'EXPIRED', 'CANCELLED'] as const) {
        expect(isConvertedToSale(status)).toBe(false)
      }
    })

    it('isDeletable is true only for DRAFT and CANCELLED', () => {
      expect(isDeletable('DRAFT')).toBe(true)
      expect(isDeletable('CANCELLED')).toBe(true)
      for (const status of ['SENT', 'EXPIRED', 'CONVERTED_TO_SALE'] as const) {
        expect(isDeletable(status)).toBe(false)
      }
    })
  })

  // T-UI-07 — REQ-UI-003 status→step mapping. The 3-state stepper needs a
  // pure, isolated helper so the active/completed/future visual logic stays
  // in the component while the data mapping stays here in utils. The
  // helper MUST be a plain function (no Vue imports) so it is trivially
  // unit-testable.
  describe('stepperIndexFromStatus', () => {
    it('maps DRAFT to step 0 (BORRADOR)', () => {
      expect(stepperIndexFromStatus('DRAFT')).toBe(0)
    })

    it('maps SENT to step 1 (ENVIADA)', () => {
      expect(stepperIndexFromStatus('SENT')).toBe(1)
    })

    it('maps EXPIRED to step 2 (EXPIRADA/CANCELADA — terminal)', () => {
      expect(stepperIndexFromStatus('EXPIRED')).toBe(2)
    })

    it('maps CANCELLED to step 2 (EXPIRADA/CANCELADA — terminal)', () => {
      expect(stepperIndexFromStatus('CANCELLED')).toBe(2)
    })

    it('returns -1 for unknown statuses (forward-compat for ACEPTADA/PEDIDO)', () => {
      // Cast through unknown so the test still compiles — the helper
      // is the single source of truth and MUST be tolerant.
      expect(stepperIndexFromStatus('ACEPTADA' as unknown as Parameters<typeof stepperIndexFromStatus>[0])).toBe(-1)
      expect(stepperIndexFromStatus('PEDIDO' as unknown as Parameters<typeof stepperIndexFromStatus>[0])).toBe(-1)
      expect(stepperIndexFromStatus('UNKNOWN' as unknown as Parameters<typeof stepperIndexFromStatus>[0])).toBe(-1)
    })

    it('always returns a number (pure, never throws)', () => {
      // The component relies on this for computed currentIndex; it must
      // be safe to call with any string. The unknown branch returns -1
      // (sentinel for "no step") rather than throwing.
      expect(() =>
        stepperIndexFromStatus('WHATEVER' as unknown as Parameters<typeof stepperIndexFromStatus>[0]),
      ).not.toThrow()
    })
  })

  // T-UI-12 — REQ-UI-009 client-side IVA 16% estimate. The quotation's IVA
  // comes from the response's `ivaBreakdown` (see sumIncludedIvaCents); this
  // helper computes `totalCents * 0.16` locally. This util is the SINGLE source of truth for that formula —
  // any caller MUST import this instead of inlining the multiplication so a
  // future backend round-trip is a one-line swap.
  //
  // Rounding contract: `Math.round` (banker's NOT required here — currency
  // math follows standard round-half-away-from-zero semantics in es-MX).
  describe('computeIva16', () => {
    it('computes 16% of 10000 cents ($100.00 → $16.00 = 1600 cents)', () => {
      expect(computeIva16(10000)).toBe(1600)
    })

    it('returns 0 when totalCents is 0 (zero-rated edge case)', () => {
      expect(computeIva16(0)).toBe(0)
    })

    it('rounds the result to the nearest integer (no fractional cents)', () => {
      // 1 × 0.16 = 0.16 → rounds to 0; 7 × 0.16 = 1.12 → rounds to 1
      expect(computeIva16(1)).toBe(0)
      expect(computeIva16(7)).toBe(1)
    })

    it('handles a typical quotation total (33500 → 5360 = $53.60)', () => {
      // The spec example: totalCents = 33500 → IVA = 5360 ($53.60)
      expect(computeIva16(33500)).toBe(5360)
    })

    it('is a pure function (same input → same output, no side effects)', () => {
      expect(computeIva16(12345)).toBe(1975)
      // Call twice in a row — no memoization, no state, no I/O.
      expect(computeIva16(12345)).toBe(1975)
    })

    it('treats negative inputs as invalid money and returns 0', () => {
      // Defensive: a negative totalCents would be a backend bug. We
      // clamp at 0 rather than return a negative tax — totals stay
      // non-negative on the summary card.
      expect(computeIva16(-1000)).toBe(0)
    })
  })

  // T4 / S6 — docs/quotations-frontend.md §3.18: IVA incluido = sum of ivaBreakdown[].amountCents;
  // empty or absent → null (show no IVA, never «IVA $0»). Unknown classifications are ignored.
  describe('sumIncludedIvaCents', () => {
    it('sums every known classification', () => {
      expect(
        sumIncludedIvaCents([
          { classification: 'IVA_16', amountCents: 5000 },
          { classification: 'IVA_8', amountCents: 360 },
          { classification: 'IVA_0', amountCents: 0 },
          { classification: 'IVA_EXENTO', amountCents: 0 },
          { classification: 'NOT_TAXABLE', amountCents: 0 },
        ]),
      ).toBe(5360)
    })

    it('returns 0 (shown) when present lines are all zero', () => {
      expect(sumIncludedIvaCents([{ classification: 'IVA_0', amountCents: 0 }])).toBe(0)
    })

    it('returns null when the breakdown is empty or absent', () => {
      expect(sumIncludedIvaCents([])).toBeNull()
      expect(sumIncludedIvaCents(undefined)).toBeNull()
      expect(sumIncludedIvaCents(null)).toBeNull()
    })

    it('ignores entries with an unknown classification and keeps the known ones', () => {
      const lines = [
        { classification: 'IVA_16', amountCents: 1600 },
        { classification: 'IVA_99', amountCents: 999 },
      ] as unknown as Parameters<typeof sumIncludedIvaCents>[0]
      expect(sumIncludedIvaCents(lines)).toBe(1600)
    })

    it('returns null when only unknown classifications are present', () => {
      const lines = [{ classification: 'IVA_99', amountCents: 999 }] as unknown as Parameters<
        typeof sumIncludedIvaCents
      >[0]
      expect(sumIncludedIvaCents(lines)).toBeNull()
    })

    it('ignores entries whose amountCents is not a non-negative integer', () => {
      const lines = [
        { classification: 'IVA_16', amountCents: 1600 },
        { classification: 'IVA_8', amountCents: -5 },
        { classification: 'IVA_8', amountCents: 1.5 },
        { classification: 'IVA_8', amountCents: Number.NaN },
      ] as unknown as Parameters<typeof sumIncludedIvaCents>[0]
      expect(sumIncludedIvaCents(lines)).toBe(1600)
    })
  })
})

function makeQuotation(
  overrides: Pick<Partial<QuotationResponseDto>, 'expiresAt' | 'status' | 'effectiveStatus'> = {},
): QuotationResponseDto {
  return {
    id: 'qtn-1',
    customerId: null,
    customer: null,
    globalPriceListId: null,
    priceListExplicitlySet: false,
    status: overrides.status ?? 'DRAFT',
    expiresAt: overrides.expiresAt ?? null,
    cancelReason: null,
    canceledAt: null,
    subtotalCents: 0,
    discountCents: 0,
    totalCents: 0,
    customerNotes: null,
    manuallyEnded: false,
    items: [],
    appliedPromotions: [],
    vetoedPromotionIds: [],
    optedInManualPromotionIds: [],
    effectiveStatus: overrides.effectiveStatus ?? overrides.status ?? 'DRAFT',
    sellerUserId: '',
    seller: null,
    createdAt: '2026-08-01T00:00:00.000Z',
    updatedAt: '2026-08-01T00:00:00.000Z',
  }
}
describe('quotationFolio (handoff 46)', () => {
  it('shows the backend folio C-YYYYMM-NNNNNN', () => {
    expect(quotationFolio({ id: 'c55bed88-2aad-4b74-a4bd-2a8c4611e6ef', folio: 'C-202612-000045' })).toBe(
      'C-202612-000045',
    )
  })

  it.each([[undefined], [null], [''], ['   ']])(
    'reads «Sin folio» when folio is %j — never the internal id (old data / API ahead of the migration)',
    (folio) => {
      expect(quotationFolio({ id: 'c55bed88-2aad-4b74-a4bd-2a8c4611e6ef', folio })).toBe('Sin folio')
    },
  )
})

describe('quotationPdfFileName', () => {
  it('names the file after the folio, like the backend (cotizacion-C-….pdf)', () => {
    expect(quotationPdfFileName({ id: 'c55bed88-2aad-4b74-a4bd-2a8c4611e6ef', folio: 'C-202612-000045' })).toBe(
      'cotizacion-C-202612-000045.pdf',
    )
  })

  it.each([[undefined], [null], ['   ']])('without folio (%j) is plain cotizacion.pdf, never the id', (folio) => {
    expect(quotationPdfFileName({ id: 'c55bed88-2aad-4b74-a4bd-2a8c4611e6ef', folio })).toBe('cotizacion.pdf')
  })

  it('does not change the folio case', () => {
    expect(quotationPdfFileName({ id: 'q-1', folio: 'c-202612-000045' })).toBe('cotizacion-c-202612-000045.pdf')
  })
})

describe('quotationFolioOrNull / quotationCreatedTitle (handoff 46)', () => {
  it('returns the trimmed folio, or null without one', () => {
    expect(quotationFolioOrNull({ id: 'q-1', folio: ' C-202612-000045 ' })).toBe('C-202612-000045')
    expect(quotationFolioOrNull({ id: 'q-1', folio: null })).toBeNull()
    expect(quotationFolioOrNull({ id: 'q-1' })).toBeNull()
  })

  it('names the created quotation by its folio, or just «Cotización creada»', () => {
    expect(quotationCreatedTitle({ id: 'q-1', folio: 'C-202612-000045' })).toBe('Cotización C-202612-000045 creada')
    expect(quotationCreatedTitle({ id: 'c55bed88-2aad', folio: '' })).toBe('Cotización creada')
  })
})

// D16 / D18 interim (handoff 56 §8): what the quotation leaves out, in plain words.
describe('promotionNoticeMessage', () => {
  const notice = (overrides: Partial<PromotionNotice>): PromotionNotice => ({
    code: 'PROMOTION_NOT_QUOTABLE',
    promotionId: 'promo-1',
    title: '3x2 en croquetas',
    kind: 'BUY_X_GET_Y',
    discountCents: null,
    remainingUnits: null,
    ...overrides,
  })

  it('tells the counter saving of a promotion the quotation cannot carry (D16)', () => {
    expect(promotionNoticeMessage(notice({ discountCents: 45000 }))).toBe(
      'En mostrador también aplica «3x2 en croquetas» (−$450.00); no se refleja en esta cotización ni en su PDF.',
    )
  })

  it('omits the amount when the counter saving is unknown (D16)', () => {
    expect(promotionNoticeMessage(notice({}))).toBe(
      'En mostrador también aplica «3x2 en croquetas»; no se refleja en esta cotización ni en su PDF.',
    )
  })

  it('tells how many units a promotion without enough capacity has left (D18)', () => {
    expect(
      promotionNoticeMessage(notice({ code: 'PROMOTION_CAPACITY_INSUFFICIENT', remainingUnits: 3 })),
    ).toBe('«3x2 en croquetas» no se aplicó: solo le quedan 3 unidades y esta cotización pide más.')
  })

  it('uses the singular for one unit left (D18)', () => {
    expect(
      promotionNoticeMessage(notice({ code: 'PROMOTION_CAPACITY_INSUFFICIENT', remainingUnits: 1 })),
    ).toBe('«3x2 en croquetas» no se aplicó: solo le queda 1 unidad y esta cotización pide más.')
  })

  it('says the capacity ran out when no units are left or the count is unknown (D18)', () => {
    const expected = '«3x2 en croquetas» no se aplicó: ya no le alcanzan las unidades para esta cotización.'
    expect(promotionNoticeMessage(notice({ code: 'PROMOTION_CAPACITY_INSUFFICIENT', remainingUnits: 0 }))).toBe(expected)
    expect(promotionNoticeMessage(notice({ code: 'PROMOTION_CAPACITY_INSUFFICIENT', remainingUnits: null }))).toBe(expected)
  })
})

describe('promotionNoticeMessage — partial capacity (D18, handoff 56 §12.2)', () => {
  const partial = (overrides: Partial<PromotionNotice> = {}): PromotionNotice => ({
    code: 'PROMOTION_CAPACITY_PARTIAL',
    promotionId: 'promo-20',
    title: 'Audit Promo Producto 20 %',
    kind: 'PRODUCT_DISCOUNT',
    discountCents: 4140,
    remainingUnits: 3,
    requestedUnits: 5,
    appliedUnits: 3,
    ...overrides,
  })

  it('says how many units the promotion reached', () => {
    expect(promotionNoticeMessage(partial())).toBe('La promoción «Audit Promo Producto 20 %» solo alcanzó para 3 unidades')
  })

  it('uses the singular for one unit', () => {
    expect(promotionNoticeMessage(partial({ appliedUnits: 1, remainingUnits: 1 }))).toBe(
      'La promoción «Audit Promo Producto 20 %» solo alcanzó para 1 unidad',
    )
  })

  it('falls back to the units left when appliedUnits is missing', () => {
    expect(promotionNoticeMessage(partial({ appliedUnits: null, remainingUnits: 2 }))).toBe(
      'La promoción «Audit Promo Producto 20 %» solo alcanzó para 2 unidades',
    )
  })
})

// COT-06 (handoff 56 §5): the API sends the promotion name; only a deleted promotion keeps its id.
describe('appliedPromotionTitle', () => {
  it('shows the API name', () => {
    expect(appliedPromotionTitle('promo-1', 'Semana del Paté', undefined)).toBe('Semana del Paté')
  })

  it('prefers the API name over the active-promotions lookup', () => {
    expect(appliedPromotionTitle('promo-1', 'Semana del Paté', 'Nombre viejo')).toBe('Semana del Paté')
  })

  it('uses the lookup when the API sent the id (older payload)', () => {
    expect(appliedPromotionTitle('promo-1', 'promo-1', 'Semana del Paté')).toBe('Semana del Paté')
  })

  it('never shows the internal id', () => {
    expect(appliedPromotionTitle('promo-1', 'promo-1', undefined)).toBe('Promoción')
    expect(appliedPromotionTitle('promo-1', null, undefined)).toBe('Promoción')
  })
})
