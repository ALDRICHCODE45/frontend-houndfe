import { describe, it, expect, vi, beforeEach } from 'vitest'
import { saleApi } from '../sale.api'
import { http } from '@/core/shared/api/http'
import type {
  Sale,
  AddItemPayload,
  AssignCustomerPayload,
  AssignShippingAddressPayload,
  UpdateQtyPayload,
  AvailablePricesResponse,
  OverrideItemPricePayload,
  ApplyItemDiscountPayload,
  PosCatalogResponse,
  PosCatalogSearchParams,
  ChargeSalePayload,
  ChargeSaleResponse,
  ListSalesParams,
  ConfirmedSalesListResponse,
  SaleDetail,
  DebtPaymentPayload,
  DebtPaymentResponse,
  ListApplicablePromotionsResponse,
  UpdatedPaymentReference,
} from '../../interfaces/sale.types'

vi.mock('@/core/shared/api/http', () => ({
  http: {
    post: vi.fn(),
    get: vi.fn(),
    put: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}))

describe('saleApi', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('createDraft', () => {
    it('should POST to /sales/drafts and return Sale', async () => {
      const mockSale: Sale = {
        id: 'sale-1',
        userId: 'user-1',
        status: 'DRAFT',
        items: [],
        createdAt: '2026-04-21T10:00:00Z',
        updatedAt: '2026-04-21T10:00:00Z',
      }

      vi.mocked(http.post).mockResolvedValue({ data: mockSale })

      const result = await saleApi.createDraft()

      expect(http.post).toHaveBeenCalledWith('/sales/drafts')
      expect(result).toEqual(mockSale)
    })

    it('should handle draft creation with different user', async () => {
      const mockSale: Sale = {
        id: 'sale-2',
        userId: 'user-2',
        status: 'DRAFT',
        items: [],
        createdAt: '2026-04-21T11:00:00Z',
        updatedAt: '2026-04-21T11:00:00Z',
      }

      vi.mocked(http.post).mockResolvedValue({ data: mockSale })

      const result = await saleApi.createDraft()

      expect(result.userId).toBe('user-2')
      expect(result.id).toBe('sale-2')
    })
  })

  describe('listDrafts', () => {
    it('should GET /sales/drafts and return array of Sales', async () => {
      const mockDrafts: Sale[] = [
        {
          id: 'sale-1',
          userId: 'user-1',
          status: 'DRAFT',
          items: [],
          createdAt: '2026-04-21T10:00:00Z',
          updatedAt: '2026-04-21T10:00:00Z',
        },
        {
          id: 'sale-2',
          userId: 'user-1',
          status: 'DRAFT',
          items: [
            {
              id: 'item-1',
              productId: 'prod-1',
              variantId: null,
              productName: 'Product A',
              variantName: null,
              quantity: 2,
              unitPriceCents: 1000,
              unitPriceCurrency: 'MXN',
            },
          ],
          createdAt: '2026-04-21T09:00:00Z',
          updatedAt: '2026-04-21T10:05:00Z',
        },
      ]

      vi.mocked(http.get).mockResolvedValue({ data: mockDrafts })

      const result = await saleApi.listDrafts()

      expect(http.get).toHaveBeenCalledWith('/sales/drafts')
      expect(result).toEqual(mockDrafts)
      expect(result).toHaveLength(2)
    })

    it('should return empty array when no drafts exist', async () => {
      vi.mocked(http.get).mockResolvedValue({ data: [] })

      const result = await saleApi.listDrafts()

      expect(result).toEqual([])
      expect(result).toHaveLength(0)
    })
  })

  describe('addItem', () => {
    it('should POST item to draft and return updated Sale', async () => {
      const payload: AddItemPayload = {
        productId: 'prod-1',
        quantity: 1,
      }

      const mockUpdatedSale: Sale = {
        id: 'sale-1',
        userId: 'user-1',
        status: 'DRAFT',
        items: [
          {
            id: 'item-1',
            productId: 'prod-1',
            variantId: null,
            productName: 'Product A',
            variantName: null,
            quantity: 1,
            unitPriceCents: 5000,
            unitPriceCurrency: 'MXN',
          },
        ],
        createdAt: '2026-04-21T10:00:00Z',
        updatedAt: '2026-04-21T10:05:00Z',
      }

      vi.mocked(http.post).mockResolvedValue({ data: mockUpdatedSale })

      const result = await saleApi.addItem('sale-1', payload)

      expect(http.post).toHaveBeenCalledWith('/sales/drafts/sale-1/items', payload)
      expect(result.items).toHaveLength(1)
      expect(result.items[0]?.productId).toBe('prod-1')
    })

    it('should handle adding variant product with variantId', async () => {
      const payload: AddItemPayload = {
        productId: 'prod-2',
        variantId: 'var-1',
        quantity: 3,
      }

      const mockUpdatedSale: Sale = {
        id: 'sale-1',
        userId: 'user-1',
        status: 'DRAFT',
        items: [
          {
            id: 'item-2',
            productId: 'prod-2',
            variantId: 'var-1',
            productName: 'Product B',
            variantName: 'Variant X',
            quantity: 3,
            unitPriceCents: 8000,
            unitPriceCurrency: 'MXN',
          },
        ],
        createdAt: '2026-04-21T10:00:00Z',
        updatedAt: '2026-04-21T10:06:00Z',
      }

      vi.mocked(http.post).mockResolvedValue({ data: mockUpdatedSale })

      const result = await saleApi.addItem('sale-1', payload)

      expect(http.post).toHaveBeenCalledWith('/sales/drafts/sale-1/items', payload)
      expect(result.items[0]?.variantId).toBe('var-1')
      expect(result.items[0]?.quantity).toBe(3)
    })
  })

  describe('updateItemQty', () => {
    it('should PATCH item quantity and return updated Sale', async () => {
      const payload: UpdateQtyPayload = { quantity: 5 }

      const mockUpdatedSale: Sale = {
        id: 'sale-1',
        userId: 'user-1',
        status: 'DRAFT',
        items: [
          {
            id: 'item-1',
            productId: 'prod-1',
            variantId: null,
            productName: 'Product A',
            variantName: null,
            quantity: 5,
            unitPriceCents: 5000,
            unitPriceCurrency: 'MXN',
          },
        ],
        createdAt: '2026-04-21T10:00:00Z',
        updatedAt: '2026-04-21T10:10:00Z',
      }

      vi.mocked(http.patch).mockResolvedValue({ data: mockUpdatedSale })

      const result = await saleApi.updateItemQty('sale-1', 'item-1', payload)

      expect(http.patch).toHaveBeenCalledWith('/sales/drafts/sale-1/items/item-1', payload)
      expect(result.items[0]?.quantity).toBe(5)
    })

    it('should handle quantity update to minimum value 1', async () => {
      const payload: UpdateQtyPayload = { quantity: 1 }

      const mockUpdatedSale: Sale = {
        id: 'sale-1',
        userId: 'user-1',
        status: 'DRAFT',
        items: [
          {
            id: 'item-1',
            productId: 'prod-1',
            variantId: null,
            productName: 'Product A',
            variantName: null,
            quantity: 1,
            unitPriceCents: 5000,
            unitPriceCurrency: 'MXN',
          },
        ],
        createdAt: '2026-04-21T10:00:00Z',
        updatedAt: '2026-04-21T10:11:00Z',
      }

      vi.mocked(http.patch).mockResolvedValue({ data: mockUpdatedSale })

      const result = await saleApi.updateItemQty('sale-1', 'item-1', payload)

      expect(result.items[0]?.quantity).toBe(1)
    })
  })

  describe('clearItems', () => {
    it('should DELETE all items and return Sale with empty items array', async () => {
      const mockClearedSale: Sale = {
        id: 'sale-1',
        userId: 'user-1',
        status: 'DRAFT',
        items: [],
        createdAt: '2026-04-21T10:00:00Z',
        updatedAt: '2026-04-21T10:15:00Z',
      }

      vi.mocked(http.delete).mockResolvedValue({ data: mockClearedSale })

      const result = await saleApi.clearItems('sale-1')

      expect(http.delete).toHaveBeenCalledWith('/sales/drafts/sale-1/items')
      expect(result.items).toEqual([])
    })

    it('should handle clearing already-empty sale', async () => {
      const mockClearedSale: Sale = {
        id: 'sale-2',
        userId: 'user-2',
        status: 'DRAFT',
        items: [],
        createdAt: '2026-04-21T11:00:00Z',
        updatedAt: '2026-04-21T11:05:00Z',
      }

      vi.mocked(http.delete).mockResolvedValue({ data: mockClearedSale })

      const result = await saleApi.clearItems('sale-2')

      expect(result.items).toHaveLength(0)
    })
  })

  describe('closeDraft', () => {
    it('should DELETE draft and return void', async () => {
      vi.mocked(http.delete).mockResolvedValue({ data: undefined })

      await saleApi.closeDraft('sale-1')

      expect(http.delete).toHaveBeenCalledWith('/sales/drafts/sale-1')
    })

    it('should handle closing different draft by id', async () => {
      vi.mocked(http.delete).mockResolvedValue({ data: undefined })

      await saleApi.closeDraft('sale-999')

      expect(http.delete).toHaveBeenCalledWith('/sales/drafts/sale-999')
    })
  })

  describe('draft customer assignment endpoints', () => {
    it('assignCustomer should PUT /sales/drafts/:id/customer with payload and return Sale', async () => {
      const payload: AssignCustomerPayload = {
        customerId: 'customer-1',
        shippingAddressId: 'address-1',
      }
      const updatedSale = {
        id: 'sale-1',
        userId: 'user-1',
        status: 'DRAFT',
        items: [],
        customer: { id: 'customer-1', firstName: 'Ada', lastName: 'Lovelace' },
        shippingAddress: null,
        createdAt: '2026-04-21T10:00:00Z',
        updatedAt: '2026-04-21T10:00:00Z',
      } satisfies Sale

      vi.mocked(http.put).mockResolvedValue({ data: updatedSale })

      const result = await saleApi.assignCustomer('sale-1', payload)

      expect(http.put).toHaveBeenCalledWith('/sales/drafts/sale-1/customer', payload)
      // Handoff 27 §5.3: a response without `petsCleared` reads false.
      expect(result).toEqual({ ...updatedSale, petsCleared: false })
    })

    it('unassignCustomer should DELETE /sales/drafts/:id/customer', async () => {
      vi.mocked(http.delete).mockResolvedValue({ data: undefined })

      await saleApi.unassignCustomer('sale-1')

      expect(http.delete).toHaveBeenCalledWith('/sales/drafts/sale-1/customer')
    })

    it('assignShippingAddress should PUT /sales/drafts/:id/shipping-address with payload and return Sale', async () => {
      const payload: AssignShippingAddressPayload = {
        shippingAddressId: 'address-1',
      }
      const updatedSale = {
        id: 'sale-1',
        userId: 'user-1',
        status: 'DRAFT',
        items: [],
        customer: { id: 'customer-1', firstName: 'Ada', lastName: 'Lovelace' },
        shippingAddress: {
          id: 'address-1',
          customerId: 'customer-1',
          street: 'Main',
          exteriorNumber: '1',
          interiorNumber: null,
          zipCode: '64000',
          neighborhood: 'Centro',
          municipality: 'Monterrey',
          city: 'Monterrey',
          state: 'Nuevo León',
          createdAt: '2026-04-21T10:00:00Z',
          updatedAt: '2026-04-21T10:00:00Z',
        },
        createdAt: '2026-04-21T10:00:00Z',
        updatedAt: '2026-04-21T10:00:00Z',
      } satisfies Sale

      vi.mocked(http.put).mockResolvedValue({ data: updatedSale })

      const result = await saleApi.assignShippingAddress('sale-1', payload)

      expect(http.put).toHaveBeenCalledWith('/sales/drafts/sale-1/shipping-address', payload)
      expect(result).toEqual(updatedSale)
    })

    it('unassignShippingAddress should DELETE /sales/drafts/:id/shipping-address', async () => {
      vi.mocked(http.delete).mockResolvedValue({ data: undefined })

      await saleApi.unassignShippingAddress('sale-1')

      expect(http.delete).toHaveBeenCalledWith('/sales/drafts/sale-1/shipping-address')
    })
  })

  describe('seller assignment endpoints', () => {
    it('assignSeller should PUT /sales/:id/seller with payload and return SaleDetail', async () => {
      const mockResponse: Partial<SaleDetail> = {
        id: 'sale-1',
        seller: { id: 'user-5', name: 'César Flores' },
      }
      vi.mocked(http.put).mockResolvedValue({ data: mockResponse })

      const result = await saleApi.assignSeller('sale-1', { sellerUserId: 'user-5' })

      expect(http.put).toHaveBeenCalledWith('/sales/sale-1/seller', { sellerUserId: 'user-5' })
      expect(result).toEqual(mockResponse)
    })

    it('unassignSeller should DELETE /sales/:id/seller', async () => {
      vi.mocked(http.delete).mockResolvedValue({ data: undefined })

      await saleApi.unassignSeller('sale-1')

      expect(http.delete).toHaveBeenCalledWith('/sales/sale-1/seller')
    })
  })

  describe('due date edit endpoint', () => {
    it('setDueDate should PATCH /sales/:id/due-date with payload and return SaleDetail', async () => {
      const mockResponse: Partial<SaleDetail> = {
        id: 'sale-1',
        dueDate: '2026-06-15T00:00:00.000Z',
      }
      vi.mocked(http.patch).mockResolvedValue({ data: mockResponse })

      const result = await saleApi.setDueDate('sale-1', { dueDate: '2026-06-15' })

      expect(http.patch).toHaveBeenCalledWith('/sales/sale-1/due-date', { dueDate: '2026-06-15' })
      expect(result).toEqual(mockResponse)
    })

    it('setDueDate should accept null to clear the due date', async () => {
      const mockResponse: Partial<SaleDetail> = { id: 'sale-1', dueDate: null }
      vi.mocked(http.patch).mockResolvedValue({ data: mockResponse })

      await saleApi.setDueDate('sale-1', { dueDate: null })

      expect(http.patch).toHaveBeenCalledWith('/sales/sale-1/due-date', { dueDate: null })
    })
  })

  describe('chargeDraft', () => {
    it('posts charge payload to draft charge endpoint with idempotency header', async () => {
      const payload: ChargeSalePayload = {
        method: 'cash',
        amountCents: 20000,
      }
      const response: ChargeSaleResponse = {
        saleId: 'sale-1',
        folio: 'A-202605-000001',
        subtotalCents: 20000,
        discountCents: 5000,
        totalCents: 15000,
        paidCents: 20000,
        debtCents: 0,
        changeDueCents: 5000,
        paymentStatus: 'PAID',
        confirmedAt: '2026-05-06T19:00:00.000Z',
      }

      vi.mocked(http.post).mockResolvedValue({ data: response })

      const result = await saleApi.chargeDraft('sale-1', payload, 'idem-key-1')

      expect(http.post).toHaveBeenCalledWith('/sales/drafts/sale-1/charge', payload, {
        headers: {
          'Idempotency-Key': 'idem-key-1',
        },
      })
      expect(result).toEqual(response)
    })

    it('supports non-cash methods with locked amount equal total', async () => {
      const payload: ChargeSalePayload = {
        method: 'card_debit',
        amountCents: 15000,
      }
      const response: ChargeSaleResponse = {
        saleId: 'sale-2',
        folio: 'A-202605-000002',
        subtotalCents: 15000,
        discountCents: 0,
        totalCents: 15000,
        paidCents: 15000,
        debtCents: 0,
        changeDueCents: 0,
        paymentStatus: 'PAID',
        confirmedAt: '2026-05-06T20:00:00.000Z',
      }

      vi.mocked(http.post).mockResolvedValue({ data: response })

      const result = await saleApi.chargeDraft('sale-2', payload, 'idem-key-2')

      expect(http.post).toHaveBeenCalledWith('/sales/drafts/sale-2/charge', payload, {
        headers: {
          'Idempotency-Key': 'idem-key-2',
        },
      })
      expect(result.paidCents).toBe(15000)
      expect(result.changeDueCents).toBe(0)
    })
  })

  describe('searchPosCatalog', () => {
    it('should GET /sales/pos-catalog with query params and return PosCatalogResponse', async () => {
      const params: PosCatalogSearchParams = {
        q: 'aspirina',
        limit: 25,
        offset: 0,
      }

      const mockResponse: PosCatalogResponse = {
        items: [
          {
            id: 'prod-1',
            name: 'Aspirina 500mg',
            sku: 'ASP-500',
            barcode: '7501234567890',
            unit: 'UNIDAD',
            hasVariants: false,
            useStock: true,
            category: { id: 'cat-1', name: 'Medicamentos' },
            brand: { id: 'brand-1', name: 'Bayer' },
            mainImage: 'https://cdn.example.com/asp-main.jpg',
            images: ['https://cdn.example.com/asp-main.jpg'],
            price: {
              priceCents: 4998,
              priceDecimal: 49.98,
              priceListName: 'PUBLICO',
            },
            stock: {
              quantity: 120,
              minQuantity: 10,
            },
            variants: [],
          },
        ],
        total: 1,
        limit: 25,
        offset: 0,
      }

      vi.mocked(http.get).mockResolvedValue({ data: mockResponse })

      const result = await saleApi.searchPosCatalog(params)

      expect(http.get).toHaveBeenCalledWith('/sales/pos-catalog', { params })
      expect(result).toEqual(mockResponse)
      expect(result.items).toHaveLength(1)
      expect(result.items[0]?.name).toBe('Aspirina 500mg')
    })

    it('should send only provided params and omit undefined fields', async () => {
      const params: PosCatalogSearchParams = {
        limit: 25,
        offset: 0,
      }

      const mockResponse: PosCatalogResponse = {
        items: [],
        total: 0,
        limit: 25,
        offset: 0,
      }

      vi.mocked(http.get).mockResolvedValue({ data: mockResponse })

      const result = await saleApi.searchPosCatalog(params)

      expect(http.get).toHaveBeenCalledWith('/sales/pos-catalog', { params })
      expect(result.items).toHaveLength(0)
    })
  })

  describe('listConfirmed', () => {
    it('should GET /sales with typed list params and return full list response', async () => {
      const params: ListSalesParams = {
        page: 1,
        limit: 20,
        sortBy: 'confirmedAt',
        sortOrder: 'desc',
        q: 'jean',
        deliveryStatus: ['PENDING'],
      }

      const response: ConfirmedSalesListResponse = {
        data: [
          {
            id: 'sale-1',
            folio: 'A-202605-000012',
            status: 'CONFIRMED',
            paymentStatus: 'PAID',
            deliveryStatus: 'DELIVERED',
            totalCents: 127000,
            debtCents: 0,
            confirmedAt: '2026-05-06T14:43:00.000Z',
            dueDate: null,
            customer: { id: 'customer-1', name: 'Empresa F.' },
            cashier: { id: 'cashier-1', name: 'cesar flores' },
            seller: null,
            paymentMethods: ['CASH'],
          },
        ],
        pagination: { page: 1, limit: 20, total: 50, totalPages: 3 },
        counts: { all: 50, pendingPayments: 3, notDelivered: 1 },
        summary: { salesCount: 50, totalSoldCents: 6350000, outstandingDebtCents: 0 },
      }

      vi.mocked(http.get).mockResolvedValue({ data: response })

      const result = await saleApi.listConfirmed(params)

      expect(http.get).toHaveBeenCalledWith('/sales', { params })
      expect(result.pagination.totalPages).toBe(3)
      expect(result.counts.notDelivered).toBe(1)
      expect(result.data[0]?.debtCents).toBe(0)
    })

    it('passes already-serialized UTC date params through unchanged', async () => {
      const response: ConfirmedSalesListResponse = {
        data: [],
        pagination: { page: 1, limit: 20, total: 0, totalPages: 0 },
        counts: { all: 0, pendingPayments: 0, notDelivered: 0 },
        summary: { salesCount: 0, totalSoldCents: 0, outstandingDebtCents: 0 },
      }
      vi.mocked(http.get).mockResolvedValue({ data: response })

      const params: ListSalesParams = {
        confirmedFrom: '2026-05-23T06:00:00.000Z',
        confirmedTo: '2026-05-24T05:59:59.999Z',
      }

      await saleApi.listConfirmed(params)

      expect(http.get).toHaveBeenCalledWith('/sales', {
        params,
      })
    })

    it('does not re-transform folio CSV already normalized upstream', async () => {
      const response: ConfirmedSalesListResponse = {
        data: [],
        pagination: { page: 1, limit: 20, total: 0, totalPages: 0 },
        counts: { all: 0, pendingPayments: 0, notDelivered: 0 },
        summary: { salesCount: 0, totalSoldCents: 0, outstandingDebtCents: 0 },
      }
      vi.mocked(http.get).mockResolvedValue({ data: response })

      const params = {
        folio: 'A-202605-000017,A-202605-000018',
      } as unknown as ListSalesParams

      await saleApi.listConfirmed(params)

      expect(http.get).toHaveBeenCalledWith('/sales', {
        params,
      })
    })

    it('regression: accepts Hoy preset UTC range without throwing and calls HTTP', async () => {
      const response: ConfirmedSalesListResponse = {
        data: [],
        pagination: { page: 1, limit: 20, total: 0, totalPages: 0 },
        counts: { all: 0, pendingPayments: 0, notDelivered: 0 },
        summary: { salesCount: 0, totalSoldCents: 0, outstandingDebtCents: 0 },
      }
      vi.mocked(http.get).mockResolvedValue({ data: response })

      const params: ListSalesParams = {
        confirmedFrom: '2026-05-23T06:00:00.000Z',
        confirmedTo: '2026-05-24T05:59:59.999Z',
      }

      await expect(saleApi.listConfirmed(params)).resolves.toEqual(response)
      expect(http.get).toHaveBeenCalledWith('/sales', { params })
      expect(http.get).toHaveBeenCalledTimes(1)
    })

    it('should pass empty params object and keep backend defaults', async () => {
      const response: ConfirmedSalesListResponse = {
        data: [],
        pagination: { page: 1, limit: 20, total: 0, totalPages: 0 },
        counts: { all: 0, pendingPayments: 0, notDelivered: 0 },
        summary: { salesCount: 0, totalSoldCents: 0, outstandingDebtCents: 0 },
      }
      vi.mocked(http.get).mockResolvedValue({ data: response })

      const result = await saleApi.listConfirmed({})

      expect(http.get).toHaveBeenCalledWith('/sales', { params: {} })
      expect(result.data).toHaveLength(0)
    })

    // ODD dashboard-operational-insights OI-5B2 S1: additive, backwards-compatible
    // transport extension. A superseded dashboard query must abort at the HTTP
    // layer, so the TanStack AbortSignal has to reach `http.get`.
    it('forwards an AbortSignal so a superseded request can be cancelled', async () => {
      const response: ConfirmedSalesListResponse = {
        data: [],
        pagination: { page: 1, limit: 5, total: 0, totalPages: 0 },
        counts: { all: 0, pendingPayments: 0, notDelivered: 0 },
        summary: { salesCount: 0, totalSoldCents: 0, outstandingDebtCents: 0 },
      }
      vi.mocked(http.get).mockResolvedValue({ data: response })

      const controller = new AbortController()
      const params: ListSalesParams = {
        page: 1,
        limit: 5,
        status: ['CONFIRMED'],
        sortBy: 'confirmedAt',
        sortOrder: 'desc',
      }

      await saleApi.listConfirmed(params, { signal: controller.signal })

      const [path, config] = vi.mocked(http.get).mock.calls[0] ?? []
      expect(path).toBe('/sales')
      expect(config?.params).toEqual(params)
      expect(config?.signal).toBe(controller.signal)
    })

    it('keeps the legacy one-argument call additive (unchanged params, no signal)', async () => {
      const response: ConfirmedSalesListResponse = {
        data: [],
        pagination: { page: 1, limit: 5, total: 0, totalPages: 0 },
        counts: { all: 0, pendingPayments: 0, notDelivered: 0 },
        summary: { salesCount: 0, totalSoldCents: 0, outstandingDebtCents: 0 },
      }
      vi.mocked(http.get).mockResolvedValue({ data: response })

      const params: ListSalesParams = { page: 1, limit: 5 }

      await saleApi.listConfirmed(params)

      const [path, config] = vi.mocked(http.get).mock.calls[0] ?? []
      expect(path).toBe('/sales')
      expect(config?.params).toEqual(params)
      expect(config?.signal).toBeUndefined()
    })
  })

  describe('getById', () => {
    it('should GET /sales/:id and return sale detail response', async () => {
      const response: SaleDetail = {
        id: 'sale-1',
        folio: 'A-202605-000012',
        status: 'CONFIRMED',
        channel: 'POS',
        register: 'Principal',
        confirmedAt: '2026-05-06T14:43:00.000Z',
        dueDate: null,
        subtotalCents: 127000,
        discountCents: 0,
        totalCents: 127000,
        paidCents: 127000,
        debtCents: 0,
        changeDueCents: 0,
        paymentStatus: 'PAID',
        deliveryStatus: 'DELIVERED',
        customer: { id: 'customer-1', name: 'Empresa F.' },
        cashier: { id: 'cashier-1', name: 'cesar flores' },
        seller: null,
        items: [],
        payments: [],
        timeline: [],
      }
      vi.mocked(http.get).mockResolvedValue({ data: response })

      const result = await saleApi.getById('sale-1')

      expect(http.get).toHaveBeenCalledWith('/sales/sale-1')
      expect(result.folio).toBe('A-202605-000012')
      expect(result.channel).toBe('POS')
    })

    it('should support UUID-like ids and preserve nested arrays', async () => {
      const response: SaleDetail = {
        id: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890',
        folio: 'A-202605-000013',
        status: 'CONFIRMED',
        channel: 'POS',
        register: 'Principal',
        confirmedAt: '2026-05-07T14:43:00.000Z',
        dueDate: null,
        subtotalCents: 17000,
        discountCents: 0,
        totalCents: 17000,
        paidCents: 17000,
        debtCents: 0,
        changeDueCents: 0,
        paymentStatus: 'PAID',
        deliveryStatus: 'DELIVERED',
        customer: null,
        cashier: { id: 'cashier-2', name: 'ana' },
        seller: null,
        items: [
          {
            productName: 'Jean Recto',
            variantName: null,
            imageUrl: null,
            unitPriceCents: 17000,
            quantity: 1,
            discountCents: 0,
            subtotalCents: 17000,
          },
        ],
        payments: [
          {
            method: 'CASH',
            amountCents: 17000,
            tenderedCents: 17000,
            changeCents: 0,
            reference: null,
            paidAt: '2026-05-07T14:43:00.000Z',
            paymentId: 'pay-1',
          },
        ],
        timeline: [
          {
            type: 'SALE_REGISTERED',
            at: '2026-05-07T14:43:00.000Z',
            actor: null,
            register: 'Principal',
          },
        ],
      }
      vi.mocked(http.get).mockResolvedValue({ data: response })

      const result = await saleApi.getById('a1b2c3d4-e5f6-7890-abcd-ef1234567890')

      expect(http.get).toHaveBeenCalledWith('/sales/a1b2c3d4-e5f6-7890-abcd-ef1234567890')
      expect(result.items).toHaveLength(1)
      expect(result.payments[0]?.method).toBe('CASH')
    })

    it('decodes the cancellation fields of a cancelled sale and fills them on an older payload', async () => {
      const confirmed = {
        id: 'sale-1',
        folio: 'A-202605-000012',
        status: 'CONFIRMED',
        channel: 'POS',
        register: 'Principal',
        confirmedAt: '2026-05-06T14:43:00.000Z',
        dueDate: null,
        subtotalCents: 6555,
        discountCents: 0,
        totalCents: 6555,
        paidCents: 6555,
        debtCents: 0,
        changeDueCents: 0,
        paymentStatus: 'PAID',
        deliveryStatus: 'DELIVERED',
        customer: null,
        cashier: { id: 'cashier-1', name: 'cesar flores' },
        seller: null,
        items: [],
        payments: [],
        timeline: [],
      }
      vi.mocked(http.get).mockResolvedValueOnce({
        data: {
          ...confirmed,
          status: 'CANCELED',
          canceledAt: '2026-10-21T20:42:00.000Z',
          cancelReason: 'ORDER_ERROR',
          canceledBy: { id: 'u-9', name: 'Ana Ruiz' },
          refunds: [
            {
              id: 'cmw2iwsa00000r965efhf292s',
              method: 'cash',
              amountCents: 6555,
              settledCents: 2000,
              outstandingCents: 4555,
              reason: 'ORDER_ERROR',
              status: 'PENDING',
              createdAt: '2026-10-21T20:42:00.000Z',
            },
          ],
        },
      })
      vi.mocked(http.get).mockResolvedValueOnce({ data: confirmed })

      const canceled = await saleApi.getById('sale-1')
      const legacy = await saleApi.getById('sale-1')

      expect(canceled.cancelReason).toBe('ORDER_ERROR')
      expect(canceled.refunds?.[0]?.outstandingCents).toBe(4555)
      expect(legacy.refunds).toEqual([])
      expect(legacy.canceledBy).toBeNull()
    })
  })

  describe('getAvailablePrices', () => {
    it('should GET available prices endpoint and return response', async () => {
      const mockResponse: AvailablePricesResponse = {
        saleId: 'sale-1',
        itemId: 'item-1',
        prices: [
          {
            priceListId: 'list-1',
            priceListName: 'PUBLICO',
            priceCents: 2198,
            priceDecimal: 21.98,
            currency: 'MXN',
            isCurrent: true,
          },
        ],
      }

      vi.mocked(http.get).mockResolvedValue({ data: mockResponse })

      const result = await saleApi.getAvailablePrices('sale-1', 'item-1')

      expect(http.get).toHaveBeenCalledWith('/sales/drafts/sale-1/items/item-1/available-prices')
      expect(result.prices[0]?.priceListId).toBe('list-1')
    })
  })

  describe('updateItemPrice', () => {
    const updatedSale: Sale = {
      id: 'sale-1',
      userId: 'user-1',
      status: 'DRAFT',
      items: [],
      createdAt: '2026-04-21T10:00:00Z',
      updatedAt: '2026-04-21T10:00:00Z',
    }

    it('should PATCH with priceListId payload', async () => {
      const payload: OverrideItemPricePayload = { priceListId: 'list-1' }
      vi.mocked(http.patch).mockResolvedValue({ data: updatedSale })

      await saleApi.updateItemPrice('sale-1', 'item-1', payload)

      expect(http.patch).toHaveBeenCalledWith('/sales/drafts/sale-1/items/item-1/price', payload)
    })

    it('should PATCH with customPriceCents payload', async () => {
      const payload: OverrideItemPricePayload = { customPriceCents: 2198 }
      vi.mocked(http.patch).mockResolvedValue({ data: updatedSale })

      await saleApi.updateItemPrice('sale-1', 'item-1', payload)

      expect(http.patch).toHaveBeenCalledWith('/sales/drafts/sale-1/items/item-1/price', payload)
    })

    it.each([400, 403, 404, 409, 422])(
      'should reject documented error status %s',
      async (status) => {
        const payload: OverrideItemPricePayload = { customPriceCents: 2198 }
        const apiError = { response: { status } }
        vi.mocked(http.patch).mockRejectedValue(apiError)

        await expect(saleApi.updateItemPrice('sale-1', 'item-1', payload)).rejects.toEqual(apiError)
      },
    )
  })

  describe('applyItemDiscount', () => {
    const updatedSale: Sale = {
      id: 'sale-1',
      userId: 'user-1',
      status: 'DRAFT',
      items: [],
      createdAt: '2026-04-21T10:00:00Z',
      updatedAt: '2026-04-21T10:00:00Z',
    }

    it('sends PATCH discount request with amount payload', async () => {
      const payload: ApplyItemDiscountPayload = {
        type: 'amount',
        amountCents: 2000,
        title: 'Promo',
      }
      vi.mocked(http.patch).mockResolvedValue({ data: updatedSale })

      await saleApi.applyItemDiscount('sale-1', 'item-1', payload)

      expect(http.patch).toHaveBeenCalledWith('/sales/drafts/sale-1/items/item-1/discount', payload)
    })

    it('sends PATCH discount request with percentage payload', async () => {
      const payload: ApplyItemDiscountPayload = { type: 'percentage', percent: 10 }
      vi.mocked(http.patch).mockResolvedValue({ data: updatedSale })

      await saleApi.applyItemDiscount('sale-1', 'item-1', payload)

      expect(http.patch).toHaveBeenCalledWith('/sales/drafts/sale-1/items/item-1/discount', payload)
    })
  })

  describe('removeItemDiscount', () => {
    it('sends DELETE discount request', async () => {
      const updatedSale: Sale = {
        id: 'sale-1',
        userId: 'user-1',
        status: 'DRAFT',
        items: [],
        createdAt: 'x',
        updatedAt: 'y',
      }
      vi.mocked(http.delete).mockResolvedValue({ data: updatedSale })

      await saleApi.removeItemDiscount('sale-1', 'item-1')

      expect(http.delete).toHaveBeenCalledWith('/sales/drafts/sale-1/items/item-1/discount')
    })
  })

  describe('removeItem', () => {
    it('sends DELETE item request and returns updated sale', async () => {
      const updatedSale: Sale = {
        id: 'sale-1',
        userId: 'user-1',
        status: 'DRAFT',
        items: [],
        createdAt: 'x',
        updatedAt: 'y',
      }
      vi.mocked(http.delete).mockResolvedValue({ data: updatedSale })

      const result = await saleApi.removeItem('sale-1', 'item-1')

      expect(http.delete).toHaveBeenCalledWith('/sales/drafts/sale-1/items/item-1')
      expect(result).toEqual(updatedSale)
    })
  })

  describe('registerDebtPayment', () => {
    it('posts multi-method Form A payload with idempotency header', async () => {
      const payload: DebtPaymentPayload = {
        payments: [
          { method: 'card_credit', amountCents: 15000, reference: 'AUTH-1' },
          { method: 'cash', amountCents: 5000 },
        ],
      }

      const response: DebtPaymentResponse = {
        saleId: 'sale-1',
        paidCents: 30000,
        debtCents: 5000,
        totalCents: 35000,
        paymentStatus: 'PARTIAL',
        paymentIds: ['pay-1', 'pay-2'],
      }

      vi.mocked(http.post).mockResolvedValue({ data: response })

      const result = await saleApi.registerDebtPayment('sale-1', payload, 'idem-debt-1')

      expect(http.post).toHaveBeenCalledWith('/sales/sale-1/payments', payload, {
        headers: {
          'Idempotency-Key': 'idem-debt-1',
        },
      })
      expect(result.paymentStatus).toBe('PARTIAL')
      expect(result.paymentIds).toEqual(['pay-1', 'pay-2'])
    })

    it('posts single-entry Form A payload for cash-only payment', async () => {
      const payload: DebtPaymentPayload = {
        payments: [{ method: 'cash', amountCents: 5000 }],
      }

      const response: DebtPaymentResponse = {
        saleId: 'sale-1',
        paidCents: 35000,
        debtCents: 0,
        totalCents: 35000,
        paymentStatus: 'PAID',
        paymentIds: ['pay-3'],
      }

      vi.mocked(http.post).mockResolvedValue({ data: response })

      const result = await saleApi.registerDebtPayment('sale-1', payload, 'idem-debt-2')

      expect(http.post).toHaveBeenCalledWith('/sales/sale-1/payments', payload, {
        headers: {
          'Idempotency-Key': 'idem-debt-2',
        },
      })
      expect(result.paymentStatus).toBe('PAID')
      expect(result.paymentIds).toEqual(['pay-3'])
    })
  })

  describe('sale comments endpoints', () => {
    it('addComment POSTs to /sales/:id/comments', async () => {
      const response = {
        id: 'comment-1',
        saleId: 'sale-1',
        tenantId: 'tenant-1',
        authorUserId: 'user-1',
        body: 'hola',
        createdAt: '2026-05-06T14:44:00.000Z',
        updatedAt: '2026-05-06T14:44:00.000Z',
        deletedAt: null,
      }
      vi.mocked(http.post).mockResolvedValue({ data: response })

      const result = await saleApi.addComment('sale-1', { body: 'hola' })

      expect(http.post).toHaveBeenCalledWith('/sales/sale-1/comments', { body: 'hola' })
      expect(result.id).toBe('comment-1')
    })

    it('updateComment PATCHes to /sales/:id/comments/:commentId', async () => {
      const response = {
        id: 'comment-1',
        saleId: 'sale-1',
        tenantId: 'tenant-1',
        authorUserId: 'user-1',
        body: 'editado',
        createdAt: '2026-05-06T14:44:00.000Z',
        updatedAt: '2026-05-06T14:45:00.000Z',
        deletedAt: null,
      }
      vi.mocked(http.patch).mockResolvedValue({ data: response })

      const result = await saleApi.updateComment('sale-1', 'comment-1', { body: 'editado' })

      expect(http.patch).toHaveBeenCalledWith('/sales/sale-1/comments/comment-1', {
        body: 'editado',
      })
      expect(result.body).toBe('editado')
    })

    it('deleteComment DELETEs /sales/:id/comments/:commentId', async () => {
      vi.mocked(http.delete).mockResolvedValue({ data: undefined })

      await saleApi.deleteComment('sale-1', 'comment-1')

      expect(http.delete).toHaveBeenCalledWith('/sales/sale-1/comments/comment-1')
    })

    it('maps known backend comment errors to SaleCommentError', async () => {
      vi.mocked(http.post).mockRejectedValueOnce({
        response: { data: { error: 'COMMENT_AUTHOR_FORBIDDEN' } },
      })
      vi.mocked(http.patch).mockRejectedValueOnce({
        response: { data: { error: 'COMMENT_NOT_FOUND' } },
      })
      vi.mocked(http.delete).mockRejectedValueOnce({
        response: { data: { error: 'SALE_NOT_FOUND' } },
      })

      await expect(saleApi.addComment('sale-1', { body: 'x' })).rejects.toMatchObject({
        code: 'COMMENT_AUTHOR_FORBIDDEN',
      })
      await expect(
        saleApi.updateComment('sale-1', 'comment-1', { body: 'x' }),
      ).rejects.toMatchObject({
        code: 'COMMENT_NOT_FOUND',
      })
      await expect(saleApi.deleteComment('sale-1', 'comment-1')).rejects.toMatchObject({
        code: 'SALE_NOT_FOUND',
      })
    })
  })

  describe('promotion endpoints (promotions-in-sale A.2)', () => {
    it('listApplicablePromotions GETs /sales/drafts/:id/applicable-promotions with no body', async () => {
      const response: ListApplicablePromotionsResponse = {
        saleId: '0192b1f0-7c8d-7e0a-9d4a-salebbbbbbb',
        promotions: [
          {
            id: '0192b1f0-7c8d-7e0a-9d4a-pro000000001',
            title: '20% off Aspirina',
            type: 'PRODUCT_DISCOUNT',
          },
          {
            id: '0192b1f0-7c8d-7e0a-9d4a-pro000000002',
            title: '10% off cart over $500',
            type: 'ORDER_DISCOUNT',
          },
        ],
      }
      vi.mocked(http.get).mockResolvedValue({ data: response })

      const result = await saleApi.listApplicablePromotions('0192b1f0-7c8d-7e0a-9d4a-salebbbbbbb')

      expect(http.get).toHaveBeenCalledWith(
        '/sales/drafts/0192b1f0-7c8d-7e0a-9d4a-salebbbbbbb/applicable-promotions',
      )
      expect(result).toEqual(response)
    })

    it('listApplicablePromotions returns empty list when no promos apply', async () => {
      const response: ListApplicablePromotionsResponse = {
        saleId: 'sale-empty',
        promotions: [],
      }
      vi.mocked(http.get).mockResolvedValue({ data: response })

      const result = await saleApi.listApplicablePromotions('sale-empty')

      expect(result.promotions).toEqual([])
    })

    it('applyManualPromotion POSTs to /sales/drafts/:id/manual-promotions/:promotionId with empty body {}', async () => {
      const updatedSale: Sale = {
        id: 'sale-1',
        userId: 'user-1',
        status: 'DRAFT',
        items: [],
        subtotalCents: 10000,
        discountCents: 1500,
        totalCents: 8500,
        createdAt: '2026-04-21T10:00:00Z',
        updatedAt: '2026-04-21T10:01:00Z',
      }
      vi.mocked(http.post).mockResolvedValue({ data: updatedSale })

      const result = await saleApi.applyManualPromotion(
        'sale-1',
        '0192b1f0-7c8d-7e0a-9d4a-pro000000001',
      )

      expect(http.post).toHaveBeenCalledWith(
        '/sales/drafts/sale-1/manual-promotions/0192b1f0-7c8d-7e0a-9d4a-pro000000001',
        {},
      )
      expect(result).toEqual(updatedSale)
    })

    it('removeManualPromotion DELETEs /sales/drafts/:id/manual-promotions/:promotionId and returns Sale', async () => {
      const updatedSale: Sale = {
        id: 'sale-1',
        userId: 'user-1',
        status: 'DRAFT',
        items: [],
        createdAt: '2026-04-21T10:00:00Z',
        updatedAt: '2026-04-21T10:02:00Z',
      }
      vi.mocked(http.delete).mockResolvedValue({ data: updatedSale })

      const result = await saleApi.removeManualPromotion(
        'sale-1',
        '0192b1f0-7c8d-7e0a-9d4a-pro000000001',
      )

      expect(http.delete).toHaveBeenCalledWith(
        '/sales/drafts/sale-1/manual-promotions/0192b1f0-7c8d-7e0a-9d4a-pro000000001',
      )
      expect(result).toEqual(updatedSale)
    })

    it('vetoAutoPromotion DELETEs /sales/drafts/:id/promotions/:promotionId and returns Sale', async () => {
      const updatedSale: Sale = {
        id: 'sale-1',
        userId: 'user-1',
        status: 'DRAFT',
        items: [
          {
            id: 'item-1',
            productId: 'prod-1',
            variantId: null,
            productName: 'Aspirina',
            variantName: null,
            quantity: 1,
            unitPriceCents: 8000,
            unitPriceCurrency: 'MXN',
            promotionId: null,
          },
        ],
        subtotalCents: 8000,
        discountCents: 0,
        totalCents: 8000,
        createdAt: '2026-04-21T10:00:00Z',
        updatedAt: '2026-04-21T10:03:00Z',
      }
      vi.mocked(http.delete).mockResolvedValue({ data: updatedSale })

      const result = await saleApi.vetoAutoPromotion(
        'sale-1',
        '0192b1f0-7c8d-7e0a-9d4a-pro000000002',
      )

      expect(http.delete).toHaveBeenCalledWith(
        '/sales/drafts/sale-1/promotions/0192b1f0-7c8d-7e0a-9d4a-pro000000002',
      )
      expect(result.items[0]?.promotionId).toBeNull()
      expect(result.totalCents).toBe(8000)
    })

    it('passes UUID-style promotionId unchanged into the URL', async () => {
      const response: ListApplicablePromotionsResponse = {
        saleId: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890',
        promotions: [],
      }
      vi.mocked(http.get).mockResolvedValue({ data: response })

      await saleApi.listApplicablePromotions('a1b2c3d4-e5f6-7890-abcd-ef1234567890')

      expect(http.get).toHaveBeenCalledWith(
        '/sales/drafts/a1b2c3d4-e5f6-7890-abcd-ef1234567890/applicable-promotions',
      )
    })
  })

  describe('setPriceList (pos-price-list-tiers)', () => {
    // pos-price-list-tiers: PUT /sales/drafts/:id/price-list with payload
    // { globalPriceListId: string | null }. Returns the updated Sale.
    const updatedSale: Sale = {
      id: 'sale-1',
      userId: 'user-1',
      status: 'DRAFT',
      items: [],
      globalPriceListId: 'list-mayoreo',
      createdAt: '2026-04-21T10:00:00Z',
      updatedAt: '2026-04-21T10:20:00Z',
    }

    it('PUTs the payload to /sales/drafts/:id/price-list and returns the updated Sale', async () => {
      vi.mocked(http.put).mockResolvedValue({ data: updatedSale })

      const result = await saleApi.setPriceList('sale-1', { globalPriceListId: 'list-mayoreo' })

      expect(http.put).toHaveBeenCalledWith('/sales/drafts/sale-1/price-list', {
        globalPriceListId: 'list-mayoreo',
      })
      expect(result).toEqual(updatedSale)
      expect(result.globalPriceListId).toBe('list-mayoreo')
    })

    it('accepts null to clear the active price list', async () => {
      const clearedSale: Sale = { ...updatedSale, globalPriceListId: null }
      vi.mocked(http.put).mockResolvedValue({ data: clearedSale })

      const result = await saleApi.setPriceList('sale-1', { globalPriceListId: null })

      expect(http.put).toHaveBeenCalledWith('/sales/drafts/sale-1/price-list', {
        globalPriceListId: null,
      })
      expect(result.globalPriceListId).toBeNull()
    })

    it.each([400, 403, 404, 409])('rejects documented error status %s', async (status) => {
      const apiError = { response: { status } }
      vi.mocked(http.put).mockRejectedValue(apiError)

      await expect(
        saleApi.setPriceList('sale-1', { globalPriceListId: 'list-mayoreo' }),
      ).rejects.toEqual(apiError)
    })
  })

  // sales-pdf-download: PDF receipt download for confirmed sales.
  // GET /sales/:id/pdf?format=receipt-a4|receipt-ticket returns a binary PDF
  // Blob with Content-Disposition. Errors come back as a Blob too — they
  // need .text() + JSON.parse() to extract the domain code.
  describe('getPdfBlob (sales-pdf-download)', () => {
    const makeBlob = (text: string) => new Blob([text], { type: 'application/json' })

    it('should GET /sales/:id/pdf with format param and responseType blob, returning the Blob', async () => {
      const pdfBytes = new Blob(['%PDF-1.4 fake bytes'], { type: 'application/pdf' })
      vi.mocked(http.get).mockResolvedValue({ data: pdfBytes })

      const result = await saleApi.getPdfBlob('sale-1', 'receipt-a4')

      expect(http.get).toHaveBeenCalledWith(
        '/sales/sale-1/pdf',
        expect.objectContaining({
          params: { format: 'receipt-a4' },
          responseType: 'blob',
        }),
      )
      expect(result).toBe(pdfBytes)
    })

    // CLIENTES-15 / handoff 49 §7: the server names its files (`filename*` first); the bytes carry that name.
    it('names the bytes after the server Content-Disposition, preferring filename*', async () => {
      vi.mocked(http.get).mockResolvedValue({
        data: new Blob(['%PDF'], { type: 'application/pdf' }),
        headers: {
          'content-disposition':
            "attachment; filename=\"recibo-A-202612-000018.pdf\"; filename*=UTF-8''Recibo%20-%20Jos%C3%A9%20-%20A-202612-000018.pdf",
        },
      })

      const result = await saleApi.getPdfBlob('sale-1', 'receipt-a4')

      expect(result).toBeInstanceOf(File)
      expect((result as File).name).toBe('Recibo - José - A-202612-000018.pdf')
      expect(result.type).toBe('application/pdf')
    })

    it('should pass the receipt-ticket format param through unchanged', async () => {
      const pdfBytes = new Blob(['%PDF-1.4 ticket bytes'], { type: 'application/pdf' })
      vi.mocked(http.get).mockResolvedValue({ data: pdfBytes })

      const result = await saleApi.getPdfBlob('sale-abc', 'receipt-ticket')

      expect(http.get).toHaveBeenCalledWith(
        '/sales/sale-abc/pdf',
        expect.objectContaining({
          params: { format: 'receipt-ticket' },
          responseType: 'blob',
        }),
      )
      expect(result).toBe(pdfBytes)
    })

    it('should parse known backend PDF error codes from a Blob error body and throw SalePdfError', async () => {
      vi.mocked(http.get).mockRejectedValueOnce({
        response: { status: 400, data: makeBlob(JSON.stringify({ error: 'INVALID_FORMAT' })) },
      })
      vi.mocked(http.get).mockRejectedValueOnce({
        response: { status: 400, data: makeBlob(JSON.stringify({ error: 'SALE_NOT_CONFIRMED' })) },
      })
      vi.mocked(http.get).mockRejectedValueOnce({
        response: {
          status: 500,
          data: makeBlob(JSON.stringify({ error: 'PDF_GENERATION_FAILED' })),
        },
      })

      await expect(saleApi.getPdfBlob('sale-1', 'receipt-a4')).rejects.toMatchObject({
        code: 'INVALID_FORMAT',
      })
      await expect(saleApi.getPdfBlob('sale-1', 'receipt-a4')).rejects.toMatchObject({
        code: 'SALE_NOT_CONFIRMED',
      })
      await expect(saleApi.getPdfBlob('sale-1', 'receipt-a4')).rejects.toMatchObject({
        code: 'PDF_GENERATION_FAILED',
      })
    })

    it('should rethrow the original axios error when the Blob body has no known code', async () => {
      const apiError = {
        response: {
          status: 503,
          data: makeBlob(JSON.stringify({ error: 'SOME_UNKNOWN_CODE' })),
        },
      }
      vi.mocked(http.get).mockRejectedValue(apiError)

      await expect(saleApi.getPdfBlob('sale-1', 'receipt-a4')).rejects.toBe(apiError)
    })

    it('should rethrow the original axios error when the error body is not a Blob (network failures)', async () => {
      const networkError = new Error('Network Error')
      vi.mocked(http.get).mockRejectedValue(networkError)

      await expect(saleApi.getPdfBlob('sale-1', 'receipt-a4')).rejects.toBe(networkError)
    })
  })
  // sales-pos-charge REQ-NEW-1 / REQ-NEW-7: PATCH reference-edit endpoint.
  // No Idempotency-Key (consistent with setDueDate / updateComment /
  // deleteComment PATCH/DELETE shape).
  describe('updatePaymentReference (sales-pos-charge WU-B.1)', () => {
    const updated: UpdatedPaymentReference = {
      paymentId: 'pay-1',
      method: 'CARD_DEBIT',
      amountCents: 127000,
      reference: 'AUTH-42',
      paidAt: '2026-05-06T14:43:00.000Z',
    }

    it('PATCHes /sales/:saleId/payments/:paymentId/reference with the payload and no Idempotency-Key', async () => {
      vi.mocked(http.patch).mockResolvedValue({ data: updated })

      const result = await saleApi.updatePaymentReference('sale-1', 'pay-1', {
        reference: 'AUTH-42',
      })

      expect(http.patch).toHaveBeenCalledWith('/sales/sale-1/payments/pay-1/reference', {
        reference: 'AUTH-42',
      })
      expect(result).toEqual(updated)
    })

    it('forwards a null reference to clear the stored value', async () => {
      vi.mocked(http.patch).mockResolvedValue({ data: { ...updated, reference: null } })

      await saleApi.updatePaymentReference('sale-1', 'pay-1', { reference: null })

      expect(http.patch).toHaveBeenCalledWith('/sales/sale-1/payments/pay-1/reference', {
        reference: null,
      })
    })

    it('surfaces a 404 backend code as ReferenceUpdateError("ENTITY_NOT_FOUND")', async () => {
      vi.mocked(http.patch).mockRejectedValueOnce({
        response: { status: 404, data: { error: 'ENTITY_NOT_FOUND' } },
      })

      await expect(
        saleApi.updatePaymentReference('sale-1', 'pay-1', { reference: 'AUTH-42' }),
      ).rejects.toMatchObject({ code: 'ENTITY_NOT_FOUND' })
    })

    it('surfaces a 403 backend code as ReferenceUpdateError("SALE_UPDATE_FORBIDDEN")', async () => {
      vi.mocked(http.patch).mockRejectedValueOnce({
        response: { status: 403, data: { error: 'SALE_UPDATE_FORBIDDEN' } },
      })

      await expect(
        saleApi.updatePaymentReference('sale-1', 'pay-1', { reference: 'AUTH-42' }),
      ).rejects.toMatchObject({ code: 'SALE_UPDATE_FORBIDDEN' })
    })

    it('rethrows an unknown axios error unchanged so callers can fall back to generic copy', async () => {
      const apiError = { response: { status: 500, data: { error: 'INTERNAL_SERVER_ERROR' } } }
      vi.mocked(http.patch).mockRejectedValue(apiError)

      await expect(
        saleApi.updatePaymentReference('sale-1', 'pay-1', { reference: 'AUTH-42' }),
      ).rejects.toBe(apiError)
    })
  })
})

