import { describe, expect, it } from 'vitest'
import { staffTrailLine } from '../staffMoveTrail.utils'

const record = {
  id: 'm1', fromTenantId: 'c', fromName: 'Sucursal Centro', toTenantId: 'n', toName: 'Sucursal Norte', keepOrigin: false,
  fromRoleNames: ['Cajero', 'Vendedor'], toRoleNames: ['Cajero'], reason: 'Alta por error', reassigned: 0, kept: 0, movedAt: null, movedByName: 'Laura',
}

describe('staffTrailLine (board 07 «Historial»)', () => {
  it('says where from, where to, the roles before and after and the reason', () => {
    expect(staffTrailLine(record)).toEqual({
      title: 'Movido de Sucursal Centro a Sucursal Norte',
      detail: 'Salió de Centro. Roles: Cajero y Vendedor → Cajero.',
      reason: 'Motivo: Alta por error',
    })
  })

  it('«Se queda en las dos» says so', () => {
    expect(staffTrailLine({ ...record, keepOrigin: true, reason: null }).detail).toBe('Se quedó en las dos. Roles en Norte: Cajero.')
  })
})
