import type { PermissionTuple } from '@/app/navigation/navigation.types'
import type { RemoteSearchItem, RemoteSearchScope } from './remote/remote.types'

/**
 * ODD global-search T3a — local model of the shell palette (direction A).
 *
 * Pages and actions are LOCAL (registry + permissions); business data comes
 * from a pluggable remote source (`remote/`). Everything is gated by
 * permissions, never by role (S3): an entry the identity cannot use is not
 * built at all (hidden, never disabled).
 */

/** Scopes the user can pick (chips, Tab, prefixes). `folios` is the «#» token only. */
export type GlobalSearchScope =
  | 'all'
  | 'products'
  | 'customers'
  | 'sales'
  | 'orders'
  | 'quotations'
  | 'pages'
  | 'actions'
  | 'folios'

/** Groups a row can belong to, in display order. */
export type SearchGroupId =
  | 'context'
  | 'suggestions'
  | 'exact'
  | 'actions'
  | 'pages'
  | 'related'
  | `remote:${RemoteSearchScope}`

/** One selectable row. `run` is the real handler (a route or an existing screen handler). */
export interface SearchEntry {
  id: string
  group: SearchGroupId
  title: string
  /** Second line: what the row is or why it matched. */
  context: string
  /** Literal `i-lucide-*` name (bundled locally). */
  icon: string
  /** Extra words that find the row (synonyms), never shown. */
  keywords?: readonly string[]
  /** Visible shortcut keys, only shortcuts that already exist in the app. */
  shortcut?: readonly string[]
  /** Initials instead of an icon tile (customers). */
  initials?: string
  /** Right column: money and a status word (remote rows). */
  meta?: { value?: string; status?: string }
  /** Raw remote item, kept for T3b actions. */
  remote?: RemoteSearchItem
  /** Runs without closing the palette (e.g. «Buscar en Todo»). */
  keepOpen?: boolean
  run: () => void | Promise<void>
}

/** A context action lent by the current screen (today only the sale screen). */
export interface SearchContextAction {
  id: string
  title: string
  context: string
  icon: string
  shortcut?: readonly string[]
  /** ALL of these permissions are required; without them the row is hidden. */
  requires?: readonly PermissionTuple[]
  run: () => void | Promise<void>
}

/** What a screen registers with the palette while it is mounted. */
export interface SearchContextRegistration {
  id: 'sale'
  /** Name of the record the actions act on («Venta 1», the customer…). */
  label: () => string
  /** Actions available NOW (the screen leaves out what cannot run). */
  actions: () => SearchContextAction[]
  /** «Nueva venta» on the sale screen opens another tab instead of navigating. */
  createSale?: () => void | Promise<void>
}
