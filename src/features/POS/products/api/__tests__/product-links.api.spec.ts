/** linked-products T2 (handoff 75 §3, §4, §7): typed, defensive transport of the linked-products API. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { http } from '@/core/shared/api/http'
import { parseLinkedCopiesOutcome, productLinksApi } from '../product-links.api'
import { productApi } from '../product.api'

vi.mock('@/core/shared/api/http', () => ({
  http: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}))

beforeEach(() => vi.clearAllMocks())

describe('GET /product-links/branches (§3.1)', () => {
  it('parses the branches and drops malformed items', async () => {
    vi.mocked(http.get).mockResolvedValue({
      data: {
        items: [
          { tenantId: 't-norte', name: 'Sucursal Norte', canRead: true, canCreate: true, canEdit: false },
          { tenantId: 't-sur', name: 'Sucursal Sur', canRead: true, canCreate: false },
          { name: 'sin id' },
          null,
        ],
      },
    })
    const branches = await productLinksApi.listBranches()
    expect(http.get).toHaveBeenCalledWith('/product-links/branches')
    expect(branches).toEqual([
      { tenantId: 't-norte', name: 'Sucursal Norte', canRead: true, canCreate: true, canEdit: false },
      { tenantId: 't-sur', name: 'Sucursal Sur', canRead: true, canCreate: false, canEdit: false },
    ])
  })

  it('reads an unexpected body as no branches', async () => {
    vi.mocked(http.get).mockResolvedValue({ data: { nope: true } })
    expect(await productLinksApi.listBranches()).toEqual([])
  })
})

describe('linkedCopies parsing (§4.1, §4.3)', () => {
  it('keeps each status with nullable ids, reasons and warnings', () => {
    const outcome = parseLinkedCopiesOutcome({
      groupId: 'g1',
      results: [
        { tenantId: 'a', status: 'CREATED', productId: 'p-a', warnings: ['IMAGES_NOT_COPIED', 'OTHER'] },
        { tenantId: 'b', status: 'SKIPPED', reason: 'SKU_TAKEN', conflictProductId: null },
        { tenantId: 'c', status: 'SKIPPED', reason: 'VALIDATION', code: 'INVALID_ARGUMENT', message: 'Catalog price list selection is invalid' },
        { tenantId: 'd', status: 'FAILED', reason: 'UNEXPECTED' },
        { tenantId: 'e', status: 'SKIPPED', reason: 'SOMETHING_NEW' },
        { status: 'CREATED' },
      ],
    })
    expect(outcome).toEqual({
      groupId: 'g1',
      results: [
        { tenantId: 'a', status: 'CREATED', productId: 'p-a', warnings: ['IMAGES_NOT_COPIED'] },
        { tenantId: 'b', status: 'SKIPPED', reason: 'SKU_TAKEN', productId: null, conflictProductId: null, code: null, message: null },
        {
          tenantId: 'c',
          status: 'SKIPPED',
          reason: 'VALIDATION',
          productId: null,
          conflictProductId: null,
          code: 'INVALID_ARGUMENT',
          message: 'Catalog price list selection is invalid',
        },
        { tenantId: 'd', status: 'FAILED', reason: 'UNEXPECTED' },
        // An unknown reason still reports the branch (never silently lost), as a validation skip.
        { tenantId: 'e', status: 'SKIPPED', reason: 'VALIDATION', productId: null, conflictProductId: null, code: null, message: null },
      ],
    })
  })

  it('reads a missing or malformed outcome as null', () => {
    expect(parseLinkedCopiesOutcome(undefined)).toBeNull()
    expect(parseLinkedCopiesOutcome({ groupId: 'g' })).toEqual({ groupId: 'g', results: [] })
  })

  it('POST /products surfaces linkedCopies on the created product', async () => {
    vi.mocked(http.post).mockResolvedValue({
      data: {
        id: 'p1',
        name: 'Croqueta',
        linkedCopies: { groupId: 'g1', results: [{ tenantId: 'n', status: 'CREATED', productId: 'p2' }] },
      },
    })
    const created = await productApi.create({
      name: 'Croqueta',
      useStock: true,
      quantity: 3,
      minQuantity: 0,
      sellInPos: true,
      includeInOnlineCatalog: true,
      requiresPrescription: false,
      chargeProductTaxes: true,
      priceCents: 100,
      alsoCreateIn: [{ tenantId: 'n', mode: 'SAME', initialStock: 2 }],
    })
    expect(http.post).toHaveBeenCalledWith('/products', expect.objectContaining({ alsoCreateIn: [{ tenantId: 'n', mode: 'SAME', initialStock: 2 }] }))
    expect(created.linkedCopies).toEqual({
      groupId: 'g1',
      results: [{ tenantId: 'n', status: 'CREATED', productId: 'p2', warnings: [] }],
    })
  })

  it('POST /products without linkedCopies maps linkedCopies to null', async () => {
    vi.mocked(http.post).mockResolvedValue({ data: { id: 'p1', name: 'Croqueta' } })
    const created = await productApi.create({
      name: 'Croqueta',
      useStock: false,
      quantity: 0,
      minQuantity: 0,
      sellInPos: true,
      includeInOnlineCatalog: true,
      requiresPrescription: false,
      chargeProductTaxes: true,
      priceCents: 100,
    })
    expect(created.linkedCopies).toBeNull()
  })
})

describe('POST /product-links/copies (§4.2)', () => {
  it('sends the items and parses each item with its results', async () => {
    vi.mocked(http.post).mockResolvedValue({
      data: {
        items: [
          { sourceProductId: 'p1', groupId: 'g1', results: [{ tenantId: 'n', status: 'SKIPPED', reason: 'ALREADY_LINKED', productId: null }] },
          { sourceProductId: 'p9', error: 'NOT_FOUND', groupId: null, results: [] },
        ],
      },
    })
    const items = await productLinksApi.copy([{ sourceProductId: 'p1', targets: [{ tenantId: 'n', mode: 'SAME' }] }])
    expect(http.post).toHaveBeenCalledWith('/product-links/copies', {
      items: [{ sourceProductId: 'p1', targets: [{ tenantId: 'n', mode: 'SAME' }] }],
    })
    expect(items).toEqual([
      {
        sourceProductId: 'p1',
        groupId: 'g1',
        error: null,
        results: [{ tenantId: 'n', status: 'SKIPPED', reason: 'ALREADY_LINKED', productId: null, conflictProductId: null, code: null, message: null }],
      },
      { sourceProductId: 'p9', groupId: null, error: 'NOT_FOUND', results: [] },
    ])
  })
})

describe('GET /products/:id/linked (§3.3)', () => {
  it('parses access, stock and differing fields; NONE carries neither', async () => {
    vi.mocked(http.get).mockResolvedValue({
      data: {
        groupId: 'g1',
        branches: [
          {
            tenantId: 'n',
            name: 'Norte',
            access: 'EDIT',
            productId: 'p2',
            productName: 'Croquetas 2kg',
            archived: false,
            stock: {
              stockOnHand: 12,
              availableToSell: 10,
              stockOnHandDisplay: '12',
              availableToSellDisplay: '10',
              displayUnit: null,
              variants: [{ variantLinkKey: null, variantId: 'v1', stockOnHand: 4, availableToSell: 4, stockOnHandDisplay: '4', availableToSellDisplay: '4' }],
            },
            differingFields: ['priceCents', 7],
            differingValues: { priceCents: 72000 },
          },
          { tenantId: 's', name: 'Sur', access: 'NONE', productId: null, productName: null, archived: null, stock: { stockOnHand: 1 } },
          { tenantId: 'x', name: 'Raro', access: 'ADMIN' },
        ],
      },
    })
    const linked = await productLinksApi.getLinked('p1')
    expect(http.get).toHaveBeenCalledWith('/products/p1/linked')
    expect(linked.groupId).toBe('g1')
    expect(linked.branches[0]).toEqual({
      tenantId: 'n',
      name: 'Norte',
      access: 'EDIT',
      productId: 'p2',
      productName: 'Croquetas 2kg',
      archived: false,
      stock: {
        stockOnHand: 12,
        availableToSell: 10,
        stockOnHandDisplay: '12',
        availableToSellDisplay: '10',
        displayUnit: null,
        variants: [{ variantLinkKey: null, variantId: 'v1', name: null, sku: null, barcode: null, stockOnHand: 4, availableToSell: 4, stockOnHandDisplay: '4', availableToSellDisplay: '4' }],
      },
      differingFields: ['priceCents'],
      differingValues: { priceCents: 72000 },
    })
    expect(linked.branches[1]).toMatchObject({ access: 'NONE', stock: null, differingFields: [], differingValues: {} })
    // An unknown access is read as the least privilege.
    expect(linked.branches[2]).toMatchObject({ access: 'NONE', productId: null, stock: null })
  })

  it('reads a product without a group as groupId null and no branches', async () => {
    vi.mocked(http.get).mockResolvedValue({ data: { groupId: null, branches: [] } })
    expect(await productLinksApi.getLinked('p1')).toEqual({ groupId: null, branches: [] })
  })
})

describe('linked-products preference (§7)', () => {
  it('reads a known mode and an unknown one as ASK', async () => {
    vi.mocked(http.get).mockResolvedValueOnce({ data: { applyMode: 'ALL_EXCEPT_OWN' } })
    expect(await productLinksApi.getPreference()).toEqual({ applyMode: 'ALL_EXCEPT_OWN' })
    vi.mocked(http.get).mockResolvedValueOnce({ data: { applyMode: 'SOMETIMES' } })
    expect(await productLinksApi.getPreference()).toEqual({ applyMode: 'ASK' })
    expect(http.get).toHaveBeenCalledWith('/me/preferences/linked-products')
  })

  it('saves the mode with PUT', async () => {
    vi.mocked(http.put).mockResolvedValue({ data: { applyMode: 'NEVER' } })
    expect(await productLinksApi.setPreference('NEVER')).toEqual({ applyMode: 'NEVER' })
    expect(http.put).toHaveBeenCalledWith('/me/preferences/linked-products', { applyMode: 'NEVER' })
  })
})

describe('linkedBranchCount on list rows (§3.2)', () => {
  it('maps the count and defaults to 0 when absent', async () => {
    vi.mocked(http.get).mockResolvedValue({
      data: [
        { id: 'a', name: 'A', linkedBranchCount: 2 },
        { id: 'b', name: 'B' },
      ],
    })
    const page = await productApi.getPaginated({ pageIndex: 0, pageSize: 10 } as never)
    expect(page.data.map((row) => row.linkedBranchCount)).toEqual([2, 0])
  })
})
