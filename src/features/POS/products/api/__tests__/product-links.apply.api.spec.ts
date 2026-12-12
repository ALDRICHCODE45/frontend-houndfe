/** linked-products T4 (handoff 75 §5.2, §5.3, §3.3): preview, apply and the variant link keys. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { http } from '@/core/shared/api/http'
import { productLinksApi } from '../product-links.api'
import { productApi } from '../product.api'

vi.mock('@/core/shared/api/http', () => ({
  http: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}))

beforeEach(() => vi.clearAllMocks())

describe('POST /products/:id/linked/preview (§5.2)', () => {
  it('sends the keys and parses values, missing, redacted, tokens and skip reasons', async () => {
    vi.mocked(http.post).mockResolvedValue({
      data: {
        groupId: 'g1',
        source: { values: { priceCents: 68900, name: 'Croqueta' }, redacted: ['purchaseCost'] },
        branches: [
          {
            tenantId: 'n',
            name: 'Norte',
            productId: 'p-n',
            access: 'EDIT',
            token: 'v1.abc',
            fields: {
              priceCents: { value: 72000, sameAsSource: false },
              name: { value: 'Croqueta', sameAsSource: true },
              'variant:k1:priceCents': { missing: true },
              purchaseCost: { redacted: true },
              broken: 7,
            },
          },
          { tenantId: 's', name: 'Sur', productId: 'p-s', access: 'READ', skipReason: 'NO_PERMISSION', token: 'v1.x', fields: {} },
          { tenantId: 'o', name: 'Oeste', access: 'NONE', skipReason: 'NOT_A_MEMBER' },
          { tenantId: 'z', name: 'Rara', access: 'NONE', skipReason: 'WHATEVER' },
          { name: 'sin id' },
        ],
      },
    })
    const preview = await productLinksApi.preview('p1', ['priceCents', 'name'])
    expect(http.post).toHaveBeenCalledWith('/products/p1/linked/preview', { changes: ['priceCents', 'name'] })
    expect(preview.groupId).toBe('g1')
    expect(preview.source).toEqual({ values: { priceCents: 68900, name: 'Croqueta' }, redacted: ['purchaseCost'] })
    expect(preview.branches).toHaveLength(4)
    expect(preview.branches[0]).toEqual({
      tenantId: 'n',
      name: 'Norte',
      productId: 'p-n',
      access: 'EDIT',
      token: 'v1.abc',
      skipReason: null,
      fields: {
        priceCents: { kind: 'value', value: 72000, sameAsSource: false },
        name: { kind: 'value', value: 'Croqueta', sameAsSource: true },
        'variant:k1:priceCents': { kind: 'missing' },
        purchaseCost: { kind: 'redacted' },
      },
    })
    expect(preview.branches[1]).toMatchObject({ access: 'READ', skipReason: 'NO_PERMISSION' })
    expect(preview.branches[2]).toMatchObject({ access: 'NONE', skipReason: 'NOT_A_MEMBER', token: null, fields: {} })
    // An unknown skip reason still skips: read as no permission.
    expect(preview.branches[3]).toMatchObject({ skipReason: 'NO_PERMISSION' })
  })

  it('reads a product without a group as no branches', async () => {
    vi.mocked(http.post).mockResolvedValue({ data: { groupId: null, branches: [] } })
    expect(await productLinksApi.preview('p1', ['name'])).toEqual({
      groupId: null,
      source: { values: {}, redacted: [] },
      branches: [],
    })
  })
})

describe('POST /products/:id/linked/apply (§5.3)', () => {
  it('sends the targets and parses every status', async () => {
    vi.mocked(http.post).mockResolvedValue({
      data: {
        results: [
          { tenantId: 'n', status: 'APPLIED', applied: ['name'], excluded: ['priceCents'], warnings: ['COST_NOT_COPIED', 'NOPE'] },
          { tenantId: 'u', status: 'UNCHANGED' },
          { tenantId: 'c', status: 'SKIPPED', reason: 'CONFLICT', fields: { name: { value: 'Croqueta 2 kg' } } },
          { tenantId: 'v', status: 'SKIPPED', reason: 'VALIDATION', code: 'LINKED_VARIANT_HAS_STOCK', message: 'has stock' },
          { tenantId: 'f', status: 'FAILED', reason: 'UNEXPECTED' },
          { tenantId: 'x', status: 'SOMETHING' },
        ],
      },
    })
    const body = {
      changes: ['name', 'priceCents'],
      targets: [{ tenantId: 'n', token: 'v1.a', excludeChanges: ['priceCents'] }, { tenantId: 'c' }],
    }
    const results = await productLinksApi.apply('p1', body)
    expect(http.post).toHaveBeenCalledWith('/products/p1/linked/apply', body)
    expect(results).toEqual([
      { tenantId: 'n', status: 'APPLIED', applied: ['name'], excluded: ['priceCents'], warnings: ['COST_NOT_COPIED'] },
      { tenantId: 'u', status: 'UNCHANGED' },
      {
        tenantId: 'c',
        status: 'SKIPPED',
        reason: 'CONFLICT',
        code: null,
        message: null,
        fields: { name: { kind: 'value', value: 'Croqueta 2 kg', sameAsSource: null } },
      },
      { tenantId: 'v', status: 'SKIPPED', reason: 'VALIDATION', code: 'LINKED_VARIANT_HAS_STOCK', message: 'has stock', fields: null },
      { tenantId: 'f', status: 'FAILED' },
      { tenantId: 'x', status: 'FAILED' },
    ])
  })
})

describe('variantLinkKey on GET /products/:id (§3.3)', () => {
  it('maps variant id → link key for the linked variants only', async () => {
    vi.mocked(http.get).mockResolvedValue({
      data: {
        id: 'p1',
        name: 'Playera',
        priceCents: 0,
        hasVariants: true,
        variants: [
          { id: 'v1', name: 'Chica', variantLinkKey: 'k1' },
          { id: 'v2', name: 'Grande', variantLinkKey: null },
        ],
      },
    })
    const detail = await productApi.getById('p1')
    expect(detail.variantLinkKeys).toEqual({ v1: 'k1' })
  })
})