// ─── sdd custom-payment-methods S4A: getPaymentMethods (REQ-PT-003) ─────────
//
// GET /sales/payment-methods returns the active catalog projection. The
// tenant scope is implicit (the JWT carries it), so no query params. Pin:
//   - URL is exactly `/sales/payment-methods` (no query params).
//   - The response is unwrapped from `.data`.

import type { ActivePaymentMethodProjection } from '../../interfaces/sale.types'

describe('saleApi.getPaymentMethods (sdd custom-payment-methods S4A, REQ-PT-003)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('GETs /sales/payment-methods with no query params', async () => {
    const sample: ActivePaymentMethodProjection[] = [
      {
        id: 'a4f1c2d3-1111-4111-8111-111111111111',
        name: 'Mercado Pago',
        category: 'transfer',
        subtitle: 'Link',
      },
    ]
    vi.mocked(http.get).mockResolvedValue({ data: sample })

    const result = await saleApi.getPaymentMethods()

    expect(http.get).toHaveBeenCalledWith('/sales/payment-methods')
    expect(vi.mocked(http.get).mock.calls[0]?.[1]).toBeUndefined()
    expect(result).toEqual(sample)
  })

  it('returns the unwrapped projection list', async () => {
    const sample: ActivePaymentMethodProjection[] = []
    vi.mocked(http.get).mockResolvedValue({ data: sample })
    expect(await saleApi.getPaymentMethods()).toEqual([])
  })
})

