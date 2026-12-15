/**
 * Opens «Te movieron a …» (S7, board 07 states 1–2, board 08 state 8) through the Nuxt UI overlay
 * layer that UApp already renders, so no layout has to mount it. Loaded lazily by
 * `reportMembershipMoved`.
 */
import { useOverlay } from '@nuxt/ui/composables/useOverlay'
import type { MembershipMovedInfo } from '../services/membership-moved'
import MembershipMovedDialog from './MembershipMovedDialog.vue'

export function openMembershipMovedNotice(info: MembershipMovedInfo): void {
  const overlay = useOverlay()
  const dialog = overlay.create(MembershipMovedDialog, { props: { info }, destroyOnClose: true })
  void dialog.open()
}
