/**
 * Handoff 76 §9.4 (linked-customers T3a): the one business-wide setting (all branches) that decides
 * whether linked customers share their store credit and their credit. Both `false` by default.
 */
export type LinkedMoneySwitch = 'sharedStoreCredit' | 'sharedCredit'

export interface LinkedMoneySettings {
  sharedStoreCredit: boolean
  sharedCredit: boolean
  updatedAt: string | null
  updatedBy: { userId: string; name: string } | null
}

/** At least one key; a PUT that changes nothing writes no audit. */
export type LinkedMoneySettingsPatch = Partial<Record<LinkedMoneySwitch, boolean>>
