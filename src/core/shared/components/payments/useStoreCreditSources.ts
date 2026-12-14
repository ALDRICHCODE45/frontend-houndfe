/**
 * useStoreCreditSources — the per-branch parts of the one «Saldo a favor» tender of a payment sheet
 * (handoff 76 §9.7, linked-customers T3b). Shared by the POS charge, «Registrar pago» and «Cobrar
 * todo». Active only while the customer carries `linkedStoreCredit`; inactive, every call is a no-op
 * and the sheet keeps the tender of main.
 *
 * The sheet keeps its tender's `amountCents` = the sum of the parts: a helper amount («Lo que falta»,
 * a split) goes through `fill` (this branch first, then the next ones, each up to its available), a
 * typed branch amount through `setPart`. A 422 STORE_CREDIT_INSUFFICIENT {tenantId, availableCents}
 * lowers that branch's available (`applyAvailable`) until fresh server data arrives.
 */
import { computed, ref, watch } from 'vue'
import {
  fillStoreCreditSources,
  storeCreditSourceErrors,
  storeCreditSourcesOf,
  storeCreditSourceTenders,
  sumSourceParts,
  totalSourceBalance,
  type LinkedStoreCreditLike,
  type StoreCreditSource,
  type StoreCreditSourceTender,
} from './linkedStoreCredit'

export function useStoreCreditSources(linked: () => LinkedStoreCreditLike | null | undefined) {
  const parts = ref<Record<string, number>>({})
  const overrides = ref<Record<string, number>>({})

  // Fresh server balances replace any 422 correction.
  watch(
    () => JSON.stringify(linked() ?? null),
    () => {
      overrides.value = {}
    },
  )

  const sources = computed<StoreCreditSource[] | null>(() => {
    const base = storeCreditSourcesOf(linked())
    if (!base) return null
    return base.map((source) =>
      source.tenantId in overrides.value ? { ...source, balanceCents: overrides.value[source.tenantId]! } : source,
    )
  })
  const active = computed(() => sources.value !== null)
  const totalCents = computed(() => (sources.value ? totalSourceBalance(sources.value) : 0))
  const partsTotal = computed(() => sumSourceParts(parts.value))
  const errors = computed<Record<string, string>>(() => (sources.value ? storeCreditSourceErrors(sources.value, parts.value) : {}))
  const hasErrors = computed(() => Object.keys(errors.value).length > 0)

  /** Default fill: this branch first; returns what the parts add up to. */
  function fill(amountCents: number): number {
    parts.value = sources.value ? fillStoreCreditSources(amountCents, sources.value) : {}
    return partsTotal.value
  }

  /** A typed amount for one branch; returns the new total. */
  function setPart(tenantId: string, amountCents: number | null): number {
    const value = typeof amountCents === 'number' && Number.isFinite(amountCents) ? Math.max(0, Math.round(amountCents)) : 0
    parts.value = { ...parts.value, [tenantId]: value }
    return partsTotal.value
  }

  function clear() {
    if (Object.keys(parts.value).length > 0) parts.value = {}
  }

  function applyAvailable(tenantId: string, availableCents: number) {
    overrides.value = { ...overrides.value, [tenantId]: Math.max(0, availableCents) }
  }

  function tenders(): StoreCreditSourceTender[] {
    return sources.value ? storeCreditSourceTenders(parts.value, sources.value) : []
  }

  function nameOf(tenantId: string): string | undefined {
    return sources.value?.find((source) => source.tenantId === tenantId)?.name
  }

  return { sources, active, totalCents, parts, partsTotal, errors, hasErrors, fill, setPart, clear, applyAvailable, tenders, nameOf }
}

export type StoreCreditSourcesState = ReturnType<typeof useStoreCreditSources>
