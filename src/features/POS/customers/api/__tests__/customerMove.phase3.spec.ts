// ODD move-user-customer T4 — backend phase 3 live (98cff68d, doc 80 §4 «Fase 3»): the shapes that
// differ from the first contract, one rule per test.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { http } from '@/core/shared/api/http'
import { customerMoveApi } from '../customer-move.api'

vi.mock('@/core/shared/api/http', () => ({
  http: { post: vi.fn(), get: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}))
const get = vi.mocked(http.get)
const post = vi.mocked(http.post)
beforeEach(() => {
  get.mockReset()
  post.mockReset()
})

describe('phase 3 eligibility', () => {
  it('reads `cents` and `movedTo` from `ref`', async () => {
    get.mockResolvedValue({
      data: {
        mode: 'COPY_AND_LINK', canMove: false, money: { openDebtCents: 45000, storeCreditCents: 0 },
        blockers: [
          { code: 'CUSTOMER_HAS_OPEN_DEBT', message: 'Debe dinero.', ref: { cents: 45000 } },
          { code: 'ALREADY_MOVED', message: 'Ya se movió.', ref: { movedTo: { tenantId: 'n', name: 'Sucursal Norte', customerId: 'c-n' } } },
        ],
        targets: [],
      },
    })
    const result = await customerMoveApi.eligibility('c-1')
    expect(result.blockers[0]!.cents).toBe(45000)
    expect(result.blockers[1]!.movedTo).toEqual({ tenantId: 'n', name: 'Sucursal Norte' })
  })

  it('keeps the new destination blocker LINKED_CUSTOMER_ARCHIVED (not movable)', async () => {
    get.mockResolvedValue({
      data: {
        mode: 'USE_LINKED', canMove: false, money: { openDebtCents: 0, storeCreditCents: 0 }, blockers: [],
        targets: [{ tenantId: 'n', name: 'Sucursal Norte', canMoveHere: false, mode: 'USE_LINKED', linkedCustomerId: 'c-n', blockers: [{ code: 'LINKED_CUSTOMER_ARCHIVED', message: 'x', ref: { customerId: 'c-n' } }] }],
      },
    })
    const result = await customerMoveApi.eligibility('c-1', 'n')
    expect(result.targets[0]).toMatchObject({ canMoveHere: false, blockers: [{ code: 'LINKED_CUSTOMER_ARCHIVED' }] })
  })
})

describe('phase 3 preview', () => {
  it('matchedBy comes as "PHONE"/"EMAIL"; a match you cannot read keeps its name with customerId null', async () => {
    post.mockResolvedValue({
      data: {
        token: 't', expiresAt: null, mode: 'MOVE', linkedCustomerId: null,
        copies: { data: true, fiscal: true, commercial: true, notes: true, addresses: 1, pets: 0 },
        targetMatches: [
          { customerId: 'n-1', name: 'Prueba Uno', matchedBy: ['PHONE', 'EMAIL'] },
          { customerId: null, name: 'Prueba Oculta', matchedBy: ['EMAIL'] },
        ],
        quotations: [], staysInOrigin: {}, warnings: [],
      },
    })
    const result = await customerMoveApi.preview('c-1', 'n')
    expect(result.targetMatches).toEqual([
      { customerId: 'n-1', name: 'Prueba Uno', matchedBy: ['phone', 'email'] },
      { customerId: null, name: 'Prueba Oculta', matchedBy: ['email'] },
    ])
  })

  it('reads the preview mode and linkedCustomerId', async () => {
    post.mockResolvedValue({ data: { token: 't', mode: 'USE_LINKED', linkedCustomerId: 'c-n', copies: {}, targetMatches: [], quotations: [], staysInOrigin: {}, warnings: [] } })
    const result = await customerMoveApi.preview('c-1', 'n')
    expect(result.mode).toBe('USE_LINKED')
    expect(result.linkedCustomerId).toBe('c-n')
  })
})
