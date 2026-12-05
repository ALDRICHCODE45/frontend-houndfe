import type { CanAccess } from '@/app/navigation/navigation.access'
import type { PermissionTuple } from '@/app/navigation/navigation.types'
import type { SearchEntry } from '../types'

/**
 * Local actions (S2 (2), S3). Each one names ALL the permissions it needs and
 * is not built without them: hidden, never disabled, never a role. Handlers are
 * the existing routes and shell handlers — nothing here owns business logic.
 *
 * Left out on purpose (no handler reachable from the shell yet):
 * - «Ajustar inventario»: the adjustment dialog needs a product (product detail);
 *   it arrives with product results in T3b.
 * - «Cambiar lista de precios»: lives inside the sale cart (selector + confirm).
 */

export interface BranchOption {
  id: string
  name: string
  current: boolean
}

export interface ActionSourceDeps {
  canAccess: CanAccess
  navigate: (to: string) => void
  branches: readonly BranchOption[]
  currentBranchName: string
  switchBranch: (id: string) => void | Promise<void>
  colorMode: 'light' | 'dark'
  toggleColorMode: () => void
  /** Lent by the sale screen: «Nueva venta» opens another tab there. */
  createSale: (() => void | Promise<void>) | null
}

interface ActionDef {
  id: string
  title: string
  context: string
  icon: string
  keywords?: readonly string[]
  requires: readonly PermissionTuple[]
  to: string
}

/** Same branch limit as the sidebar's `S` + number shortcuts. */
const MAX_BRANCH_SHORTCUTS = 9

const ROUTE_ACTIONS: readonly ActionDef[] = [
  {
    id: 'new-sale',
    title: 'Nueva venta',
    context: 'POS · abre la pantalla de venta',
    icon: 'i-lucide-receipt-text',
    keywords: ['vender', 'cobrar', 'ticket'],
    // The route needs read:Sale; the sidebar «Nueva venta» keeps its update:Sale grant.
    requires: [
      ['read', 'Sale'],
      ['update', 'Sale'],
    ],
    to: '/pos/ventas/nueva',
  },
  {
    id: 'new-quotation',
    title: 'Nueva cotización',
    context: 'Cotizaciones · abre una cotización en blanco',
    icon: 'i-lucide-file-plus',
    keywords: ['presupuesto'],
    requires: [['create', 'Quotation']],
    to: '/pos/cotizaciones/nueva',
  },
  {
    id: 'open-cash',
    title: 'Abrir caja',
    context: 'Caja · el turno se abre desde la pantalla de Caja',
    icon: 'i-lucide-lock-open',
    keywords: ['turno', 'apertura', 'iniciar'],
    requires: [
      ['read', 'CashRegister'],
      ['create', 'CashSession'],
    ],
    to: '/pos/caja',
  },
  {
    id: 'close-cash',
    title: 'Hacer corte de caja',
    context: 'Caja · el corte se hace desde la pantalla de Caja',
    icon: 'i-lucide-banknote',
    keywords: ['cerrar caja', 'cierre', 'turno', 'arqueo'],
    requires: [
      ['read', 'CashRegister'],
      ['create', 'CashClosing'],
    ],
    to: '/pos/caja',
  },
  {
    id: 'new-product',
    title: 'Crear producto',
    context: 'Productos · abre el formulario de producto',
    icon: 'i-lucide-package-plus',
    keywords: ['nuevo producto', 'alta'],
    requires: [['create', 'Product']],
    to: '/pos/products/new',
  },
  // Pre-existing palette shortcuts: they open the module list, where the item is created.
  {
    id: 'new-customer',
    title: 'Nuevo cliente',
    context: 'Clientes · se crea desde la lista de clientes',
    icon: 'i-lucide-user-plus',
    keywords: ['crear cliente', 'alta'],
    requires: [['create', 'Customer']],
    to: '/pos/customers',
  },
  {
    id: 'new-promotion',
    title: 'Nueva promoción',
    context: 'Promociones · se crea desde la lista de promociones',
    icon: 'i-lucide-percent',
    keywords: ['crear promocion', 'descuento'],
    requires: [['create', 'Promotion']],
    to: '/pos/promociones',
  },
  {
    id: 'new-employee',
    title: 'Nuevo colaborador',
    context: 'RR.HH. · se crea desde la lista de colaboradores',
    icon: 'i-lucide-user-check',
    keywords: ['crear colaborador', 'empleado'],
    requires: [['create', 'Employee']],
    to: '/admin/colaboradores',
  },
]

export function holdsAll(canAccess: CanAccess, requires: readonly PermissionTuple[] | undefined): boolean {
  return (requires ?? []).every((tuple) => canAccess(tuple))
}

export function buildActionEntries(deps: ActionSourceDeps): SearchEntry[] {
  const entries: SearchEntry[] = []

  for (const def of ROUTE_ACTIONS) {
    if (!holdsAll(deps.canAccess, def.requires)) continue
    const onSaleScreen = def.id === 'new-sale' && deps.createSale
    entries.push({
      id: `action:${def.id}`,
      group: 'actions',
      title: def.title,
      context: onSaleScreen ? 'POS · abre otra venta en esta pantalla' : def.context,
      icon: def.icon,
      keywords: def.keywords,
      run: onSaleScreen ? () => deps.createSale?.() : () => deps.navigate(def.to),
    })
  }

  // Branch switch: the same rows (and S + number shortcuts) as the sidebar switcher.
  deps.branches.forEach((branch, index) => {
    if (branch.current) return
    entries.push({
      id: `action:switch-branch:${branch.id}`,
      group: 'actions',
      title: `Cambiar a ${branch.name}`,
      context: `Sucursal · Ahora: ${deps.currentBranchName}`,
      icon: 'i-lucide-building-2',
      keywords: ['cambiar sucursal', 'sucursal', 'tienda'],
      shortcut: index < MAX_BRANCH_SHORTCUTS ? ['S', String(index + 1)] : undefined,
      run: () => deps.switchBranch(branch.id),
    })
  })

  entries.push({
    id: 'action:toggle-theme',
    group: 'actions',
    title: 'Cambiar tema',
    context: `Ahora: ${deps.colorMode === 'dark' ? 'oscuro' : 'claro'}`,
    icon: 'i-lucide-sun-moon',
    keywords: ['oscuro', 'claro', 'apariencia', 'modo'],
    shortcut: ['T'],
    run: () => deps.toggleColorMode(),
  })

  return entries
}
