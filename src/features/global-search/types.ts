import type { PermissionTuple } from '@/app/navigation/navigation.types'
import type { RemoteSearchItem, RemoteSearchScope, SearchRecentInput } from './remote/remote.types'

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
  | 'recents'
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
  /** Right column: money and a status word (remote rows); `danger` tints the word («Sin existencias»). */
  meta?: { value?: string; status?: string; tone?: 'danger' }
  /** Raw remote item (T3b). */
  remote?: RemoteSearchItem
  /**
   * Row primary action in context (Ctrl ↵ and the row button): «Agregar a la
   * venta», «Asignar a esta venta», «Vender ahora»… Only built when it can run.
   */
  primary?: SearchEntryPrimary
  /** Footer word for Enter on this row (default «abrir»). */
  enterLabel?: string
  /** What `/me/search-recents` records after the row is opened or acted on (T3c). */
  recent?: SearchRecentInput
  /** Runs without closing the palette (e.g. «Buscar en Todo»). */
  keepOpen?: boolean
  run: () => void | Promise<void>
}

export interface SearchEntryPrimary {
  label: string
  /** Accessible name of the row button, with the record («Agregar Croquetas… a la venta»). */
  ariaLabel: string
  icon: string
  run: () => void | Promise<void>
}

/**
 * Handlers the sale screen lends to the business rows (T3b). They are the
 * screen's existing handlers; the palette holds no sale logic.
 */
export interface SearchSaleHandlers {
  /** ALL of these permissions are required to offer the actions. */
  requires?: readonly PermissionTuple[]
  /** One unit to the active sale (the catalog's add-to-sale handler). */
  addProduct: (productId: string, variantId: string | null) => void | Promise<void>
  /**
   * Handoff 73 §5.2: one pack of a bulk product (a PRESENTATION hit), through the sale's own pack
   * add (`presentationId` + quantity 1). Without it a PRESENTATION hit offers no add.
   */
  addPresentation?: (productId: string, variantId: string | null, presentationId: string) => void | Promise<void>
  /**
   * Handoff 73 §4.2 / §9.3: the sale's list when it is not PUBLICO (null on PUBLICO). GET /search
   * prices a pack in PUBLICO; with another list a pack without a fixed price is charged at that
   * list, so its row names the list instead of the PUBLICO figure.
   */
  packPriceListName?: () => string | null
  /** Opens the variant picker for a parent product (variantId null, hasVariants). */
  pickVariant: (productId: string) => void | Promise<void>
  /** Assigns the customer to the active sale. */
  assignCustomer: (customerId: string) => void | Promise<void>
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
  /** Product and customer results act on this sale (T3b). */
  handlers?: SearchSaleHandlers
}
