/**
 * Test-only builders for the detail specs (T2.U3). Not imported by any runtime module: it lives
 * under `utils/detail-*` because the U3 edit surface has no `__tests__` fixture slot.
 */
import { makeRow } from '../interfaces/__tests__/chatbot-request.fixture'
import type {
  CancellationDecision,
  ChatbotRequestAuditItem,
  ChatbotRequestDetail,
  ChatbotRequestDetailCustomer,
  ShippingChargeDecision,
} from '../interfaces/chatbot-request.types'

/**
 * An open `CANCELLATION` decision as handoff 74 §4.1 (with the L2 `expectedDeductions`) shows it:
 * A-2612-000031, paid $898.00, a $99.00 shipping deduction, refund to a BBVA account.
 */
export function makeCancellationDecision(
  overrides: Partial<CancellationDecision> = {},
): CancellationDecision {
  return {
    subtype: 'CANCELLATION',
    saleId: 'sale-31',
    saleFolio: 'A-2612-000031',
    reason: 'CUSTOMER_REQUEST',
    saleTotalCents: 89800,
    salePaidCents: 89800,
    saleStatus: 'CONFIRMED',
    deliveryStatus: 'PENDING',
    deliveryMethod: 'OWN_ROUTE',
    fulfillmentMode: 'DELIVERY',
    cancellable: true,
    cancelBlockReason: null,
    refundPreview: {
      grossCents: 89800,
      expectedDeductions: [{ kind: 'SHIPPING', amountCents: 9900, percent: null }],
      expectedNetCents: 79900,
      destination: { type: 'BANK_TRANSFER', holderName: 'Juan Pérez López', bankName: 'BBVA MEXICO', clabeLast4: '7891' },
    },
    reminderSentAt: null,
    resolution: null,
    ...overrides,
  }
}

/** An IN_PROGRESS `CANCELLATION` request held by `u-1` (no SLA clock), with {@link makeCancellationDecision}. */
export function makeCancellationDetail(
  decision: Partial<CancellationDecision> = {},
  overrides: Partial<ChatbotRequestDetail> = {},
): ChatbotRequestDetail {
  return makeDetail({
    subtype: 'CANCELLATION',
    summary: 'Cancelación de A-2612-000031 · pagado $898.00',
    needs: null,
    status: 'IN_PROGRESS',
    displayStatus: 'IN_PROGRESS',
    assignee: { id: 'u-1', displayName: 'Laura' },
    version: 3,
    claimDeadlineAt: null,
    resolveDeadlineAt: null,
    overdueAt: null,
    slaLevel: null,
    allowedActions: ['RELEASE', 'RESOLVE', 'REASSIGN'],
    deniedActions: [],
    decision: makeCancellationDecision(decision),
    zoneImpact: null,
    ...overrides,
  })
}

/**
 * A PENDING `SHIPPING_CHARGE` decision as handoff 42 §4/§6 shows it (`subtype` instead of `type`).
 * Shaped after S-000029: own-route surcharge to CP 04000 with a $69.00 shipping cost.
 */
export function makeShippingChargeDecision(
  overrides: Partial<ShippingChargeDecision> = {},
): ShippingChargeDecision {
  return {
    subtype: 'SHIPPING_CHARGE',
    id: 'scd-1',
    status: 'PENDING',
    version: 1,
    createdAt: '2026-11-11T16:31:00.000Z',
    branchName: 'Sucursal Centro',
    reasonCode: 'ORDER_OVER_LIMIT',
    expectedTotalCents: 600000,
    items: [
      { productId: 'p-1', variantId: null, quantity: 2, productName: 'Croquetas 20 kg' },
      { productId: 'p-2', variantId: 'v-1', quantity: 1, productName: 'Arena para gato 10 kg' },
    ],
    destination: { zipCode: '04000', state: 'Ciudad de México', municipality: 'Coyoacán', neighborhood: 'Coyoacán Centro' },
    zoneType: 'SURCHARGE',
    costCents: 6900,
    computedSupportCents: 2900,
    computedChargeCents: 4000,
    supportPolicyVersion: 3,
    lastCustomerMessageAt: '2026-11-11T16:30:00.000Z',
    urgency: { deadlineAt: '2026-11-12T16:30:00.000Z', hoursLeft: 23 },
    resolution: null,
    ...overrides,
  }
}

