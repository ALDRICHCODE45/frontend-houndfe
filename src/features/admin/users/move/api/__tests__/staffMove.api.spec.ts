/** ODD move-user-customer T3 (doc 80 §3): defensive readers and the four calls of «Mover empleado». */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { http } from '@/core/shared/api/http'
import { StaffMoveBlockedError, StaffMoveRequestError, staffMoveApi, staffMoveErrorOf } from '../staffMove.api'

vi.mock('@/core/shared/api/http', () => ({ http: { get: vi.fn(), post: vi.fn() } }))

const get = vi.mocked(http.get)
const post = vi.mocked(http.post)

describe('staffMoveApi.eligibility (§3.1)', () => {
  beforeEach(() => vi.clearAllMocks())

  it('reads the person, their blockers and every destination; a target with blockers never reads as movable', async () => {
    get.mockResolvedValueOnce({
      data: {
        canMove: true,
        user: { id: 'u1', name: 'Diego Ramírez', email: 'diego@x.mx' },
        originRoles: [{ id: 'r1', name: 'Cajero' }],
        otherBranches: [{ tenantId: 'sur', name: 'Sur' }],
        blockers: [{ code: 'OPEN_TILL', message: 'Caja abierta', ref: { cashSessionId: 'cs1' } }, { nope: true }],
        targets: [
          { tenantId: 'norte', name: 'Sucursal Norte', canMoveHere: true, isMemberAlready: false, blockers: [] },
          { tenantId: 'sur', name: 'Sucursal Sur', canMoveHere: true, blockers: [{ code: 'NO_PERMISSION' }] },
          { name: 'sin id' },
        ],
      },
    })

    const result = await staffMoveApi.eligibility('u1')

    expect(get).toHaveBeenCalledWith('/users/u1/move/eligibility', { params: {} })
    expect(result.blockers).toEqual([{ code: 'OPEN_TILL', message: 'Caja abierta', cashSessionId: 'cs1', branchNames: [] }])
    expect(result.canMove).toBe(false)
    expect(result.targets.map((target) => [target.tenantId, target.canMoveHere])).toEqual([
      ['norte', true],
      ['sur', false],
    ])
    expect(result.originRoles).toEqual([{ id: 'r1', name: 'Cajero' }])
    expect(result.otherBranches).toEqual([{ tenantId: 'sur', name: 'Sur' }])
  })

  it('ACCOUNT_MANAGED_ELSEWHERE names the branches from otherBranches', async () => {
    get.mockResolvedValueOnce({
      data: { canMove: false, blockers: [{ code: 'ACCOUNT_MANAGED_ELSEWHERE' }], otherBranches: [{ tenantId: 'sur', name: 'Sucursal Sur' }], targets: [] },
    })
    const result = await staffMoveApi.eligibility('u1')
    expect(result.blockers[0]!.branchNames).toEqual(['Sucursal Sur'])
  })
})

describe('staffMoveApi.preview (§3.2)', () => {
  beforeEach(() => vi.clearAllMocks())

  it('always returns the four work groups in contract order, with required only on items that say so', async () => {
    post.mockResolvedValueOnce({
      data: {
        token: 'tok',
        expiresAt: '2026-12-15T20:10:00.000Z',
        keepOrigin: false,
        targetRoles: [
          { id: 'r1', name: 'Cajero', grantable: true },
          { id: 'r2', name: 'Manager', grantable: false, reason: 'INSUFFICIENT_RANK' },
          { id: 'r3', name: 'Sin bandera' },
        ],
        currentTargetRoleIds: ['r1', 7],
        openWork: [
          { kind: 'DELIVERY_ROUTE', label: 'Rutas', items: [{ id: 'dr1', title: 'Ruta del martes', required: true }], candidates: [{ userId: 'c1', name: 'Jorge' }] },
          { kind: 'DRAFT_SALE', label: 'Borradores', items: [{ id: 's1', title: 'Borrador', subtitle: '3 productos' }], candidates: [] },
          { kind: 'UNKNOWN', items: [{ id: 'x' }] },
        ],
        warnings: [{ code: 'LIVE_CHAT_WILL_END', message: 'Se cerrará' }, 'basura'],
      },
    })

    const preview = await staffMoveApi.preview('u1', { targetTenantId: 'norte', keepOrigin: false })

    expect(post).toHaveBeenCalledWith('/users/u1/move/preview', { targetTenantId: 'norte', keepOrigin: false })
    expect(preview.openWork.map((group) => group.kind)).toEqual(['DRAFT_SALE', 'QUOTATION', 'DELIVERY_ROUTE', 'CHATBOT_REQUEST'])
    expect(preview.openWork[2]!.items[0]).toEqual({ id: 'dr1', title: 'Ruta del martes', subtitle: null, updatedAt: null, required: true })
    expect(preview.openWork[0]!.items[0]!.required).toBe(false)
    expect(preview.targetRoles.map((role) => role.grantable)).toEqual([true, false, false])
    expect(preview.targetRoles[1]!.reason).toBe('INSUFFICIENT_RANK')
    expect(preview.currentTargetRoleIds).toEqual(['r1'])
    expect(preview.warnings).toEqual([{ code: 'LIVE_CHAT_WILL_END', message: 'Se cerrará' }])
  })

  it('a preview without a token is a failed read', async () => {
    post.mockResolvedValueOnce({ data: { openWork: [] } })
    await expect(staffMoveApi.preview('u1', { targetTenantId: 'norte', keepOrigin: false })).rejects.toBeInstanceOf(StaffMoveRequestError)
  })

  it('422 MOVE_BLOCKED becomes a blocked error with every blocker', async () => {
    post.mockRejectedValueOnce({ response: { status: 422, data: { code: 'MOVE_BLOCKED', blockers: [{ code: 'OPEN_TILL', ref: { cashSessionId: 'c' } }] } } })
    const error = await staffMoveApi.preview('u1', { targetTenantId: 'norte', keepOrigin: true }).catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(StaffMoveBlockedError)
    expect((error as StaffMoveBlockedError).blockers[0]!.cashSessionId).toBe('c')
  })
})

