import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  movedNoticeText,
  readMovedArrival,
  useMembershipMovedSwitch,
  type MovedSwitchDeps,
} from '../useMembershipMovedSwitch'

const info = {
  tenantId: 'norte',
  tenantName: 'Sucursal Norte',
  roleNames: ['Cajero', 'Vendedor'],
  movedAt: '2026-12-15T16:42:00.000Z',
  movedByName: 'Laura Méndez',
}

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function makeDeps(overrides: Partial<MovedSwitchDeps> = {}): MovedSwitchDeps {
  return {
    switchTenant: vi.fn(async () => ({ accessToken: 'a-norte', refreshToken: 'r-norte' })),
    applyTokens: vi.fn(),
    refreshProfile: vi.fn(async () => undefined),
    originName: () => 'Sucursal Centro',
    reload: vi.fn(),
    storage: window.sessionStorage,
    ...overrides,
  }
}

describe('useMembershipMovedSwitch (S7)', () => {
  beforeEach(() => window.sessionStorage.clear())

  it('switches to the destination, keeps the new tokens and reloads', async () => {
    const deps = makeDeps()
    const flow = useMembershipMovedSwitch(info, deps)

    await flow.continueToDestination()

    expect(deps.switchTenant).toHaveBeenCalledWith('norte')
    expect(deps.applyTokens).toHaveBeenCalledWith('a-norte', 'r-norte')
    expect(deps.reload).toHaveBeenCalledOnce()
    expect(readMovedArrival(window.sessionStorage)).toEqual({ fromName: 'Sucursal Centro', toName: 'Sucursal Norte', roleNames: ['Cajero', 'Vendedor'] })
  })

  // Backend e358d02d: the refresh to the target returns only the tokens; /auth/me comes after them.
  it('reads /auth/me after keeping the new tokens, before reloading', async () => {
    const order: string[] = []
    const deps = makeDeps({
      applyTokens: vi.fn(() => void order.push('tokens')),
      refreshProfile: vi.fn(async () => void order.push('me')),
      reload: vi.fn(() => void order.push('reload')),
    })
    await useMembershipMovedSwitch(info, deps).continueToDestination()
    expect(order).toEqual(['tokens', 'me', 'reload'])
  })

  // Live: the origin was read after the new tokens, so the banner said «desde Sucursal Norte».
  it('remembers the branch they came from as it was before the switch', async () => {
    let switched = false
    const deps = makeDeps({
      applyTokens: vi.fn(() => void (switched = true)),
      originName: () => (switched ? 'Sucursal Norte' : 'Sucursal Centro'),
    })
    await useMembershipMovedSwitch(info, deps).continueToDestination()
    expect(readMovedArrival(window.sessionStorage)?.fromName).toBe('Sucursal Centro')
  })

  // Review R4-003: the destination can change while the notice is open (a chain of moves).
  it('switches to the destination of the moment it is clicked', async () => {
    let current = info
    const deps = makeDeps()
    const flow = useMembershipMovedSwitch(() => current, deps)
    current = { ...info, tenantId: 'sur', tenantName: 'Sucursal Sur', roleNames: ['Vendedor'] }

    await flow.continueToDestination()

    expect(deps.switchTenant).toHaveBeenCalledWith('sur')
    expect(readMovedArrival(window.sessionStorage)).toEqual({ fromName: 'Sucursal Centro', toName: 'Sucursal Sur', roleNames: ['Vendedor'] })
  })

  it('one click is one switch: a second click while switching sends nothing', async () => {
    const pending = deferred<{ accessToken: string; refreshToken: string }>()
    const deps = makeDeps({ switchTenant: vi.fn(() => pending.promise) })
    const flow = useMembershipMovedSwitch(info, deps)

    const first = flow.continueToDestination()
    expect(flow.phase.value).toBe('switching')
    await flow.continueToDestination()
    pending.resolve({ accessToken: 'a', refreshToken: 'r' })
    await first

    expect(deps.switchTenant).toHaveBeenCalledOnce()
  })

  it('a failed switch keeps the session, does not reload and offers a retry', async () => {
    const deps = makeDeps({
      switchTenant: vi
        .fn()
        .mockRejectedValueOnce(new Error('Network Error'))
        .mockResolvedValueOnce({ accessToken: 'a', refreshToken: 'r' }),
    })
    const flow = useMembershipMovedSwitch(info, deps)

    await flow.continueToDestination()

    expect(flow.phase.value).toBe('failed')
    expect(deps.applyTokens).not.toHaveBeenCalled()
    expect(deps.reload).not.toHaveBeenCalled()

    await flow.continueToDestination()
    expect(deps.switchTenant).toHaveBeenCalledTimes(2)
    expect(deps.reload).toHaveBeenCalledOnce()
  })

  it('a profile refresh that fails never blocks the arrival', async () => {
    const deps = makeDeps({ refreshProfile: vi.fn().mockRejectedValue(new Error('x')) })
    const flow = useMembershipMovedSwitch(info, deps)

    await flow.continueToDestination()

    expect(deps.reload).toHaveBeenCalledOnce()
  })
})

describe('useMembershipMovedSwitch — a move to nowhere', () => {
  it('never tries to switch when there is no destination', async () => {
    const deps = makeDeps()
    const flow = useMembershipMovedSwitch({ ...info, tenantId: null }, deps)

    await flow.continueToDestination()

    expect(deps.switchTenant).not.toHaveBeenCalled()
    expect(flow.phase.value).toBe('failed')
  })
})

describe('movedNoticeText', () => {
  it('names who moved them and when, in 24 h', () => {
    const now = new Date('2026-12-15T18:00:00.000Z')
    expect(movedNoticeText(info, now)).toBe('Laura Méndez te movió hoy a las 10:42. Desde ahora trabajas en Norte.')
  })

  it('reads without an author or a date', () => {
    expect(movedNoticeText({ tenantId: 'n', tenantName: null, roleNames: [], movedAt: null, movedByName: null })).toBe(
      'Desde ahora trabajas en la otra sucursal.',
    )
  })
})
