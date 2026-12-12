/** linked-products T5 (handoff 75 §6): suggestions, link existing, pair variants, unlink and dismissals. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { http } from '@/core/shared/api/http'
import { productLinksApi } from '../product-links.api'

vi.mock('@/core/shared/api/http', () => ({
  http: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}))

beforeEach(() => vi.clearAllMocks())

describe('GET /product-links/suggestions (§6.1)', () => {
  it('sends only the filters that are set and parses grouped rows', async () => {
    vi.mocked(http.get).mockResolvedValue({
      data: {
        items: [
          {
            product: { productId: 'p1', productName: 'Croquetas 2kg', sku: 'CR-2', barcode: '7501234567890', groupId: null, linkedBranchCount: 0 },
            candidates: [
              {
                tenantId: 'norte', name: 'Norte', productId: 'n1', productName: 'Croquetas 2 kg', sku: 'cr-2', barcode: '7501234567890',
                groupId: null, reasons: ['BARCODE', 'SKU', 'SOMETHING_NEW'], confidence: 'EXACT', dismissed: null,
              },
              {
                tenantId: 'sur', name: 'Sur', productId: 's1', productName: 'Croquetas 2kg', sku: null, barcode: null,
                groupId: 'g9', reasons: ['NAME'], confidence: 'POSSIBLE',
                dismissed: { id: 'd1', by: { userId: 'u1', name: 'Laura' }, at: '2026-12-12T10:00:00.000Z' },
              },
              { tenantId: 'x', productId: 'x1', reasons: [], confidence: 'EXACT' },
              { name: 'sin sucursal' },
            ],
            ambiguousBranches: ['norte', 7],
          },
          { product: { productName: 'sin id' }, candidates: [] },
        ],
        nextCursor: 'c2',
      },
    })

    const page = await productLinksApi.suggestions({ includePossible: true, includeDismissed: false, q: ' croq ', tenantIds: ['norte', 'sur'], cursor: 'c1' })

    expect(http.get).toHaveBeenCalledWith('/product-links/suggestions', {
      params: { includePossible: true, includeDismissed: false, limit: 50, q: 'croq', tenantIds: 'norte,sur', cursor: 'c1' },
    })
    expect(page.nextCursor).toBe('c2')
    expect(page.items).toHaveLength(1)
    const [row] = page.items
    expect(row!.product).toEqual({ productId: 'p1', productName: 'Croquetas 2kg', sku: 'CR-2', barcode: '7501234567890', groupId: null, linkedBranchCount: 0 })
    expect(row!.ambiguousBranches).toEqual(['norte'])
    expect(row!.candidates).toEqual([
      {
        tenantId: 'norte', branchName: 'Norte', productId: 'n1', productName: 'Croquetas 2 kg', sku: 'cr-2', barcode: '7501234567890',
        groupId: null, reasons: ['BARCODE', 'SKU'], confidence: 'EXACT', dismissed: null,
      },
      {
        tenantId: 'sur', branchName: 'Sur', productId: 's1', productName: 'Croquetas 2kg', sku: null, barcode: null,
        groupId: 'g9', reasons: ['NAME'], confidence: 'POSSIBLE',
        dismissed: { id: 'd1', byName: 'Laura', at: '2026-12-12T10:00:00.000Z' },
      },
    ])
  })

  it('never reads a name-only match as EXACT', async () => {
    vi.mocked(http.get).mockResolvedValue({
      data: {
        items: [
          {
            product: { productId: 'p1', productName: 'A' },
            candidates: [{ tenantId: 'norte', name: 'Norte', productId: 'n1', reasons: ['NAME'], confidence: 'EXACT' }],
          },
        ],
        nextCursor: null,
      },
    })
    const page = await productLinksApi.suggestions({})
    expect(http.get).toHaveBeenCalledWith('/product-links/suggestions', { params: { includePossible: false, includeDismissed: false, limit: 50 } })
    expect(page.items[0]!.candidates[0]!.confidence).toBe('POSSIBLE')
    expect(page.nextCursor).toBeNull()
  })
})

describe('POST /product-links (§6.2)', () => {
  const groups = [{ members: [{ tenantId: 'centro', productId: 'p1' }, { tenantId: 'norte', productId: 'n1' }] }]

  it('sends dryRun and the groups, and parses each status in order', async () => {
    vi.mocked(http.post).mockResolvedValue({
      data: {
        results: [
          {
            status: 'WOULD_LINK', groupId: null, merged: false,
            variantMatches: {
              matched: [
                {
                  variantLinkKey: 'k1', matchedBy: 'BARCODE',
                  variants: [{ tenantId: 'centro', variantId: 'v1', name: 'Rojo / M' }, { tenantId: 'norte', variantId: 'w1', name: 'Rojo / M' }],
                },
              ],
              unmatched: [{ tenantId: 'norte', variantId: 'w2', name: 'Azul / L' }, { name: 'sin id' }],
            },
          },
          { status: 'SKIPPED', reason: 'GROUP_CONFLICT' },
          { status: 'SKIPPED', reason: 'ALREADY_LINKED', groupId: 'g1' },
          { status: 'SKIPPED', reason: 'WHO_KNOWS' },
          { status: 'FAILED', reason: 'UNEXPECTED' },
          { status: 'LINKED', groupId: 'g2', merged: true },
        ],
      },
    })
    const results = await productLinksApi.link(groups, { dryRun: true })
    expect(http.post).toHaveBeenCalledWith('/product-links', { dryRun: true, groups })
    expect(results).toEqual([
      {
        status: 'WOULD_LINK', groupId: null, merged: false,
        variantMatches: {
          matched: [
            {
              variantLinkKey: 'k1', matchedBy: 'BARCODE',
              variants: [{ tenantId: 'centro', variantId: 'v1', name: 'Rojo / M' }, { tenantId: 'norte', variantId: 'w1', name: 'Rojo / M' }],
            },
          ],
          unmatched: [{ tenantId: 'norte', variantId: 'w2', name: 'Azul / L' }],
        },
      },
      { status: 'SKIPPED', reason: 'GROUP_CONFLICT', groupId: null },
      { status: 'SKIPPED', reason: 'ALREADY_LINKED', groupId: 'g1' },
      // An unknown reason still reports the group as not linked, never silently linked.
      { status: 'SKIPPED', reason: 'NO_PERMISSION', groupId: null },
      { status: 'FAILED' },
      { status: 'LINKED', groupId: 'g2', merged: true, variantMatches: { matched: [], unmatched: [] } },
    ])
  })

  it('refuses more than 200 groups in one call (the caller chunks)', async () => {
    const many = Array.from({ length: 201 }, () => groups[0]!)
    await expect(productLinksApi.link(many, { dryRun: false })).rejects.toThrow(/200/)
    expect(http.post).not.toHaveBeenCalled()
  })
})

describe('PUT /products/:id/linked/variants (§6.3)', () => {
  it('sends the links (null unpairs) and parses the updated map', async () => {
    vi.mocked(http.put).mockResolvedValue({
      data: {
        variants: [
          { variantId: 'v1', name: 'Rojo / M', variantLinkKey: 'k1', linkedIn: [{ tenantId: 'norte', variantId: 'w1' }, { tenantId: 'x' }] },
          { variantId: 'v2', name: 'Azul / L', variantLinkKey: null, linkedIn: [] },
        ],
      },
    })
    const links = [
      { variantId: 'v2', tenantId: 'norte', targetVariantId: null },
      { variantId: 'v1', tenantId: 'norte', targetVariantId: 'w1' },
    ]
    const map = await productLinksApi.pairVariants('p1', links)
    expect(http.put).toHaveBeenCalledWith('/products/p1/linked/variants', { links })
    expect(map).toEqual({
      variants: [
        { variantId: 'v1', name: 'Rojo / M', variantLinkKey: 'k1', linkedIn: [{ tenantId: 'norte', variantId: 'w1' }] },
        { variantId: 'v2', name: 'Azul / L', variantLinkKey: null, linkedIn: [] },
      ],
    })
  })
})

describe('DELETE /products/:id/link (§6.4)', () => {
  it('unlinks this product only', async () => {
    vi.mocked(http.delete).mockResolvedValue({ status: 204, data: '' })
    await productLinksApi.unlink('p1')
    expect(http.delete).toHaveBeenCalledWith('/products/p1/link')
  })
})

describe('dismissals «No son el mismo» (§6.5)', () => {
  it('POST parses each pair result in order', async () => {
    vi.mocked(http.post).mockResolvedValue({
      data: {
        results: [
          { status: 'DISMISSED', id: 'd1' },
          { status: 'ALREADY_DISMISSED', id: 'd2' },
          { status: 'SKIPPED', reason: 'NOT_SESSION_BRANCH' },
          { status: 'SKIPPED', reason: 'NEW_THING' },
          { status: 'DISMISSED' },
        ],
      },
    })
    const pairs = [{ a: { tenantId: 'centro', productId: 'p1' }, b: { tenantId: 'norte', productId: 'n1' } }]
    const results = await productLinksApi.dismiss(pairs)
    expect(http.post).toHaveBeenCalledWith('/product-links/dismissals', { pairs })
    expect(results).toEqual([
      { status: 'DISMISSED', id: 'd1' },
      { status: 'ALREADY_DISMISSED', id: 'd2' },
      { status: 'SKIPPED', reason: 'NOT_SESSION_BRANCH' },
      { status: 'SKIPPED', reason: 'NO_PERMISSION' },
      // Without an id it cannot be undone: reported as not saved.
      { status: 'SKIPPED', reason: 'NOT_FOUND' },
    ])
  })

  it('GET lists the dismissals of one product, with only the branch name when the other is hidden', async () => {
    vi.mocked(http.get).mockResolvedValue({
      data: {
        items: [
          {
            id: 'd1', other: { tenantId: 'norte', name: 'Norte', productId: 'n1', productName: 'Arena 9kg' },
            by: { userId: 'u1', name: 'Laura' }, at: '2026-12-12T10:00:00.000Z',
          },
          { id: 'd2', other: { tenantId: 'sur', name: 'Sur' }, by: null, at: '2026-12-11T10:00:00.000Z' },
          { other: { tenantId: 'x' } },
        ],
      },
    })
    const items = await productLinksApi.listDismissals('p1')
    expect(http.get).toHaveBeenCalledWith('/product-links/dismissals', { params: { productId: 'p1' } })
    expect(items).toEqual([
      { id: 'd1', other: { tenantId: 'norte', branchName: 'Norte', productId: 'n1', productName: 'Arena 9kg' }, byName: 'Laura', at: '2026-12-12T10:00:00.000Z' },
      { id: 'd2', other: { tenantId: 'sur', branchName: 'Sur', productId: null, productName: null }, byName: null, at: '2026-12-11T10:00:00.000Z' },
    ])
  })

  it('DELETE undoes one dismissal', async () => {
    vi.mocked(http.delete).mockResolvedValue({ status: 204, data: '' })
    await productLinksApi.undoDismissal('d1')
    expect(http.delete).toHaveBeenCalledWith('/product-links/dismissals/d1')
  })
})

describe('GET /products/:id/linked variant names (optional, §3.3 follow-up)', () => {
  it('reads name, sku and barcode of the other branch variants when present', async () => {
    vi.mocked(http.get).mockResolvedValue({
      data: {
        groupId: 'g1',
        branches: [
          {
            tenantId: 'norte', name: 'Norte', access: 'EDIT', productId: 'n1', productName: 'Arnés', archived: false,
            stock: {
              stockOnHand: 3, availableToSell: 3,
              variants: [
                { variantLinkKey: 'k1', variantId: 'w1', stockOnHand: 1, availableToSell: 1, name: 'Chico / Azul', sku: 'AR-S', barcode: null },
                { variantLinkKey: null, variantId: 'w2', stockOnHand: 2, availableToSell: 2 },
              ],
            },
          },
        ],
      },
    })
    const linked = await productLinksApi.getLinked('p1')
    const variants = linked.branches[0]!.stock!.variants
    expect(variants[0]).toMatchObject({ variantId: 'w1', name: 'Chico / Azul', sku: 'AR-S', barcode: null })
    expect(variants[1]).toMatchObject({ variantId: 'w2', name: null, sku: null, barcode: null })
  })
})