describe('staffMoveApi.move (§3.3)', () => {
  beforeEach(() => vi.clearAllMocks())

  const body = {
    token: 'tok',
    targetTenantId: 'norte',
    keepOrigin: false,
    targetRoleIds: ['r1'],
    reason: 'Alta en Centro por error',
    resolutions: [{ kind: 'DRAFT_SALE' as const, id: 's1', action: 'KEEP' as const }],
  }

  it('sends one POST with the Idempotency-Key and reads the 201', async () => {
    post.mockResolvedValueOnce({ data: { moveId: 'm1', userId: 'u1', fromTenantId: 'centro', toTenantId: 'norte', keepOrigin: false, reassigned: 3, kept: 1, movedAt: 'x' } })

    const result = await staffMoveApi.move('u1', body, 'key-1')

    expect(post).toHaveBeenCalledOnce()
    expect(post).toHaveBeenCalledWith('/users/u1/move', body, { headers: { 'Idempotency-Key': 'key-1' } })
    expect(result).toEqual({ moveId: 'm1', fromTenantId: 'centro', toTenantId: 'norte', keepOrigin: false, reassigned: 3, kept: 1, movedAt: 'x' })
  })

  it('a 201 without its destination is not a usable success', async () => {
    post.mockResolvedValueOnce({ data: {} })
    await expect(staffMoveApi.move('u1', body, 'k')).rejects.toMatchObject({ code: 'MOVE_RESULT_MALFORMED' })
  })
})

describe('staffMoveErrorOf', () => {
  it('keeps changed[], the {kind, id} of a refused item, and a null status for no answer', () => {
    const conflict = staffMoveErrorOf({ response: { status: 409, data: { code: 'CONFLICT', changed: ['openWork', 'nope', 'targetRoles'] } } })
    expect(conflict).toMatchObject({ status: 409, code: 'CONFLICT', changed: ['openWork', 'targetRoles'] })
    const item = staffMoveErrorOf({ response: { status: 400, data: { error: 'INVALID_REASSIGNEE', kind: 'DELIVERY_ROUTE', id: 'dr1' } } })
    expect(item).toMatchObject({ code: 'INVALID_REASSIGNEE', item: { kind: 'DELIVERY_ROUTE', id: 'dr1' } })
    expect(staffMoveErrorOf(new Error('Network Error'))).toMatchObject({ status: null, code: null })
  })
})