// ─── ODD dashboard-operational-insights OI-5B1: listPendingRefunds ──────────
//
// GET /sales/refunds/pending is guarded by the exact `read:SaleRefund`
// permission and resolves tenant/branch from the JWT. The response is UNTRUSTED
// network input: this boundary validates it and REJECTS any deviation instead of
// coercing, normalizing, deriving, sorting, truncating or repairing it. Backend
// ordering (createdAt asc, id asc) is authoritative and is never re-sorted here.

import type {
  PendingRefundRow,
  PendingRefundsQuery,
  PendingRefundsResponse,
} from '../../interfaces/pending-refund.types'

const PENDING_REQUEST: PendingRefundsQuery = { page: 1, limit: 5 }

const PENDING_ROWS: PendingRefundRow[] = [
  {
    id: 'refund-1',
    saleId: 'sale-1',
    method: 'card_debit',
    amountCents: 50000,
    settledCents: 20000,
    outstandingCents: 30000,
    reason: 'CUSTOMER_REQUEST',
    status: 'PENDING',
    createdAt: '2026-05-06T14:43:00.000Z',
  },
  {
    id: 'refund-2',
    saleId: 'sale-2',
    method: 'cash',
    amountCents: 12000,
    settledCents: 0,
    outstandingCents: 12000,
    reason: 'OTHER',
    status: 'PENDING',
    createdAt: '2026-05-07T09:15:30.500Z',
  },
]

