/**
 * Live audit H1 (handoff 70 §2): the branch's `reservedStockPolicy` for the POS catalog cards. The sale
 * screen provides it (from the POS settings, when readable); without it (no read:PosSettings, or a
 * catalog outside the sale screen) it is `null` and the charge decides.
 */
import type { InjectionKey, Ref } from 'vue'
import type { ReservedStockPolicy } from '@/features/system/pos-settings/interfaces/pos-settings.types'

export const RESERVED_STOCK_POLICY_KEY: InjectionKey<Readonly<Ref<ReservedStockPolicy | null>>> =
  Symbol('reservedStockPolicy')
