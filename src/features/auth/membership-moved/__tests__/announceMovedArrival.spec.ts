/** S7 (board 07 state 3): after the reload, the person is told where they are, once. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { announceMovedArrival } from '../announceMovedArrival'
import { readMovedArrival, writeMovedArrival } from '../useMembershipMovedSwitch'

describe('announceMovedArrival', () => {
  beforeEach(() => window.sessionStorage.clear())

  // Board 07 state 3: the branch-switch banner, without «Volver a …», with what they can do there.
  it('opens the banner «Ahora estás en …» with where they came from and their roles, only once', () => {
    const show = vi.fn()
    writeMovedArrival(window.sessionStorage, { fromName: 'Sucursal Centro', toName: 'Sucursal Norte', roleNames: ['Cajero', 'Vendedor'] })

    announceMovedArrival({ storage: window.sessionStorage, show })
    announceMovedArrival({ storage: window.sessionStorage, show })

    expect(show).toHaveBeenCalledOnce()
    expect(show).toHaveBeenCalledWith({
      title: 'Ahora estás en Sucursal Norte',
      text: 'Te movieron desde Sucursal Centro. Aquí puedes: Cajero y Vendedor.',
    })
  })

  it('without roles it still says where they came from', () => {
    const show = vi.fn()
    writeMovedArrival(window.sessionStorage, { fromName: 'Sucursal Centro', toName: 'Sucursal Norte', roleNames: [] })
    announceMovedArrival({ storage: window.sessionStorage, show })
    expect(show).toHaveBeenCalledWith({ title: 'Ahora estás en Sucursal Norte', text: 'Te movieron desde Sucursal Centro.' })
  })

  it('says nothing without a pending arrival', () => {
    const show = vi.fn()
    announceMovedArrival({ storage: window.sessionStorage, show })
    expect(show).not.toHaveBeenCalled()
  })

  // Review R4-004: the arrival is forgotten only once the banner opened; a failed open keeps it.
  it('keeps the arrival when the banner cannot open, and forgets it once it opens', async () => {
    writeMovedArrival(window.sessionStorage, { fromName: 'Sucursal Centro', toName: 'Sucursal Norte', roleNames: [] })

    await announceMovedArrival({ storage: window.sessionStorage, show: () => Promise.reject(new Error('chunk')) })
    expect(readMovedArrival(window.sessionStorage)).not.toBeNull()

    await announceMovedArrival({ storage: window.sessionStorage, show: () => Promise.resolve() })
    expect(readMovedArrival(window.sessionStorage)).toBeNull()
  })

  // Review R3-004: blocked storage never breaks the screen.
  it('does nothing without storage', async () => {
    const show = vi.fn()
    await expect(announceMovedArrival({ storage: null, show })).resolves.toBeUndefined()
    expect(show).not.toHaveBeenCalled()
  })
})