describe('staffMoveApi.moves (§3.5, backend shape 2026-12-15)', () => {
  it('reads {items:[…]} with from/to, the reassigned and kept counts and who moved', async () => {
    get.mockResolvedValueOnce({
      data: {
        items: [
          {
            id: 'm1', from: { tenantId: 'centro', name: 'Sucursal Centro' }, to: { tenantId: 'norte', name: 'Sucursal Norte' },
            keepOrigin: false, fromRoleNames: ['Cajero'], toRoleNames: ['Vendedor'], reason: 'Error', reassigned: 2, kept: 1,
            movedAt: 't', movedBy: { id: 'laura', name: 'Laura' },
          },
          { nope: 1 },
        ],
      },
    })
    const moves = await staffMoveApi.moves('u1')
    expect(get).toHaveBeenCalledWith('/users/u1/moves')
    expect(moves).toEqual([
      {
        id: 'm1', fromTenantId: 'centro', fromName: 'Sucursal Centro', toTenantId: 'norte', toName: 'Sucursal Norte', keepOrigin: false,
        fromRoleNames: ['Cajero'], toRoleNames: ['Vendedor'], reason: 'Error', reassigned: 2, kept: 1, movedAt: 't', movedByName: 'Laura',
      },
    ])
  })

  it('a bare array is not the contract: nothing is read from it', async () => {
    get.mockResolvedValueOnce({ data: [{ id: 'm1', from: { tenantId: 'c' }, to: { tenantId: 'n' } }] })
    expect(await staffMoveApi.moves('u1')).toEqual([])
  })
})

// S11 (doc 80 §3.5): «Movidos a otra sucursal» and the read-only detail.
describe('staffMoveApi.movedOut', () => {
  beforeEach(() => vi.clearAllMocks())

  it('asks GET /admin/users?moved=out and reads where each one went', async () => {
    get.mockResolvedValueOnce({
      data: {
        data: [
          {
            id: 'u1', name: 'Diego Ramírez', email: 'd@x.mx', isActive: true, createdAt: 'c', roles: [],
            moveId: 'mv1', movedTo: { tenantId: 'norte', name: 'Sucursal Norte' }, movedAt: 't', movedBy: { id: 'm', name: 'Laura' }, readOnly: true,
          },
        ],
        meta: { total: 1, page: 1, limit: 50, totalPages: 1 },
      },
    })

    const result = await staffMoveApi.movedOut()

    expect(get).toHaveBeenCalledWith('/admin/users', { params: { moved: 'out', page: 1, limit: 50 } })
    expect(result).toEqual({
      supported: true,
      rows: [
        { id: 'u1', moveId: 'mv1', name: 'Diego Ramírez', email: 'd@x.mx', movedToName: 'Sucursal Norte', movedToTenantId: 'norte', movedAt: 't', movedByName: 'Laura', readOnly: true },
      ],
    })
  })

  // Phase 4: the moved list searches only by name and email (`search`, at least 2 characters).
  it('sends the search text by name or email, from 2 characters', async () => {
    get.mockResolvedValue({ data: { data: [], meta: {} } })
    await staffMoveApi.movedOut('  ana ')
    expect(get).toHaveBeenLastCalledWith('/admin/users', { params: { moved: 'out', page: 1, limit: 50, search: 'ana' } })
    await staffMoveApi.movedOut('a')
    expect(get).toHaveBeenLastCalledWith('/admin/users', { params: { moved: 'out', page: 1, limit: 50 } })
    get.mockReset()
  })

  it('a backend that ignores the filter (rows without movedTo) reads as not supported yet', async () => {
    get.mockResolvedValueOnce({ data: { data: [{ id: 'u2', name: 'Activo', email: 'a@x.mx' }], meta: {} } })
    expect(await staffMoveApi.movedOut()).toEqual({ supported: false, rows: [] })
  })

  it('a backend that rejects the parameter (400) reads as not supported yet', async () => {
    get.mockRejectedValueOnce({ response: { status: 400, data: { message: [{ property: 'moved' }] } } })
    expect(await staffMoveApi.movedOut()).toEqual({ supported: false, rows: [] })
  })

  it('any other failure is a failure', async () => {
    get.mockRejectedValueOnce({ response: { status: 500, data: {} } })
    await expect(staffMoveApi.movedOut()).rejects.toBeInstanceOf(StaffMoveRequestError)
  })
})

describe('staffMoveApi.movedDetail', () => {
  it('reads readOnly and where the person went', async () => {
    get.mockResolvedValueOnce({
      data: { user: { id: 'u1', name: 'Diego' }, roles: [], readOnly: true, movedTo: { tenantId: 'norte', name: 'Sucursal Norte' }, movedAt: 't', movedBy: { name: 'Laura' } },
    })
    expect(await staffMoveApi.movedDetail('u1')).toEqual({ readOnly: true, movedToName: 'Sucursal Norte', movedAt: 't', movedByName: 'Laura' })
    expect(get).toHaveBeenLastCalledWith('/admin/users/u1')
  })
})
