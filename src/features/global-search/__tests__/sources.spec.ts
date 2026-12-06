import { describe, expect, it, vi } from 'vitest'
import type { CanAccess } from '@/app/navigation/navigation.access'
import { navigationGroups } from '@/app/navigation/navigation.registry'
import { DASHBOARD_NAV_ITEM } from '@/app/navigation/navigation.landing'
import type { PermissionTuple } from '@/app/navigation/navigation.types'
import { buildPageEntries } from '../sources/pages'
import { PAGE_COPY } from '../sources/pageCopy'
import { buildActionEntries, type ActionSourceDeps } from '../sources/actions'

/**
 * ODD global-search T3a (S2 (2), S3): pages come from the nav registry with the
 * nav's own gate and clear titles; actions carry their own permission tuples and
 * are HIDDEN (never disabled) without them. Never a role.
 */

function canWith(...held: PermissionTuple[]): CanAccess {
  const has = (a: string, s: string) => held.some(([ha, hs]) => ha === a && hs === s)
  return (permission, requiresSuperAdmin) => {
    if (requiresSuperAdmin) return false
    if (!permission) return true
    if (permission.length === 0) return false
    if (Array.isArray(permission[0])) {
      return (permission as readonly PermissionTuple[]).some(([a, s]) => has(a, s))
    }
    const [a, s] = permission as PermissionTuple
    return has(a, s)
  }
}

function deps(overrides: Partial<ActionSourceDeps> = {}): ActionSourceDeps {
  return {
    canAccess: canWith(),
    navigate: vi.fn(),
    branches: [],
    currentBranchName: 'Sucursal Centro',
    switchBranch: vi.fn(),
    colorMode: 'light',
    toggleColorMode: vi.fn(),
    createSale: null,
    ...overrides,
  }
}

describe('buildPageEntries', () => {
  it('uses the nav gate: without read:Sale there is no Ventas nor Pedidos', () => {
    const titles = buildPageEntries(canWith(['read', 'Product']), vi.fn()).map((e) => e.title)
    expect(titles).toContain('Productos')
    expect(titles).not.toContain('Ventas')
    expect(titles).not.toContain('Pedidos')
  })

  it('keeps super-admin-only pages out for everyone else', () => {
    const titles = buildPageEntries(canWith(['read', 'User']), vi.fn()).map((e) => e.title)
    expect(titles).toContain('Usuarios')
    expect(titles).not.toContain('Sucursales')
  })

  it('titles a page by its name with a context line, never «POS / Ventas»', () => {
    const ventas = buildPageEntries(canWith(['read', 'Sale']), vi.fn()).find((e) => e.id === 'page:pos-sales')!
    expect(ventas.title).toBe('Ventas')
    expect(ventas.context).toBe('POS · Historial de ventas de la sucursal')
    expect(ventas.title).not.toContain('/')
  })

  it('includes the permissioned Resumen entry', () => {
    const titles = buildPageEntries(canWith(DASHBOARD_NAV_ITEM.permission as PermissionTuple), vi.fn()).map(
      (e) => e.title,
    )
    expect(titles[0]).toBe('Resumen')
  })

  it('has a description for every registry page (no generic fallback copy)', () => {
    const ids = [DASHBOARD_NAV_ITEM.id, ...navigationGroups.flatMap((g) => g.children.map((c) => c.id))]
    expect(ids.filter((id) => !PAGE_COPY[id])).toEqual([])
  })

  it('opens the page route', () => {
    const navigate = vi.fn()
    const ventas = buildPageEntries(canWith(['read', 'Sale']), navigate).find((e) => e.id === 'page:pos-sales')!
    void ventas.run()
    expect(navigate).toHaveBeenCalledWith('/pos/ventas')
  })
})