/** An IN_PROGRESS `SHIPPING_CHARGE` request held by `u-1`, with {@link makeShippingChargeDecision}. */
export function makeShippingChargeDetail(
  decision: Partial<ShippingChargeDecision> = {},
  overrides: Partial<ChatbotRequestDetail> = {},
): ChatbotRequestDetail {
  return makeDetail({
    subtype: 'SHIPPING_CHARGE',
    summary: 'Revisión de cobro de envío',
    needs: null,
    status: 'IN_PROGRESS',
    displayStatus: 'IN_PROGRESS',
    assignee: { id: 'u-1', displayName: 'Laura' },
    version: 4,
    decision: makeShippingChargeDecision(decision),
    zoneImpact: null,
    ...overrides,
  })
}

export function makeCustomer(
  overrides: Partial<ChatbotRequestDetailCustomer> = {},
): ChatbotRequestDetailCustomer {
  return {
    id: 'cus-1',
    displayName: 'Juan Pérez',
    phone: '+5233 **** 5678',
    customerSince: '2025-03-02T10:00:00.000Z',
    isTrusted: true,
    priceList: { id: 'pl-1', name: 'Mayoreo' },
    ambiguous: false,
    candidates: [],
    recentOrders: [
      {
        saleId: 'sale-1',
        folio: 'V-1042',
        createdAt: '2026-11-09T17:00:00.000Z',
        totalCents: 184000,
        status: 'CONFIRMED',
        paymentStatus: 'PENDING',
      },
    ],
    ...overrides,
  }
}

export function makeAuditEvent(
  type: ChatbotRequestAuditItem['type'],
  overrides: Record<string, unknown> = {},
): ChatbotRequestAuditItem {
  // SAFETY: a test builder; `type` and the `overrides` data are chosen together by each spec, so
  // the discriminated union (type → data shape) holds even though the compiler cannot correlate them.
  return {
    id: `${type}-1`,
    type,
    createdAt: '2026-11-11T16:00:00.000Z',
    actor: { kind: 'USER', id: 'u-2', displayName: 'Luis Ortega' },
    fromStatus: null,
    toStatus: null,
    version: 2,
    data: {},
    ...overrides,
  } as unknown as ChatbotRequestAuditItem
}

/** A NEW restock detail with the final v1.3 shape; override what a test cares about. */
export function makeDetail(overrides: Partial<ChatbotRequestDetail> = {}): ChatbotRequestDetail {
  return {
    ...makeRow({ id: 'req-1', folio: 'S-000123', summary: 'Croquetas 15 kg para el viernes' }),
    needs: 'Quiere saber cuándo habrá Croquetas Premium. Necesita 6 piezas.',
    context: { cartRef: 'cart-9', quantity: 6 },
    customer: makeCustomer(),
    otherOpenRequests: [],
    decision: {
      subtype: 'RESTOCK',
      snapshot: {
        branchName: 'Sucursal Centro',
        productId: 'p-1',
        productName: 'Croquetas Premium Adulto 15 kg',
        variantId: null,
        sku: 'CRQ-PA-15',
        requestedQuantity: 6,
        observedStockAtRequest: 0,
        stockObservedAt: '2026-11-10T17:00:00.000Z',
      },
      resolution: null,
    },
    zoneImpact: null,
    deliveries: [],
    audit: [makeAuditEvent('CREATED', { toStatus: 'NEW', actor: { kind: 'SYSTEM', id: null, displayName: null } })],
    auditNextCursor: null,
    ...overrides,
  }
}

/** Global stubs for mounting the detail parts without Nuxt UI or a router. */
export const DETAIL_STUBS = {
  RouterLink: {
    props: ['to'],
    template: '<a data-stub="router-link" :data-to="JSON.stringify(to)"><slot /></a>',
  },
  UIcon: { props: ['name'], template: '<span data-stub="icon" :data-name="name" />' },
  UButton: {
    props: ['label', 'disabled', 'icon', 'color', 'variant', 'loading', 'block'],
    emits: ['click'],
    template:
      '<button type="button" :disabled="disabled" @click="$emit(\'click\')"><slot>{{ label }}</slot></button>',
  },
}
