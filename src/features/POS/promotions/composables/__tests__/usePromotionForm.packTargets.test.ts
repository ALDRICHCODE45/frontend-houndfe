/**
 * bulk-selling T5 (S7, handoff 73 §9.5.1): «Lleva X paga Y» and ADVANCED may target one pack of a
 * bulk product: `targetType: "PRODUCTS"` + `targetId` = the product + `presentationId` = the pack.
 * The discount promotions never send a pack. Responses name the pack (`presentationName`,
 * `productName`) so the form, the summary and the list can show «Croqueta a granel · Bolsa 400 g».
 */
import { describe, expect, it } from 'vitest'
import {
  getInitialState,
  mapApiErrorToFields,
  promotionToFormState,
  toCreatePayload,
  toUpdatePayload,
} from '../usePromotionForm'
import { promotionFormSchema } from '../../interfaces/promotion.schema'
import { chipLabel } from '../../utils/promotionChipLabel'
import { computeOverlappingTargets, overlapAlertDescription } from '../../utils/advancedTargets.utils'
import { promotionPackTargetsText } from '../../utils/promotionPackTargets'
import type { PromotionFormState, PromotionResponse } from '../../interfaces/promotion.types'

const packEntry = {
  targetId: 'g1',
  name: 'Bolsa 400 g',
  productName: 'Croqueta a granel',
  presentationId: 'pr-400',
  soldInBulk: true,
}
const otherPackEntry = { ...packEntry, name: 'Costal 1 kg', presentationId: 'pr-1kg' }
const bareBulkEntry = { targetId: 'g1', name: 'Croqueta a granel', soldInBulk: true }
const collar = { targetId: 'c1', name: 'Collar' }

function bxgy(overrides: Partial<PromotionFormState> = {}): PromotionFormState {
  return {
    ...getInitialState('BUY_X_GET_Y'),
    title: '2×1 Bolsa 400 g',
    buyQuantity: 1,
    getQuantity: 1,
    getDiscountPercent: 100,
    appliesTo: 'PRODUCTS',
    targetItems: [packEntry],
    ...overrides,
  }
}

function advanced(overrides: Partial<PromotionFormState> = {}): PromotionFormState {
  return {
    ...getInitialState('ADVANCED'),
    title: 'Compra bolsas, lleva collar',
    buyQuantity: 2,
    getQuantity: 1,
    getDiscountPercent: 100,
    buyTargetType: 'PRODUCTS',
    buyTargetItems: [packEntry],
    getTargetType: 'PRODUCTS',
    getTargetItems: [collar],
    ...overrides,
  }
}

function response(overrides: Partial<PromotionResponse> = {}): PromotionResponse {
  return {
    id: 'promo-1',
    title: '2×1 Bolsa 400 g',
    botEligible: false,
    type: 'BUY_X_GET_Y',
    method: 'AUTOMATIC',
    status: 'ACTIVE',
    startDate: null,
    endDate: null,
    customerScope: 'ALL',
    discountType: null,
    discountValue: null,
    minPurchaseAmountCents: null,
    appliesTo: 'PRODUCTS',
    buyQuantity: 1,
    getQuantity: 1,
    getDiscountPercent: 100,
    buyTargetType: null,
    getTargetType: null,
    targetItems: [
      {
        id: 't1',
        side: 'DEFAULT',
        targetType: 'PRODUCTS',
        targetId: 'g1',
        presentationId: 'pr-400',
        presentationName: 'Bolsa 400 g',
        baseQuantity: 400,
        productName: 'Croqueta a granel',
      },
    ],
    customers: [],
    priceLists: [],
    daysOfWeek: [],
    maxProductUnits: null,
    consumedProductUnits: 0,
    remainingProductUnits: null,
    createdAt: '2026-12-09T00:00:00Z',
    updatedAt: '2026-12-09T00:00:00Z',
    ...overrides,
  }
}

