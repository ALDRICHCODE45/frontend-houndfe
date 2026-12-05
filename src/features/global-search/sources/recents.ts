import type { CanAccess } from '@/app/navigation/navigation.access'
import type { PermissionTuple } from '@/app/navigation/navigation.types'
import type { SearchRecent, SearchRecentKind } from '../remote/remote.types'
import type { SearchEntry } from '../types'

/**
 * ODD global-search T3c — server recents (`GET /me/search-recents`, newest
 * first) → «Recientes» rows. Permissions are re-checked on render (BRIEF S3):
 * the server already hides unreadable records, and a page recent is shown only
 * while the identity can still open that page (it must be in today's page list).
 *
 * A product recent may carry a variant id (handoff 47 §7), so it searches its
 * label again instead of guessing a route; the fresh row then offers the
 * in-context action (add to the sale, sell now). A query recent does the same.
 */

export const MAX_RECENTS_SHOWN = 5

const READ: Partial<Record<SearchRecentKind, PermissionTuple>> = {
  product: ['read', 'Product'],
  customer: ['read', 'Customer'],
  sale: ['read', 'Sale'],
  quotation: ['read', 'Quotation'],
}

export interface RecentRowDeps {
  canAccess: CanAccess
  navigate: (to: string) => void
  pages: readonly SearchEntry[]
  /** Puts a label back in the field (keeps the palette open). */
  searchFor: (text: string) => void
}

function domSafe(value: string): string {
  return value.replace(/[^a-zA-Z0-9_-]/g, '-')
}

export function buildRecentEntries(recents: readonly SearchRecent[], deps: RecentRowDeps): SearchEntry[] {
  const entries: SearchEntry[] = []
  recents.forEach((recent, index) => {
    const gate = READ[recent.kind]
    if (gate && !deps.canAccess(gate)) return
    const id = `recent:${index}:${recent.kind}:${domSafe(recent.refId ?? recent.label)}`
    const record = { kind: recent.kind, refId: recent.refId, label: recent.label }
    switch (recent.kind) {
      case 'query':
      case 'product':
        entries.push({
          id,
          group: 'recents',
          title: recent.label,
          context: recent.kind === 'query' ? 'Búsqueda' : 'Producto',
          icon: recent.kind === 'query' ? 'i-lucide-history' : 'i-lucide-package',
          keepOpen: true,
          enterLabel: 'buscar',
          run: () => deps.searchFor(recent.label),
        })
        return
      case 'customer':
      case 'sale':
      case 'quotation': {
        if (!recent.refId) return
        const route =
          recent.kind === 'customer'
            ? `/pos/customers/${recent.refId}`
            : recent.kind === 'sale'
              ? `/pos/ventas/${recent.refId}`
              : `/pos/cotizaciones/${recent.refId}`
        entries.push({
          id,
          group: 'recents',
          title: recent.label,
          context: recent.kind === 'customer' ? 'Cliente' : recent.kind === 'sale' ? 'Venta' : 'Cotización',
          icon: recent.kind === 'customer' ? 'i-lucide-user' : recent.kind === 'sale' ? 'i-lucide-receipt' : 'i-lucide-file-text',
          recent: record,
          run: () => deps.navigate(route),
        })
        return
      }
      case 'page': {
        const page = deps.pages.find((p) => p.recent?.refId && p.recent.refId === recent.refId)
        if (!page) return
        entries.push({ ...page, id, group: 'recents', title: page.title, recent: page.recent })
        return
      }
    }
  })
  return entries.slice(0, MAX_RECENTS_SHOWN)
}