const PENDING_PAYLOAD: PendingRefundsResponse = {
  data: PENDING_ROWS,
  pagination: { page: 1, limit: 5, total: 2, totalPages: 1 },
}

function pendingPayloadWith(
  mutate: (payload: Record<string, unknown>) => void,
): Record<string, unknown> {
  const copy = structuredClone(PENDING_PAYLOAD) as unknown as Record<string, unknown>
  mutate(copy)
  return copy
}

function pendingRowWith(
  index: number,
  mutate: (row: Record<string, unknown>) => void,
): Record<string, unknown> {
  const copy = structuredClone(PENDING_PAYLOAD) as unknown as Record<string, unknown>
  const rows = copy.data as Array<Record<string, unknown>>
  mutate(rows[index] as Record<string, unknown>)
  return copy
}

async function rejectPending(
  data: unknown,
  request: PendingRefundsQuery = PENDING_REQUEST,
): Promise<void> {
  vi.mocked(http.get).mockResolvedValue({ data, status: 200 } as never)
  await expect(saleApi.listPendingRefunds(request)).rejects.toThrow()
}

describe('saleApi.listPendingRefunds (ODD dashboard-operational-insights OI-5B1)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('GETs the exact refunds path rebuilding only { page, limit } from a polluted object', async () => {
    vi.mocked(http.get).mockResolvedValue({ data: PENDING_PAYLOAD, status: 200 } as never)

    // Tenant/branch/status/sort belong to the JWT and the backend queue order:
    // a buggy caller must not widen the wire surface.
    const polluted = {
      page: 1,
      limit: 5,
      tenantId: 'tenant-1',
      branchId: 'branch-1',
      status: 'PENDING',
      sortBy: 'createdAt',
      sortOrder: 'desc',
    } as unknown as PendingRefundsQuery

    await saleApi.listPendingRefunds(polluted)

    expect(http.get).toHaveBeenCalledTimes(1)
    const [path, config] = vi.mocked(http.get).mock.calls[0] ?? []
    expect(path).toBe('/sales/refunds/pending')
    expect(config?.params).toEqual({ page: 1, limit: 5 })
    expect(Object.keys(config?.params as object)).toEqual(['page', 'limit'])
  })

  it('forwards the AbortSignal so a superseded request is cancelled', async () => {
    vi.mocked(http.get).mockResolvedValue({ data: PENDING_PAYLOAD, status: 200 } as never)
    const controller = new AbortController()

    await saleApi.listPendingRefunds(PENDING_REQUEST, { signal: controller.signal })

    const [, config] = vi.mocked(http.get).mock.calls[0] ?? []
    expect(config?.signal).toBe(controller.signal)
  })

  it('returns the exact parsed rows in authoritative backend order', async () => {
    vi.mocked(http.get).mockResolvedValue({ data: PENDING_PAYLOAD, status: 200 } as never)

    const result = await saleApi.listPendingRefunds(PENDING_REQUEST)

    expect(result).toEqual(PENDING_PAYLOAD)
    expect(result.data.map((row) => row.id)).toEqual(['refund-1', 'refund-2'])
    expect(result.pagination).toEqual({ page: 1, limit: 5, total: 2, totalPages: 1 })
  })

  it('accepts the exact empty page (data [] / total 0 / totalPages 0)', async () => {
    const empty: PendingRefundsResponse = {
      data: [],
      pagination: { page: 1, limit: 5, total: 0, totalPages: 0 },
    }
    vi.mocked(http.get).mockResolvedValue({ data: empty, status: 200 } as never)

    await expect(saleApi.listPendingRefunds(PENDING_REQUEST)).resolves.toEqual(empty)
  })

  it('accepts a current page beyond totalPages returning empty (not a rejection basis)', async () => {
    const beyond: PendingRefundsResponse = {
      data: [],
      pagination: { page: 2, limit: 5, total: 3, totalPages: 1 },
    }
    vi.mocked(http.get).mockResolvedValue({ data: beyond, status: 200 } as never)

    await expect(saleApi.listPendingRefunds({ page: 2, limit: 5 })).resolves.toEqual(beyond)
  })

  it('rejects unknown or missing keys anywhere in the envelope', async () => {
    await rejectPending(
      pendingPayloadWith((payload) => {
        payload.extraCents = 1
      }),
    )
    await rejectPending(
      pendingPayloadWith((payload) => {
        delete payload.data
      }),
    )
    await rejectPending(
      pendingPayloadWith((payload) => {
        delete payload.pagination
      }),
    )
    await rejectPending(
      pendingPayloadWith((payload) => {
        ;(payload.pagination as Record<string, unknown>).hasNext = true
      }),
    )
    await rejectPending(
      pendingRowWith(0, (row) => {
        row.currency = 'MXN'
      }),
    )
    await rejectPending(
      pendingRowWith(0, (row) => {
        delete row.reason
      }),
    )
  })

  it('rejects unknown enum values and any non-PENDING status', async () => {
    await rejectPending(
      pendingRowWith(0, (row) => {
        row.method = 'crypto'
      }),
    )
    await rejectPending(
      pendingRowWith(0, (row) => {
        row.reason = 'WHATEVER'
      }),
    )
    await rejectPending(
      pendingRowWith(0, (row) => {
        row.status = 'SETTLED'
      }),
    )
  })

  it('accepts every documented refund method', async () => {
    for (const method of ['cash', 'card_credit', 'card_debit', 'transfer', 'credit']) {
      vi.mocked(http.get).mockResolvedValue({
        data: pendingRowWith(0, (row) => {
          row.method = method
        }),
        status: 200,
      } as never)

      await expect(saleApi.listPendingRefunds(PENDING_REQUEST)).resolves.toBeDefined()
    }
  })

  it('accepts every documented cancel reason', async () => {
    for (const reason of [
      'CUSTOMER_REQUEST',
      'ORDER_ERROR',
      'OUT_OF_STOCK',
      'DUPLICATE_SALE',
      'OTHER',
    ]) {
      vi.mocked(http.get).mockResolvedValue({
        data: pendingRowWith(0, (row) => {
          row.reason = reason
        }),
        status: 200,
      } as never)

      await expect(saleApi.listPendingRefunds(PENDING_REQUEST)).resolves.toBeDefined()
    }
  })

  it('rejects a non-ISO createdAt', async () => {
    for (const createdAt of [
      '2026-05-06',
      '2026-05-06 14:43:00',
      '06/05/2026',
      'not-a-date',
      '2026-13-45T99:99:99Z',
    ]) {
      await rejectPending(
        pendingRowWith(0, (row) => {
          row.createdAt = createdAt
        }),
      )
    }
  })

  it.each([
    ['negative', -1],
    ['fractional', 12.5],
    ['unsafe', Number.MAX_SAFE_INTEGER + 2],
    ['string', '100'],
    ['null', null],
  ])('rejects a %s money value on the row', async (_label, value) => {
    for (const field of ['amountCents', 'settledCents', 'outstandingCents']) {
      await rejectPending(
        pendingRowWith(0, (row) => {
          row[field] = value
        }),
      )
    }
  })

  it.each([
    ['negative', -1],
    ['fractional', 12.5],
    ['unsafe', Number.MAX_SAFE_INTEGER + 2],
    ['string', '1'],
  ])('rejects a %s pagination count', async (_label, value) => {
    for (const field of ['total', 'totalPages', 'page', 'limit']) {
      await rejectPending(
        pendingPayloadWith((payload) => {
          ;(payload.pagination as Record<string, unknown>)[field] = value
        }),
      )
    }
  })

  it('rejects a limit outside 1..100 even when it echoes the request bounds check', async () => {
    await rejectPending(
      pendingPayloadWith((payload) => {
        ;(payload.pagination as Record<string, unknown>).limit = 101
      }),
    )
    await rejectPending(
      pendingPayloadWith((payload) => {
        ;(payload.pagination as Record<string, unknown>).limit = 0
      }),
    )
  })

  it('rejects a response page or limit that does not echo the request', async () => {
    await rejectPending(
      pendingPayloadWith((payload) => {
        ;(payload.pagination as Record<string, unknown>).page = 2
      }),
      { page: 1, limit: 5 },
    )
    await rejectPending(
      pendingPayloadWith((payload) => {
        ;(payload.pagination as Record<string, unknown>).limit = 10
      }),
      { page: 1, limit: 5 },
    )
  })

  it('rejects a data list longer than the response limit', async () => {
    await rejectPending(
      pendingPayloadWith((payload) => {
        payload.pagination = { page: 1, limit: 1, total: 2, totalPages: 2 }
      }),
      { page: 1, limit: 1 },
    )
  })

  it('rejects an invalid totalPages (must be ceil(total/limit) or 0 for an empty total)', async () => {
    await rejectPending(
      pendingPayloadWith((payload) => {
        ;(payload.pagination as Record<string, unknown>).totalPages = 3
      }),
    )
    await rejectPending(
      pendingPayloadWith((payload) => {
        payload.pagination = { page: 1, limit: 5, total: 0, totalPages: 1 }
      }),
    )
  })

  it('accepts the exact ceil(total/limit) totalPages boundary', async () => {
    const boundary: PendingRefundsResponse = {
      data: [PENDING_ROWS[0] as PendingRefundRow],
      pagination: { page: 1, limit: 5, total: 6, totalPages: 2 },
    }
    vi.mocked(http.get).mockResolvedValue({ data: boundary, status: 200 } as never)

    await expect(saleApi.listPendingRefunds(PENDING_REQUEST)).resolves.toEqual(boundary)
  })

  it('accepts a full page at the limit boundary for a later page (multi-page queue)', async () => {
    const rows = Array.from(
      { length: 5 },
      (_, index): PendingRefundRow => ({
        ...(PENDING_ROWS[0] as PendingRefundRow),
        id: `refund-${index}`,
        saleId: `sale-${index}`,
        createdAt: `2026-05-0${index + 1}T00:00:00.000Z`,
      }),
    )
    const page2: PendingRefundsResponse = {
      data: rows,
      pagination: { page: 2, limit: 5, total: 12, totalPages: 3 },
    }
    vi.mocked(http.get).mockResolvedValue({ data: page2, status: 200 } as never)

    const result = await saleApi.listPendingRefunds({ page: 2, limit: 5 })

    expect(result).toEqual(page2)
    expect(result.data.map((row) => row.id)).toEqual([
      'refund-0',
      'refund-1',
      'refund-2',
      'refund-3',
      'refund-4',
    ])
  })

  it('rejects inconsistent money invariants', async () => {
    // settled > amount
    await rejectPending(
      pendingRowWith(0, (row) => {
        row.amountCents = 100
        row.settledCents = 150
        row.outstandingCents = 0
      }),
    )
    // outstanding !== amount - settled
    await rejectPending(
      pendingRowWith(0, (row) => {
        row.amountCents = 100
        row.settledCents = 50
        row.outstandingCents = 999
      }),
    )
  })

  it('accepts the exact outstanding === amount - settled invariant', async () => {
    vi.mocked(http.get).mockResolvedValue({
      data: pendingRowWith(0, (row) => {
        row.amountCents = 100
        row.settledCents = 100
        row.outstandingCents = 0
      }),
      status: 200,
    } as never)

    await expect(saleApi.listPendingRefunds(PENDING_REQUEST)).resolves.toBeDefined()
  })
})