describe('request bodies with presentationId (§9.5.1)', () => {
  it('BUY_X_GET_Y sends the pack as PRODUCTS + productId + presentationId, nothing session-only', () => {
    const payload = toCreatePayload(bxgy({ targetItems: [packEntry, collar] }))
    expect(payload).toMatchObject({ type: 'BUY_X_GET_Y', appliesTo: 'PRODUCTS' })
    expect((payload as { targetItems: unknown[] }).targetItems).toEqual([
      { targetType: 'PRODUCTS', targetId: 'g1', presentationId: 'pr-400' },
      { targetType: 'PRODUCTS', targetId: 'c1' },
    ])
  })

  it('two packs of the same product travel as two targets', () => {
    const payload = toCreatePayload(bxgy({ targetItems: [packEntry, otherPackEntry] }))
    expect((payload as { targetItems: unknown[] }).targetItems).toEqual([
      { targetType: 'PRODUCTS', targetId: 'g1', presentationId: 'pr-400' },
      { targetType: 'PRODUCTS', targetId: 'g1', presentationId: 'pr-1kg' },
    ])
  })

  it('PATCH replaces the targets, so it carries presentationId again', () => {
    const payload = toUpdatePayload(bxgy()) as { targetItems: unknown[] }
    expect(payload.targetItems).toEqual([{ targetType: 'PRODUCTS', targetId: 'g1', presentationId: 'pr-400' }])
  })

  it('ADVANCED sends presentationId on buyTargetItems / getTargetItems', () => {
    const payload = toCreatePayload(
      advanced({ getTargetItems: [otherPackEntry] }),
    ) as { buyTargetItems: unknown[]; getTargetItems: unknown[] }
    expect(payload.buyTargetItems).toEqual([{ targetId: 'g1', presentationId: 'pr-400' }])
    expect(payload.getTargetItems).toEqual([{ targetId: 'g1', presentationId: 'pr-1kg' }])
  })

  it('PRODUCT_DISCOUNT never sends a pack (PROMOTION_PRESENTATION_TARGET_INVALID otherwise)', () => {
    const state: PromotionFormState = {
      ...getInitialState('PRODUCT_DISCOUNT'),
      title: '10%',
      discountType: 'PERCENTAGE',
      discountValue: 10,
      appliesTo: 'PRODUCTS',
      targetItems: [packEntry],
    }
    expect((toCreatePayload(state) as { targetItems: unknown[] }).targetItems).toEqual([
      { targetType: 'PRODUCTS', targetId: 'g1' },
    ])
  })

  it('a promotion without packs keeps its exact body', () => {
    const payload = toCreatePayload(bxgy({ targetItems: [collar] })) as { targetItems: unknown[] }
    expect(payload.targetItems).toEqual([{ targetType: 'PRODUCTS', targetId: 'c1' }])
    const adv = toCreatePayload(advanced({ buyTargetItems: [collar], getTargetItems: [{ targetId: 'c2', name: 'Correa' }] })) as {
      buyTargetItems: unknown[]
      getTargetItems: unknown[]
    }
    expect(adv.buyTargetItems).toEqual([{ targetId: 'c1' }])
    expect(adv.getTargetItems).toEqual([{ targetId: 'c2' }])
  })
})

describe('pack names on targets (responses)', () => {
  it('hydrates a pack target with its names, so the chip reads «Croqueta a granel · Bolsa 400 g»', () => {
    const state = promotionToFormState(response())
    expect(state.targetItems).toEqual([
      { targetId: 'g1', name: 'Bolsa 400 g', productName: 'Croqueta a granel', presentationId: 'pr-400' },
    ])
    expect(chipLabel(state.targetItems[0]!)).toBe('Croqueta a granel · Bolsa 400 g')
  })

  it('hydrates ADVANCED pack targets on each side', () => {
    const state = promotionToFormState(
      response({
        type: 'ADVANCED',
        appliesTo: null,
        buyTargetType: 'PRODUCTS',
        getTargetType: 'PRODUCTS',
        targetItems: [
          { id: 'b', side: 'BUY', targetType: 'PRODUCTS', targetId: 'g1', presentationId: 'pr-400', presentationName: 'Bolsa 400 g', baseQuantity: 400, productName: 'Croqueta a granel' },
          { id: 'g', side: 'GET', targetType: 'PRODUCTS', targetId: 'c1' },
        ],
      }),
    )
    expect(state.buyTargetItems[0]).toMatchObject({ presentationId: 'pr-400', name: 'Bolsa 400 g' })
    expect(state.getTargetItems).toEqual([{ targetId: 'c1', name: '' }])
  })

  it('a hydrated pack target round-trips into the PATCH body', () => {
    const payload = toUpdatePayload(promotionToFormState(response())) as { targetItems: unknown[] }
    expect(payload.targetItems).toEqual([{ targetType: 'PRODUCTS', targetId: 'g1', presentationId: 'pr-400' }])
  })

  it('the list names the packs a promotion targets; none for other targets', () => {
    expect(promotionPackTargetsText(response())).toBe('Paquete: Croqueta a granel · Bolsa 400 g')
    const two = response({
      targetItems: [
        ...response().targetItems,
        { id: 't2', side: 'DEFAULT', targetType: 'PRODUCTS', targetId: 'g1', presentationId: 'pr-1kg', presentationName: 'Costal 1 kg', baseQuantity: 1000, productName: 'Croqueta a granel' },
      ],
    })
    expect(promotionPackTargetsText(two)).toBe('Paquetes: Croqueta a granel · Bolsa 400 g y Croqueta a granel · Costal 1 kg')
    expect(promotionPackTargetsText(response({ targetItems: [{ id: 'x', side: 'DEFAULT', targetType: 'PRODUCTS', targetId: 'c1' }] }))).toBeNull()
  })
})

