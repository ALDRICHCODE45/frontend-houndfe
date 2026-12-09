import { computed, ref, toValue, watch, type ComputedRef, type MaybeRefOrGetter } from 'vue'
import type { Sale } from '../interfaces/sale.types'

/**
 * T4a (pos-sale-ux-redesign, audit #2): stable names for the open sales.
 *
 * Before, a tab was «Venta {position + 1}». The drafts list does not come back
 * in a fixed order, so after a reload «Venta 1» and «Venta 2» swapped and the
 * cashier emptied the wrong sale. Now:
 *   - a sale with a customer is named after the customer (two open sales of the
 *     same customer get « · N» so they stay apart);
 *   - otherwise it is «Venta N», where N is given ONCE — new sales by creation
 *     order, next number after the highest one still open — and stored per
 *     branch in localStorage, so it never changes on reload or when another
 *     sale closes. Closed sales drop out of the stored map.
 * A first visit on another device numbers the open sales by creation order, so
 * the names are still deterministic without the stored map.
 */

export const SALE_TAB_NUMBERS_STORAGE_KEY = 'hf-pos-sale-tab-numbers'

type NumberedDraft = Pick<Sale, 'id' | 'createdAt'>

/**
 * UX audit 2.4: the open-sales tabs keep creation order, so a new sale never lands in the middle and
 * then jumps when the list is re-read (the server answers in no fixed order). A missing or unreadable
 * `createdAt` (a sale just created) counts as the newest, so the comparator stays consistent; two of
 * them keep the incoming order (stable sort).
 */
function creationTime(sale: Pick<Sale, 'createdAt'>): number {
  const time = Date.parse(sale.createdAt)
  return Number.isFinite(time) ? time : Number.POSITIVE_INFINITY
}

export function compareSaleCreation(a: Pick<Sale, 'createdAt'>, b: Pick<Sale, 'createdAt'>): number {
  const ta = creationTime(a)
  const tb = creationTime(b)
  if (ta === tb) return 0
  return ta < tb ? -1 : 1
}

function byCreation(a: NumberedDraft, b: NumberedDraft): number {
  const ta = Date.parse(a.createdAt)
  const tb = Date.parse(b.createdAt)
  if (Number.isFinite(ta) && Number.isFinite(tb) && ta !== tb) return ta - tb
  return a.id.localeCompare(b.id)
}

/** Keeps every stored number of an open sale and numbers the new ones after the highest. */
export function assignSaleNumbers(
  drafts: readonly NumberedDraft[],
  stored: Readonly<Record<string, number>>,
): Record<string, number> {
  const result: Record<string, number> = {}
  let highest = 0
  for (const draft of drafts) {
    const n = stored[draft.id]
    if (typeof n === 'number' && Number.isInteger(n) && n > 0) {
      result[draft.id] = n
      highest = Math.max(highest, n)
    }
  }
  for (const draft of [...drafts].filter((d) => result[d.id] === undefined).sort(byCreation)) {
    highest += 1
    result[draft.id] = highest
  }
  return result
}

function customerName(draft: Sale): string {
  const customer = draft.customer
  if (!customer) return ''
  return [customer.firstName, customer.lastName ?? ''].join(' ').trim()
}

function storageKey(scope: string): string {
  return `${SALE_TAB_NUMBERS_STORAGE_KEY}:${scope || 'default'}`
}

function readStored(scope: string): Record<string, number> {
  try {
    const raw = JSON.parse(localStorage.getItem(storageKey(scope)) ?? '{}') as unknown
    return raw && typeof raw === 'object' ? (raw as Record<string, number>) : {}
  } catch {
    return {}
  }
}

function writeStored(scope: string, numbers: Record<string, number>) {
  try {
    localStorage.setItem(storageKey(scope), JSON.stringify(numbers))
  } catch {
    // No storage (private mode): numbers last for this page only.
  }
}

function sameNumbers(a: Record<string, number>, b: Record<string, number>): boolean {
  const keys = Object.keys(a)
  return keys.length === Object.keys(b).length && keys.every((k) => a[k] === b[k])
}

/** Tab name per sale id: the customer, otherwise «Venta N» (N stable, see above). */
export function useSaleTabLabels(
  drafts: MaybeRefOrGetter<readonly Sale[]>,
  scope: MaybeRefOrGetter<string | null | undefined>,
): ComputedRef<Record<string, string>> {
  const numbers = ref<Record<string, number>>({})

  watch(
    () => [toValue(drafts).map((d) => `${d.id}|${d.createdAt}`).join(','), toValue(scope) ?? ''] as const,
    () => {
      const key = toValue(scope) ?? ''
      const next = assignSaleNumbers(toValue(drafts), readStored(key))
      if (!sameNumbers(next, numbers.value)) numbers.value = next
      // An empty list is a loading/transient state: keep the stored numbers.
      if (toValue(drafts).length > 0) writeStored(key, next)
    },
    { immediate: true },
  )

  return computed(() => {
    const list = toValue(drafts)
    const nameCount = new Map<string, number>()
    for (const draft of list) {
      const name = customerName(draft)
      if (name) nameCount.set(name, (nameCount.get(name) ?? 0) + 1)
    }
    const labels: Record<string, string> = {}
    for (const draft of list) {
      const n = numbers.value[draft.id]
      const name = customerName(draft)
      if (name) labels[draft.id] = (nameCount.get(name) ?? 0) > 1 && n ? `${name} · ${n}` : name
      else labels[draft.id] = n ? `Venta ${n}` : 'Venta'
    }
    return labels
  })
}
