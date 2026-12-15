/**
 * S7 (board 07 state 3): the page reloaded in the destination after «Continuar en …». The
 * branch-switch banner says where the person is now, where they came from and what they can do
 * there («Aquí puedes: Cajero y Vendedor», from `movedTo.roleNames`), once, without a way back
 * (they no longer belong to the origin).
 *
 * Review R4-004: the arrival is forgotten only after the banner opened; if it cannot open (its
 * chunk failed) the arrival stays for the next screen.
 */
import { forgetMovedArrival, joinRoleNames, readMovedArrival, type MovedSwitchDeps } from './useMembershipMovedSwitch'

export interface ArrivalNotice {
  title: string
  text: string
}

let opening = false

export async function announceMovedArrival(deps: {
  storage: MovedSwitchDeps['storage']
  show: (notice: ArrivalNotice) => void | Promise<void>
}): Promise<void> {
  const arrival = readMovedArrival(deps.storage)
  if (!arrival || opening) return
  const parts = [
    arrival.fromName ? `Te movieron desde ${arrival.fromName}.` : 'Te movieron de sucursal.',
    arrival.roleNames.length ? `Aquí puedes: ${joinRoleNames(arrival.roleNames)}.` : null,
  ].filter(Boolean)
  opening = true
  try {
    await deps.show({ title: `Ahora estás en ${arrival.toName ?? 'tu nueva sucursal'}`, text: parts.join(' ') })
    forgetMovedArrival(deps.storage)
  } catch {
    /* the banner could not open: keep the arrival for the next screen */
  } finally {
    opening = false
  }
}