describe('errors', () => {
  it('PROMOTION_BULK_NOT_SUPPORTED now asks for a pack', () => {
    const result = mapApiErrorToFields({ error: 'PROMOTION_BULK_NOT_SUPPORTED', message: 'x' })
    expect(result.toastMessage).toBeNull()
    expect(result.fieldErrors).toHaveLength(1)
    expect(result.fieldErrors[0]!.path).toBe('targetItems')
    expect(result.fieldErrors[0]!.message).toMatch(/elige un paquete/i)
    expect(result.fieldErrors[0]!.message).not.toMatch(/no aplica a productos a granel/)
  })

  it('PROMOTION_PRESENTATION_TARGET_INVALID reads in clear Spanish under the targets', () => {
    for (const error of ['PROMOTION_PRESENTATION_TARGET_INVALID', 'promotion_presentation_target_invalid']) {
      const result = mapApiErrorToFields({ error, message: 'presentation target invalid' })
      expect(result.toastMessage).toBeNull()
      expect(result.fieldErrors).toEqual([
        {
          path: 'targetItems',
          message: 'Ese paquete ya no se puede usar: está archivado, se borró o es de otro producto. Quítalo y elige otro.',
        },
      ])
    }
  })

  it('advanced_overlapping_targets explains the product-and-its-pack case', () => {
    const result = mapApiErrorToFields({ error: 'advanced_overlapping_targets', message: 'overlap' })
    expect(result.fieldErrors[0]!.path).toBe('getTargetItems')
    expect(result.fieldErrors[0]!.message).toBe(
      'Lo que compra y lo que obtiene no pueden coincidir. Un producto completo y uno de sus paquetes tampoco pueden ir uno en cada lado; dos paquetes distintos sí.',
    )
  })
})

describe('the pack is required in «Lleva X paga Y» before saving', () => {
  it('BUY_X_GET_Y with a bulk product and no pack is invalid on targetItems', () => {
    const result = promotionFormSchema.safeParse(bxgy({ targetItems: [bareBulkEntry] }))
    expect(result.success).toBe(false)
    const issue = result.error!.issues.find((i) => i.path[0] === 'targetItems')
    expect(issue?.message).toBe('Elige un paquete de «Croqueta a granel»: «Lleva X paga Y» cuenta paquetes, no kilos.')
  })

  it('BUY_X_GET_Y with a pack is valid', () => {
    expect(promotionFormSchema.safeParse(bxgy()).success).toBe(true)
  })

  it('ADVANCED accepts the bulk product without a pack (all its packs count)', () => {
    expect(promotionFormSchema.safeParse(advanced({ buyTargetItems: [bareBulkEntry] })).success).toBe(true)
  })
})

describe('ADVANCED overlap with packs', () => {
  it('the whole product on one side and one of its packs on the other overlap', () => {
    expect(computeOverlappingTargets('ADVANCED', 'PRODUCTS', [bareBulkEntry], 'PRODUCTS', [packEntry])).toHaveLength(1)
  })

  it('two different packs of the same product do not overlap', () => {
    expect(computeOverlappingTargets('ADVANCED', 'PRODUCTS', [packEntry], 'PRODUCTS', [otherPackEntry])).toEqual([])
  })

  it('the same pack on both sides overlaps', () => {
    expect(computeOverlappingTargets('ADVANCED', 'PRODUCTS', [packEntry], 'PRODUCTS', [packEntry])).toHaveLength(1)
  })
})

describe('ADVANCED overlap alert copy (F1)', () => {
  const tail = 'no puede estar en «Si el cliente compra» y en «El cliente obtiene». Si lo dejas así, la promoción no se podrá guardar.'
  it('names what the sides hold', () => {
    expect(overlapAlertDescription('PRODUCTS', false)).toBe(`Un mismo producto ${tail}`)
    expect(overlapAlertDescription('CATEGORIES', false)).toBe(`Una misma categoría ${tail}`)
    expect(overlapAlertDescription('BRANDS', false)).toBe(`Una misma marca ${tail}`)
    expect(overlapAlertDescription('VARIANTS', false)).toBe(`Una misma variante ${tail}`)
  })

  it('a product and one of its packs is named as such', () => {
    expect(overlapAlertDescription('PRODUCTS', true)).toBe(
      'Un producto y sus paquetes no pueden estar uno en «Si el cliente compra» y otro en «El cliente obtiene»; dos paquetes distintos sí. Si lo dejas así, la promoción no se podrá guardar.',
    )
  })
})