describe('buildActionEntries — permission gating (hidden, never disabled)', () => {
  it('shows only «Cambiar tema» to an identity with no permissions', () => {
    const ids = buildActionEntries(deps()).map((e) => e.id)
    expect(ids).toEqual(['action:toggle-theme'])
  })

  it('gates each action by its own tuples', () => {
    const cases: Array<[string, PermissionTuple[]]> = [
      ['action:new-sale', [['create', 'Sale']]],
      ['action:new-quotation', [['create', 'Quotation']]],
      ['action:open-cash', [['read', 'CashRegister'], ['create', 'CashSession']]],
      ['action:close-cash', [['read', 'CashRegister'], ['create', 'CashClosing']]],
      ['action:new-product', [['create', 'Product']]],
    ]
    const ids = (held: PermissionTuple[]) => buildActionEntries(deps({ canAccess: canWith(...held) })).map((e) => e.id)
    for (const [id, tuples] of cases) {
      expect(ids(tuples)).toContain(id)
      // Missing any one tuple hides it.
      for (let i = 0; i < tuples.length; i++) {
        expect(ids(tuples.filter((_, k) => k !== i))).not.toContain(id)
      }
    }
  })

  it('hides «Nueva venta» from a user who can read and edit sales but not create them', () => {
    const ids = buildActionEntries(deps({ canAccess: canWith(['read', 'Sale'], ['update', 'Sale']) })).map((e) => e.id)
    expect(ids).not.toContain('action:new-sale')
  })

  it('never returns a disabled entry', () => {
    const all = buildActionEntries(
      deps({
        canAccess: canWith(
          ['create', 'Sale'],
          ['create', 'Quotation'],
          ['read', 'CashRegister'],
          ['create', 'CashSession'],
          ['create', 'CashClosing'],
          ['create', 'Product'],
        ),
      }),
    )
    expect(all.every((e) => !('disabled' in e))).toBe(true)
  })

  it('runs the real routes', () => {
    const navigate = vi.fn()
    const entries = buildActionEntries(
      deps({ navigate, canAccess: canWith(['create', 'Quotation'], ['create', 'Product'], ['create', 'Sale']) }),
    )
    void entries.find((e) => e.id === 'action:new-quotation')!.run()
    void entries.find((e) => e.id === 'action:new-product')!.run()
    void entries.find((e) => e.id === 'action:new-sale')!.run()
    expect(navigate.mock.calls.map((c) => c[0])).toEqual(['/pos/cotizaciones/nueva', '/pos/products/new', '/pos/ventas/nueva'])
  })

  it('opens another sale tab when the sale screen registered its handler', () => {
    const createSale = vi.fn()
    const navigate = vi.fn()
    const entry = buildActionEntries(
      deps({ navigate, createSale, canAccess: canWith(['create', 'Sale']) }),
    ).find((e) => e.id === 'action:new-sale')!
    void entry.run()
    expect(createSale).toHaveBeenCalled()
    expect(navigate).not.toHaveBeenCalled()
  })

  it('offers one row per OTHER branch with its S + number shortcut', () => {
    const switchBranch = vi.fn()
    const entries = buildActionEntries(
      deps({
        switchBranch,
        branches: [
          { id: 't1', name: 'Sucursal Centro', current: true },
          { id: 't2', name: 'Sucursal Norte', current: false },
        ],
      }),
    ).filter((e) => e.id.startsWith('action:switch-branch'))
    expect(entries).toHaveLength(1)
    expect(entries[0]!.title).toBe('Cambiar a Sucursal Norte')
    expect(entries[0]!.context).toContain('Ahora: Sucursal Centro')
    expect(entries[0]!.shortcut).toEqual(['S', '2'])
    void entries[0]!.run()
    expect(switchBranch).toHaveBeenCalledWith('t2')
  })

  it('names the current theme and toggles it with the existing handler', () => {
    const toggleColorMode = vi.fn()
    const theme = buildActionEntries(deps({ toggleColorMode, colorMode: 'dark' }))[0]!
    expect(theme.title).toBe('Cambiar tema')
    expect(theme.context).toBe('Ahora: oscuro')
    expect(theme.shortcut).toEqual(['T'])
    void theme.run()
    expect(toggleColorMode).toHaveBeenCalled()
  })
})
