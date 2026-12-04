// Order workspace fixtures (T4k-B): an independent copy of orderFixtures.ts so the workspace
// specs do not move while the summary specs change their own fixtures.
import { reactive } from 'vue'
import { vi } from 'vitest'
import type { PosOrderController } from '@/features/shipping/pos-order/composables/usePosOrder'
import type { QuoteOption, ShippingQuote } from '@/features/shipping/pos-order/interfaces/pos-order.types'
import type { Sale } from '../../../interfaces/sale.types'

export function makeDraft(overrides: Partial<Sale> = {}): Sale {
  return {
    id: 's1',
    userId: 'u1',
    status: 'DRAFT',
    items: [
      { id: 'i1', productId: 'p1', variantId: null, productName: 'Alimento seco 15 kg', variantName: null, quantity: 1, unitPriceCents: 128900, unitPriceCurrency: 'MXN' },
      { id: 'i2', productId: 'p2', variantId: null, productName: 'Arena aglomerante 10 kg', variantName: null, quantity: 2, unitPriceCents: 28900, unitPriceCurrency: 'MXN', subtotalCents: 57800 },
    ],
    customer: { id: 'c1', firstName: 'Mariana', lastName: 'López Ortega' },
    shippingAddress: {
      id: 'a1',
      customerId: 'c1',
      street: 'Av. Universidad',
      exteriorNumber: '1450',
      interiorNumber: '3B',
      zipCode: '01030',
      neighborhood: 'Axotla',
      municipality: 'Álvaro Obregón',
      city: 'Ciudad de México',
      state: 'CDMX',
      createdAt: 'x',
      updatedAt: 'x',
    },
    createdAt: 'x',
    updatedAt: 'x',
    totalCents: 186700,
    ...overrides,
  }
}

export function makeOption(id: string, extra: Partial<QuoteOption> = {}): QuoteOption {
  return {
    optionId: id,
    provider: 'ENVIOS_PERROS',
    carrier: 'Estafeta',
    service: 'Terrestre',
    etaDays: 5,
    costCents: 17680,
    insuranceCostCents: null,
    creditCents: 12000,
    customerChargeCents: 5680,
    pickup: { available: true, requiredAtPurchase: false, earliestDate: '2026-12-02', latestDate: '2026-12-05', weekdaysOnly: true, windows: [{ from: '11:00', to: '19:00' }] },
    recommended: false,
    ...extra,
  }
}

export function makeQuote(extra: Partial<ShippingQuote> = {}): ShippingQuote {
  return {
    quoteId: 'shq_1',
    expiresAt: '2026-12-01T19:30:00.000Z',
    zoneStatus: 'SURCHARGE',
    package: { source: 'BOX', boxId: 'b1', boxName: 'Caja mediana', lengthCm: 40, widthCm: 30, heightCm: 30, weightGrams: 17800 },
    ownRoute: { costCents: 15000, creditCents: 12000, customerChargeCents: 3000 },
    options: [
      makeOption('opt_1', { recommended: true }),
      makeOption('opt_2', { carrier: 'J&T Express', service: 'Estándar', etaDays: 4, costCents: 18200, customerChargeCents: 6200, pickup: { available: true, requiredAtPurchase: true } }),
      makeOption('opt_3', { provider: 'SKYDROPX', carrier: 'DHL', service: 'Express', etaDays: 1, costCents: 39850, customerChargeCents: 27850, pickup: { available: false, requiredAtPurchase: false } }),
    ],
    unavailableProviders: [],
    ...extra,
  }
}

/** A controller double: same shape as usePosOrder, every command a spy. */
export function makeOrder(overrides: Partial<PosOrderController> = {}): PosOrderController {
  const base = {
    active: true,
    saleId: 's1',
    method: null,
    fulfillment: null,
    methodPending: false,
    methodError: null,
    pickupBy: null,
    quote: null,
    quoteStatus: 'idle',
    isQuoteUpdating: false,
    quoteError: null,
    quoteErrorMessage: null,
    quotedAt: null,
    selection: null,
    restored: false,
    ownRoute: null,
    selectedOptionId: null,
    selectedOption: null,
    selectionPending: false,
    selectionError: null,
    requoteLimitMessage: null,
    insurance: { enabled: false, chargeToCustomer: true },
    declaredValueCents: null,
    insuranceError: null,
    packageOverride: null,
    isChargeAdjusted: false,
    merchandiseCents: 186700,
    shippingChargeCents: 0,
    totalCents: 186700,
    pending: [],
    addressPending: false,
    addressError: null,
    exitPending: false,
    exitError: null,
    chargePending: false,
    chargeError: null,
    chargeUnchangedNotice: null,
    canCharge: false,
    chargeNotice: null,
    contact: null,
    pickupLocation: null,
    isMethodAllowed: vi.fn(() => true),
    methodBlockedReason: vi.fn(() => null),
    enter: vi.fn(),
    exit: vi.fn(async () => undefined),
    setMethod: vi.fn(async () => undefined),
    setPickupBy: vi.fn(async () => undefined),
    setAddress: vi.fn(async () => undefined),
    correctNeighborhood: vi.fn(async () => undefined),
    correctAddress: vi.fn(async () => undefined),
    requote: vi.fn(),
    selectOption: vi.fn(async () => undefined),
    setInsuranceEnabled: vi.fn(async () => undefined),
    setInsuranceChargeToCustomer: vi.fn(async () => undefined),
    setDeclaredValue: vi.fn(() => null),
    setPackageOverride: vi.fn(),
    clearPackageOverride: vi.fn(),
    adjustCharge: vi.fn(async () => true),
    recoverFromCharge: vi.fn(),
    forget: vi.fn(),
  }
  // Like the controller, the own route block comes from the quote unless given.
  const ownRoute = 'ownRoute' in overrides ? overrides.ownRoute : (overrides.quote?.ownRoute ?? null)
  return reactive({ ...base, ...overrides, ownRoute }) as unknown as PosOrderController
}
