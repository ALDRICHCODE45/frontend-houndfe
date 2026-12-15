// sdd delivery-routes S1a — REQ-SALES-DR-003: SHIPPED filter option contract.
//
// The existing `salesFiltersSchema.test.ts` covers the filter ids + sections +
// async options + includeNull behavior. This co-located spec file (`.spec.ts`)
// is the S1a carrier for the SHIPPED row + the singular-feminine label
// ('Enviada', to match its siblings 'Pendiente' / 'Entregada').
//
// The badge and the filter option share the same singular-feminine copy.

import { describe, expect, it } from 'vitest'
import { createSalesFiltersSchema } from '../salesFiltersSchema'
import { usesToggleChips } from '@/core/shared/data-table-filters'
import { SALE_DELIVERY_STATUS } from '../../constants/sale.constants'

const baseSources = {
  customerOptions: [],
  customerLoading: false,
  cashierOptions: [],
  cashierLoading: false,
}

describe('salesFiltersSchema — deliveryStatus filter options', () => {
  it('deliveryStatus filter contains a SHIPPED row with the singular-feminine label "Enviada"', () => {
    const schema = createSalesFiltersSchema(baseSources)
    const deliveryStatus = schema.fields.find(field => field.id === 'deliveryStatus')

    expect(deliveryStatus?.kind).toBe('multi-enum')
    if (deliveryStatus?.kind !== 'multi-enum') return

    const shippedOption = deliveryStatus.options.find(
      (opt) => opt.value === SALE_DELIVERY_STATUS.SHIPPED,
    )
    expect(shippedOption).toBeDefined()
    expect(shippedOption?.value).toBe(SALE_DELIVERY_STATUS.SHIPPED)
    // Singular-feminine to match its siblings ('Pendiente', 'Entregada') in
    // the multi-enum options list.
    expect(shippedOption?.label).toBe('Enviada')
  })

  it('preserves the existing PENDING + DELIVERED filter options (lock-step invariant)', () => {
    const schema = createSalesFiltersSchema(baseSources)
    const deliveryStatus = schema.fields.find(field => field.id === 'deliveryStatus')

    expect(deliveryStatus?.kind).toBe('multi-enum')
    if (deliveryStatus?.kind !== 'multi-enum') return

    const pendingOption = deliveryStatus.options.find(
      (opt) => opt.value === SALE_DELIVERY_STATUS.PENDING,
    )
    const deliveredOption = deliveryStatus.options.find(
      (opt) => opt.value === SALE_DELIVERY_STATUS.DELIVERED,
    )

    // VENTAS-07: the filter uses the badge word («No entregada»).
    expect(pendingOption?.label).toBe('No entregada')
    expect(deliveredOption?.label).toBe('Entregada')
  })

  it('SHIPPED filter option uses the wire-literal value (uppercase), NOT a Spanish label', () => {
    const schema = createSalesFiltersSchema(baseSources)
    const deliveryStatus = schema.fields.find(field => field.id === 'deliveryStatus')

    expect(deliveryStatus?.kind).toBe('multi-enum')
    if (deliveryStatus?.kind !== 'multi-enum') return

    const shippedOption = deliveryStatus.options.find(
      (opt) => opt.value === SALE_DELIVERY_STATUS.SHIPPED,
    )

    // `value` is the literal wire string; `label` is the UI copy. They MUST
    // remain distinct — the value drives the query param and the API filter.
    expect(shippedOption?.value).toBe('SHIPPED')
    expect(shippedOption?.value).not.toBe('Enviada')
    expect(shippedOption?.value).not.toBe('Enviado')
  })

  it('does NOT add a SHIPPED row to the paymentStatus or paymentMethod filters', () => {
    // The SHIPPED value is delivery-status specific. Pinning it ONLY in
    // deliveryStatus protects a future refactor from accidentally leaking
    // it into the wrong filter family.
    const schema = createSalesFiltersSchema(baseSources)
    const paymentStatus = schema.fields.find(field => field.id === 'paymentStatus')
    const paymentMethod = schema.fields.find(field => field.id === 'paymentMethod')

    if (paymentStatus?.kind === 'multi-enum') {
      const values = paymentStatus.options.map((opt) => opt.value)
      expect(values).not.toContain('SHIPPED')
    }

    if (paymentMethod?.kind === 'multi-enum') {
      const values = paymentMethod.options.map((opt) => opt.value)
      expect(values).not.toContain('SHIPPED')
    }
  })

  it('D31: the payment method filter offers «Vales» (VOUCHER) and «Otro» (OTHER)', () => {
    const schema = createSalesFiltersSchema(baseSources)
    const paymentMethod = schema.fields.find(field => field.id === 'paymentMethod')
    expect(paymentMethod?.kind).toBe('multi-enum')
    if (paymentMethod?.kind === 'multi-enum') {
      expect(paymentMethod.options).toEqual(
        expect.arrayContaining([
          { value: 'VOUCHER', label: 'Vales' },
          { value: 'OTHER', label: 'Otro' },
        ]),
      )
    }
  })

  it('deliveryStatus filter still has exactly three options: PENDING, SHIPPED, DELIVERED', () => {
    // Order is preserved: PENDING, SHIPPED, DELIVERED (the new row lands
    // between PENDING and DELIVERED — same place as in the value-pin table
    // of sale.constants.spec.ts). NOT_APPLICABLE is intentionally excluded
    // (it is the "instant-delivery / take-away" status that has nothing to
    // do with route logistics and the table filter excludes it).
    const schema = createSalesFiltersSchema(baseSources)
    const deliveryStatus = schema.fields.find(field => field.id === 'deliveryStatus')

    expect(deliveryStatus?.kind).toBe('multi-enum')
    if (deliveryStatus?.kind !== 'multi-enum') return

    const values = deliveryStatus.options.map((opt) => opt.value)
    expect(values).toEqual([
      SALE_DELIVERY_STATUS.PENDING,
      SALE_DELIVERY_STATUS.SHIPPED,
      SALE_DELIVERY_STATUS.DELIVERED,
    ])
  })
})

