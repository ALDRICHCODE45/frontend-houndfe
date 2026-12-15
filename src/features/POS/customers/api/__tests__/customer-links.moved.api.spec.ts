// ODD move-user-customer T4 (backend 2cd79164..d3087167, doc 76): a linked branch whose customer was
// moved reads `skipReason: CUSTOMER_MOVED` (preview) / `reason: CUSTOMER_MOVED` (apply). Every other
// reason keeps its mapping (pinned), unknown ones included.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { http } from '@/core/shared/api/http'
import { customerLinksApi } from '../customer-links.api'

vi.mock('@/core/shared/api/http', () => ({ http: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() } }))
const post = vi.mocked(http.post)
beforeEach(() => post.mockReset())

const branch = (tenantId: string, skipReason: unknown) => ({ tenantId, name: tenantId, access: 'EDIT', customerId: `c-${tenantId}`, customerName: 'Prueba', token: 't', skipReason, fields: {} })

describe('preview skipReason', () => {
  it('keeps CUSTOMER_MOVED and pins the rest', async () => {
    post.mockResolvedValue({
      data: {
        groupId: 'g', source: { values: {}, redacted: [] },
        branches: [branch('a', 'CUSTOMER_MOVED'), branch('b', 'NOT_A_MEMBER'), branch('c', 'TENANT_INACTIVE'), branch('d', 'NO_PERMISSION'), branch('e', 'SOMETHING_NEW'), branch('f', null)],
      },
    })
    const preview = await customerLinksApi.preview('c1', ['comments'])
    expect(preview.branches.map((row) => row.skipReason)).toEqual(['CUSTOMER_MOVED', 'NOT_A_MEMBER', 'TENANT_INACTIVE', 'NO_PERMISSION', 'NO_PERMISSION', null])
  })
})

describe('apply result reason', () => {
  it('keeps CUSTOMER_MOVED and pins the rest', async () => {
    const skipped = (tenantId: string, reason: unknown) => ({ tenantId, status: 'SKIPPED', reason })
    post.mockResolvedValue({
      data: {
        results: [
          skipped('a', 'CUSTOMER_MOVED'), skipped('b', 'NOT_A_MEMBER'), skipped('c', 'TENANT_INACTIVE'), skipped('d', 'NOT_LINKED'),
          skipped('e', 'NO_PERMISSION'), skipped('f', 'CONFLICT'), skipped('g', 'VALIDATION'), skipped('h', 'SOMETHING_NEW'),
        ],
      },
    })
    const results = await customerLinksApi.apply('c1', { changes: ['comments'], targets: [] })
    expect(results.map((row) => (row.status === 'SKIPPED' ? row.reason : row.status))).toEqual([
      'CUSTOMER_MOVED', 'NOT_A_MEMBER', 'TENANT_INACTIVE', 'NOT_LINKED', 'NO_PERMISSION', 'CONFLICT', 'VALIDATION', 'VALIDATION',
    ])
  })
})
