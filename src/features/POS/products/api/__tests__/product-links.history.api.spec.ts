/** linked-products T7 (handoff 75 §8.1): GET /products/:id/link-history, read defensively. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { http } from '@/core/shared/api/http'
import { LINK_HISTORY_PAGE_SIZE, parseLinkHistoryPage, productLinksApi } from '../product-links.api'

vi.mock('@/core/shared/api/http', () => ({
  http: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}))

beforeEach(() => vi.clearAllMocks())

const centro = { tenantId: 'centro', name: 'Centro', productId: 'p1', productName: 'Croquetas 2kg' }
const norte = { tenantId: 'norte', name: 'Norte', productId: 'n1', productName: 'Croquetas 2 kg' }

function raw(overrides: Record<string, unknown> = {}) {
  return {
    id: 'e1',
    at: '2026-12-12T14:20:22.000Z',
    op: 'APPLY',
    status: 'APPLIED',
    reason: null,
    code: null,
    by: { userId: 'u1', name: 'Ana' },
    source: centro,
    target: norte,
    keys: { applied: ['name', 'priceList:l1'], excluded: ['location'] },
    warnings: [],
    ...overrides,
  }
}

describe('GET /products/:id/link-history (§8.1)', () => {
  it('asks the first page with limit 50 and no cursor, then the next one with the cursor', async () => {
    vi.mocked(http.get).mockResolvedValue({ data: { items: [raw()], nextCursor: 'c2' } })
    const first = await productLinksApi.linkHistory('p1')
    expect(http.get).toHaveBeenCalledWith('/products/p1/link-history', { params: { limit: 50 } })
    expect(first.nextCursor).toBe('c2')
    expect(first.items).toHaveLength(1)

    vi.mocked(http.get).mockResolvedValue({ data: { items: [], nextCursor: null } })
    const second = await productLinksApi.linkHistory('p1', 'c2')
    expect(http.get).toHaveBeenLastCalledWith('/products/p1/link-history', { params: { limit: 50, cursor: 'c2' } })
    expect(second).toEqual({ items: [], nextCursor: null })
    expect(LINK_HISTORY_PAGE_SIZE).toBe(50)
  })

  it('parses a full APPLY event as is', () => {
    const page = parseLinkHistoryPage({ items: [raw()], nextCursor: null })
    expect(page.items[0]).toEqual({
      id: 'e1',
      at: '2026-12-12T14:20:22.000Z',
      op: 'APPLY',
      status: 'APPLIED',
      reason: null,
      code: null,
      by: { userId: 'u1', name: 'Ana' },
      source: centro,
      target: norte,
      keys: { applied: ['name', 'priceList:l1'], excluded: ['location'] },
      warnings: [],
    })
  })

  it.each([
    ['COPY', 'CREATED'],
    ['COPY', 'SKIPPED'],
    ['COPY', 'FAILED'],
    ['APPLY', 'APPLIED'],
    ['APPLY', 'UNCHANGED'],
    ['APPLY', 'SKIPPED'],
    ['APPLY', 'FAILED'],
    ['LINK', 'LINKED'],
    ['LINK', 'SKIPPED'],
    ['LINK', 'FAILED'],
    ['UNLINK', 'UNLINKED'],
    ['PAIR_VARIANTS', 'PAIRED'],
    ['DISMISS', 'DISMISSED'],
    ['UNDISMISS', 'UNDISMISSED'],
  ])('keeps op %s with status %s', (op, status) => {
    const [event] = parseLinkHistoryPage({ items: [raw({ op, status })] }).items
    expect(event).toMatchObject({ op, status })
  })

  it('reads unknown op and status as UNKNOWN instead of dropping the event', () => {
    const [event] = parseLinkHistoryPage({ items: [raw({ op: 'MERGE_GROUPS', status: 'MERGED' })] }).items
    expect(event).toMatchObject({ op: 'UNKNOWN', status: 'UNKNOWN' })
  })

  it('tolerates nullable fields: by, target, product ids and names, reason and code', () => {
    const [event] = parseLinkHistoryPage({
      items: [
        raw({
          op: 'COPY',
          status: 'SKIPPED',
          reason: 'SKU_TAKEN',
          code: null,
          by: null,
          source: { tenantId: 'centro', name: 'Centro', productId: null, productName: null },
          target: null,
          keys: null,
          warnings: ['IMAGES_NOT_COPIED', 'COST_NOT_COPIED', 'SOMETHING_NEW', 7],
        }),
      ],
    }).items
    expect(event).toMatchObject({
      reason: 'SKU_TAKEN',
      code: null,
      by: null,
      source: { tenantId: 'centro', name: 'Centro', productId: null, productName: null },
      target: null,
      keys: { applied: [], excluded: [] },
      warnings: ['IMAGES_NOT_COPIED', 'COST_NOT_COPIED'],
    })
  })

  it('keeps a by without a name, a deleted other product (id, no name) and an unknown reason as text', () => {
    const [event] = parseLinkHistoryPage({
      items: [
        raw({
          status: 'SKIPPED',
          reason: 'NEW_REASON',
          code: 'LINKED_VARIANT_HAS_STOCK',
          by: { userId: 'u9' },
          target: { tenantId: 'norte', name: 'Norte', productId: 'n1', productName: null },
        }),
      ],
    }).items
    expect(event!.by).toEqual({ userId: 'u9', name: null })
    expect(event!.target).toEqual({ tenantId: 'norte', name: 'Norte', productId: 'n1', productName: null })
    expect(event!.reason).toBe('NEW_REASON')
    expect(event!.code).toBe('LINKED_VARIANT_HAS_STOCK')
  })

  it('drops malformed items (no id, no date, no source branch) and keeps the rest', () => {
    const page = parseLinkHistoryPage({
      items: [
        raw({ id: undefined }),
        raw({ id: 'e2', at: null }),
        raw({ id: 'e3', source: null }),
        raw({ id: 'e4', source: { name: 'Sin id' } }),
        'nope',
        raw({ id: 'e5', target: { name: 'sin sucursal' }, keys: { applied: ['name', 3], excluded: 'x' } }),
      ],
      nextCursor: '',
    })
    expect(page.items.map((item) => item.id)).toEqual(['e5'])
    expect(page.items[0]!.target).toBeNull()
    expect(page.items[0]!.keys).toEqual({ applied: ['name'], excluded: [] })
    expect(page.nextCursor).toBeNull()
  })

  it('a body that is not an object is an empty last page', () => {
    expect(parseLinkHistoryPage(null)).toEqual({ items: [], nextCursor: null })
    expect(parseLinkHistoryPage([1, 2])).toEqual({ items: [], nextCursor: null })
  })

  it('a branch without a name reads «Sucursal»', () => {
    const [event] = parseLinkHistoryPage({ items: [raw({ source: { tenantId: 'centro' } })] }).items
    expect(event!.source).toEqual({ tenantId: 'centro', name: 'Sucursal', productId: null, productName: null })
  })
})
