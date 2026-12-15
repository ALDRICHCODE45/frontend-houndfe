/**
 * S7 (board 07 state 3): the page reloaded in the destination after «Continuar en …». It says where
 * the person is now, once, without a way back (they no longer belong to the origin).
 */
import { takeMovedArrival, type MovedSwitchDeps } from './useMembershipMovedSwitch'

interface ArrivalToast {
  add: (options: { title: string; description?: string; color?: 'info' | 'primary' | 'neutral'; icon?: string }) => void
}

export function announceMovedArrival(deps: { storage: MovedSwitchDeps['storage']; toast: ArrivalToast }): void {
  const arrival = takeMovedArrival(deps.storage)
  if (!arrival) return
  deps.toast.add({
    title: `Ahora estás en ${arrival.toName ?? 'tu nueva sucursal'}`,
    description: `${arrival.fromName ? `Te movieron desde ${arrival.fromName}. ` : ''}Tu correo y tu contraseña no cambian.`,
    color: 'info',
    icon: 'i-lucide-arrow-right-left',
  })
}
