/** S7 (board 07 state 3): after the reload, the person is told where they are, once. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { announceMovedArrival } from '../announceMovedArrival'
import { writeMovedArrival } from '../useMembershipMovedSwitch'

describe('announceMovedArrival', () => {
  beforeEach(() => window.sessionStorage.clear())

  it('says «Ahora estás en …» with the branch they came from, only once', () => {
    const add = vi.fn()
    writeMovedArrival(window.sessionStorage, { fromName: 'Sucursal Centro', toName: 'Sucursal Norte' })

    announceMovedArrival({ storage: window.sessionStorage, toast: { add } })
    announceMovedArrival({ storage: window.sessionStorage, toast: { add } })

    expect(add).toHaveBeenCalledOnce()
    expect(add).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Ahora estás en Sucursal Norte',
        description: 'Te movieron desde Sucursal Centro. Tu correo y tu contraseña no cambian.',
      }),
    )
  })

  it('says nothing without a pending arrival', () => {
    const add = vi.fn()
    announceMovedArrival({ storage: window.sessionStorage, toast: { add } })
    expect(add).not.toHaveBeenCalled()
  })
})
