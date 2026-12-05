import type { CanAccess } from '@/app/navigation/navigation.access'
import type { PermissionTuple } from '@/app/navigation/navigation.types'
import type { RemoteSearchScope } from './remote/remote.types'
import type { GlobalSearchScope } from './types'

/** Chip order, also the Tab cycle (BRIEF keyboard model). */
export const SCOPE_ORDER: readonly GlobalSearchScope[] = [
  'all',
  'products',
  'customers',
  'sales',
  'orders',
  'quotations',
  'pages',
  'actions',
]

export const SCOPE_LABELS: Record<GlobalSearchScope, string> = {
  all: 'Todo',
  products: 'Productos',
  customers: 'Clientes',
  sales: 'Ventas',
  orders: 'Pedidos',
  quotations: 'Cotizaciones',
  pages: 'Páginas',
  actions: 'Acciones',
  folios: 'Folios y guías',
}

/**
 * Read permissions of each server scope, ALL required (handoff 47 §1; the same gates
 * as the sidebar and routes). A shipment row opens its sale (/pos/ventas/:saleId),
 * so guías also need read:Sale — never offer a row the user cannot open.
 */
export const REMOTE_READ: Record<RemoteSearchScope, readonly PermissionTuple[]> = {
  products: [['read', 'Product']],
  customers: [['read', 'Customer']],
  sales: [['read', 'Sale']],
  orders: [['read', 'Sale']],
  quotations: [['read', 'Quotation']],
  shipments: [
    ['read', 'Shipment'],
    ['read', 'Sale'],
  ],
}

/** Server scopes each palette scope asks for (before the permission filter). */
const REMOTE_BY_SCOPE: Record<GlobalSearchScope, readonly RemoteSearchScope[]> = {
  all: ['products', 'customers', 'sales', 'orders', 'quotations'],
  products: ['products'],
  customers: ['customers'],
  sales: ['sales'],
  orders: ['orders', 'shipments'],
  quotations: ['quotations'],
  folios: ['sales', 'orders', 'quotations', 'shipments'],
  pages: [],
  actions: [],
}

/** Scopes answered only by the server (no local rows). */
export function isRemoteOnly(scope: GlobalSearchScope): boolean {
  return scope !== 'all' && scope !== 'pages' && scope !== 'actions'
}

export function readableRemoteScopes(scope: GlobalSearchScope, canAccess: CanAccess): RemoteSearchScope[] {
  return REMOTE_BY_SCOPE[scope].filter((remote) => REMOTE_READ[remote].every((permission) => canAccess(permission)))
}

/** Registry page ids that cover a remote scope while it is not live (placeholder state). */
export const RELATED_PAGES: Partial<Record<GlobalSearchScope, readonly string[]>> = {
  products: ['page:pos-products'],
  customers: ['page:pos-customers'],
  sales: ['page:pos-sales'],
  orders: ['page:pos-orders'],
  quotations: ['page:pos-quotations'],
  folios: ['page:pos-sales', 'page:pos-orders', 'page:pos-quotations'],
}

/** Lowercase names for sentences («Buscando productos, clientes y ventas…»). */
export const REMOTE_NOUNS: Record<RemoteSearchScope, string> = {
  products: 'productos',
  customers: 'clientes',
  sales: 'ventas',
  orders: 'pedidos',
  quotations: 'cotizaciones',
  shipments: 'guías',
}

export function joinSpanish(words: readonly string[]): string {
  if (words.length <= 1) return words[0] ?? ''
  return `${words.slice(0, -1).join(', ')} y ${words[words.length - 1]}`
}
