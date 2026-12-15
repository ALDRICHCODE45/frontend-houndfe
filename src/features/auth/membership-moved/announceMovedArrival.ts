/**
 * S7 (board 07 state 3): the page reloaded in the destination after «Continuar en …». The
 * branch-switch banner says where the person is now, where they came from and what they can do
 * there («Aquí puedes: Cajero y Vendedor», from `movedTo.roleNames`), once, without a way back
 * (they no longer belong to the origin).
 */
import { joinRoleNames, takeMovedArrival, type MovedSwitchDeps } from './useMembershipMovedSwitch'

export interface ArrivalNotice {
  title: string
  text: string
}

export function announceMovedArrival(deps: { storage: MovedSwitchDeps['storage']; show: (notice: ArrivalNotice) => void }): void {
  const arrival = takeMovedArrival(deps.storage)
  if (!arrival) return
  const parts = [
    arrival.fromName ? `Te movieron desde ${arrival.fromName}.` : 'Te movieron de sucursal.',
    arrival.roleNames.length ? `Aquí puedes: ${joinRoleNames(arrival.roleNames)}.` : null,
  ].filter(Boolean)
  deps.show({ title: `Ahora estás en ${arrival.toName ?? 'tu nueva sucursal'}`, text: parts.join(' ') })
}
