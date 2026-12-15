/** S11 (doc 80 §3.5; board 07): the trail of a moved employee in words. */
import type { StaffMoveRecord } from '../interfaces/staff-move.types'
import { joinWords, shortBranch } from './staffMove.utils'

export interface StaffTrailLine {
  title: string
  detail: string
  reason: string | null
}

export function staffTrailLine(record: StaffMoveRecord): StaffTrailLine {
  const from = record.fromName ?? 'otra sucursal'
  const to = record.toName ?? 'otra sucursal'
  const fromRoles = record.fromRoleNames.length ? joinWords(record.fromRoleNames) : null
  const toRoles = record.toRoleNames.length ? joinWords(record.toRoleNames) : null
  const detail = record.keepOrigin
    ? `Se quedó en las dos.${toRoles ? ` Roles en ${shortBranch(to)}: ${toRoles}.` : ''}`
    : `Salió de ${shortBranch(from)}.${fromRoles || toRoles ? ` Roles: ${fromRoles ?? 'ninguno'} → ${toRoles ?? 'ninguno'}.` : ''}`
  return { title: `Movido de ${from} a ${to}`, detail, reason: record.reason ? `Motivo: ${record.reason}` : null }
}