// owner-ideas-batch T2 (S4): the four state filters are toggle chips; people stay searchable.
describe('salesFiltersSchema — toggle chips', () => {
  it('renders status, payment status, payment method and delivery as chips', () => {
    const schema = createSalesFiltersSchema(baseSources)
    expect(schema.fields.filter(field => usesToggleChips(field)).map(field => field.id)).toEqual([
      'status',
      'paymentStatus',
      'paymentMethod',
      'deliveryStatus',
      // reserved-stock T2 (handoff 70 §8.3): «Con faltante de stock», a single chip.
      'hasStockShortage',
    ])
    expect(usesToggleChips(schema.byId.customerId!)).toBe(false)
    expect(usesToggleChips(schema.byId.cashierUserId!)).toBe(false)
  })
})

// VENTAS-08: a bare number searches only the current month and the field waits for Enter; the
// placeholder says both, with the full folio as the example.
describe('folio filter placeholder (VENTAS-08)', () => {
  it('shows the full folio, the current-month number and the Enter key', () => {
    const schema = createSalesFiltersSchema({
      customerOptions: [],
      customerLoading: false,
      cashierOptions: [],
      cashierLoading: false,
    })
    const folio = schema.fields.find((field) => field.id === 'folio') as { placeholder?: string }
    expect(folio.placeholder).toBe('A-202612-000015 o 15 (este mes) y Enter')
  })
})

// VENTAS-10: drafts are not sales of the history (their rows were empty and opened «No encontramos
// la venta»), so the status filter offers only confirmed and cancelled sales.
describe('status filter (VENTAS-10)', () => {
  it('offers Confirmada, Cancelada and Movida, never Borrador', () => {
    const schema = createSalesFiltersSchema(baseSources)
    const status = schema.fields.find((field) => field.id === 'status') as {
      options: { value: string; label: string }[]
    }
    expect(status.options.map((option) => option.label)).toEqual(['Confirmada', 'Cancelada', 'Movida'])
  })

  // ODD move-sale T4 (doc 79 §7.2): MOVED is its own status filter (`status=MOVED`), like CANCELED.
  it('offers «Movida» (status=MOVED) after «Cancelada»', () => {
    const schema = createSalesFiltersSchema(baseSources)
    const status = schema.fields.find((field) => field.id === 'status') as {
      options: { value: string; label: string }[]
    }
    expect(status.options.at(-1)).toEqual({ value: 'MOVED', label: 'Movida' })
  })
})
