/** ODD move-user-customer T3 (doc 80 §3.3, §3.5): one click = one POST, never resent by itself, a lost answer is read back. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { staffMoveApi, StaffMoveRequestError } from '../../api/staffMove.api'
import { useStaffMoveCommit } from '../useStaffMoveCommit'
import type { StaffMovePreview, StaffMoveRequest } from '../../interfaces/staff-move.types'

vi.mock('../../api/staffMove.api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/staffMove.api')>()
  return { ...actual, staffMoveApi: { move: vi.fn(), moves: vi.fn() } }
})

const api = vi.mocked(staffMoveApi)
const ctx = { personName: 'Diego Ramírez', originName: 'Sucursal Centro', targetName: 'Sucursal Norte' }
const preview = { token: 'tok', expiresAt: null, keepOrigin: false, targetRoles: [], currentTargetRoleIds: [], openWork: [], warnings: [] } as StaffMovePreview
const body: StaffMoveRequest = { token: 'tok', targetTenantId: 'norte', keepOrigin: false, targetRoleIds: ['r'], reason: 'Error de alta', resolutions: [] }
const result = { moveId: 'm1', fromTenantId: 'centro', toTenantId: 'norte', keepOrigin: false, reassigned: 2, kept: 1, movedAt: '2026-12-15T16:42:00.000Z' }

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((res) => (resolve = res))
  return { promise, resolve }
}

describe('useStaffMoveCommit', () => {
  beforeEach(() => vi.clearAllMocks())

  it('one click = one POST: a click while it runs sends nothing', async () => {
    const pending = deferred<typeof result>()
    api.move.mockReturnValueOnce(pending.promise)
    const commit = useStaffMoveCommit(ref('u1'))

    const first = commit.submit(body, ctx, preview)
    await commit.submit(body, ctx, preview)
    pending.resolve(result)
    await first

    expect(api.move).toHaveBeenCalledOnce()
    expect(commit.phase.value).toBe('done')
    expect(commit.outcome.value).toMatchObject({ reassigned: 2, kept: 1 })
  })

  it('a retry of the same decisions after CONCURRENT_UPDATE_CONFLICT keeps the key; a refusal gets a new one', async () => {
    api.move
      .mockRejectedValueOnce(new StaffMoveRequestError(409, 'CONCURRENT_UPDATE_CONFLICT'))
      .mockRejectedValueOnce(new StaffMoveRequestError(403, 'ROLE_NOT_GRANTABLE'))
      .mockResolvedValueOnce(result)
    const commit = useStaffMoveCommit(ref('u1'))

    await commit.submit(body, ctx, preview)
    expect(commit.failure.value?.action).toBe('retry')
    await commit.submit(body, ctx, preview)
    await commit.submit(body, ctx, preview)

    const keys = api.move.mock.calls.map((call) => call[2])
    expect(keys[0]).toBe(keys[1])
    expect(keys[2]).not.toBe(keys[1])
  })

  it('CONFLICT keeps the changed sections until the next attempt', async () => {
    api.move.mockRejectedValueOnce(new StaffMoveRequestError(409, 'CONFLICT', { changed: ['openWork'] }))
    const commit = useStaffMoveCommit(ref('u1'))

    await commit.submit(body, ctx, preview)

    expect(commit.changed.value).toEqual(['openWork'])
    expect(commit.failure.value?.action).toBe('recheck')
    expect(commit.phase.value).toBe('idle')
  })

  // Backend decision 2026-12-15: the same Idempotency-Key with the same body replays the same 201.
  it('a lost answer is replayed once, by itself, with the same key and the same body', async () => {
    api.move.mockRejectedValueOnce(new StaffMoveRequestError(null, null)).mockResolvedValueOnce(result)
    const commit = useStaffMoveCommit(ref('u1'))

    await commit.submit(body, ctx, preview)

    expect(api.move).toHaveBeenCalledTimes(2)
    expect(api.move.mock.calls[1]![1]).toEqual(api.move.mock.calls[0]![1])
    expect(api.move.mock.calls[1]![2]).toBe(api.move.mock.calls[0]![2])
    expect(api.moves).not.toHaveBeenCalled()
    expect(commit.phase.value).toBe('done')
    expect(commit.outcome.value).toMatchObject({ reassigned: 2, kept: 1 })
  })

  it('a 5xx is replayed once too; a refusal never is', async () => {
    api.move.mockRejectedValueOnce(new StaffMoveRequestError(503, null)).mockResolvedValueOnce(result)
    const commit = useStaffMoveCommit(ref('u1'))
    await commit.submit(body, ctx, preview)
    expect(api.move).toHaveBeenCalledTimes(2)

    api.move.mockClear()
    api.move.mockRejectedValueOnce(new StaffMoveRequestError(403, 'ROLE_NOT_GRANTABLE'))
    const refused = useStaffMoveCommit(ref('u1'))
    await refused.submit(body, ctx, preview)
    expect(api.move).toHaveBeenCalledOnce()
  })

  it('when the replay is lost too, it says so and «Reintentar» resends the same key and the same body', async () => {
    api.move
      .mockRejectedValueOnce(new StaffMoveRequestError(null, null))
      .mockRejectedValueOnce(new StaffMoveRequestError(504, null))
      .mockResolvedValueOnce(result)
    const commit = useStaffMoveCommit(ref('u1'))

    await commit.submit(body, ctx, preview)
    expect(api.move).toHaveBeenCalledTimes(2)
    expect(commit.phase.value).toBe('unknown')
    expect(commit.failure.value).toMatchObject({ action: 'confirm', title: 'No sabemos si se movió' })

    // A different body after the loss cannot slip in: the retry is the identical request.
    await commit.submit({ ...body, reason: 'otro motivo' }, ctx, preview)
    expect(api.move).toHaveBeenCalledTimes(2)

    await commit.confirm(ctx)
    expect(api.move).toHaveBeenCalledTimes(3)
    expect(api.move.mock.calls[2]![1]).toEqual(body)
    expect(api.move.mock.calls[2]![2]).toBe(api.move.mock.calls[0]![2])
    expect(commit.phase.value).toBe('done')
  })
})
