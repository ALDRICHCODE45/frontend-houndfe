import { describe, expect, it } from 'vitest'
import { useRolePermissions } from '../useRolePermissions'
import type { GroupedPermissions } from '../../interfaces/role.types'

function makeGrouped(): GroupedPermissions {
  return {
    all: [{ id: 'all-manage', action: 'manage', description: 'Full system access' }],
    Order: [
      { id: 'order-read', action: 'read', description: 'View orders' },
      { id: 'order-create', action: 'create', description: 'Create orders' },
    ],
    Brand: [
      { id: 'brand-create', action: 'create', description: 'Create new brands' },
      { id: 'brand-read', action: 'read', description: 'View brands' },
      { id: 'brand-update', action: 'update', description: 'Update brands' },
      { id: 'brand-delete', action: 'delete', description: 'Delete brands' },
      { id: 'brand-manage', action: 'manage', description: 'Full brand management' },
    ],
    TenantMembership: [
      { id: 'tm-create', action: 'create', description: 'Add tenant members' },
      { id: 'tm-read', action: 'read', description: 'View tenant members' },
    ],
    User: [
      { id: 'user-create', action: 'create', description: 'Create users' },
      { id: 'user-delete', action: 'delete', description: 'Delete users' },
    ],
  }
}

describe('useRolePermissions — subject filtering', () => {
  it('filters out HIDDEN_SUBJECTS (all, Order) from filteredModules', () => {
    const grouped = makeGrouped()
    const { filteredModules } = useRolePermissions(() => grouped)

    const moduleKeys = filteredModules.value.map(([module]) => module)
    const subjects = filteredModules.value.flatMap(([, permissions]) => permissions.map((p) => p.subject))
    expect(subjects).not.toContain('all')
    expect(subjects).not.toContain('Order')
    expect(moduleKeys).toEqual(['brands', 'users'])
    expect(subjects).toContain('Brand')
    expect(subjects).toContain('TenantMembership')
    expect(subjects).toContain('User')
  })

  it('excludes hidden subjects from totalPermissions count', () => {
    const grouped = makeGrouped()
    const { totalPermissions } = useRolePermissions(() => grouped)

    // 5 Brand + 2 TenantMembership + 2 User = 9 (excludes 1 all + 2 Order = 3 hidden)
    expect(totalPermissions.value).toBe(9)
  })

  it('does not allow selectAll to pick up hidden subjects', () => {
    const grouped = makeGrouped()
    const { selectAll, selectedPermissionIds } = useRolePermissions(() => grouped)

    selectAll()

    const ids = Array.from(selectedPermissionIds.value)
    expect(ids).not.toContain('all-manage')
    expect(ids).not.toContain('order-read')
    expect(ids).not.toContain('order-create')
    expect(ids).toContain('brand-create')
    expect(ids).toContain('tm-create')
    expect(ids).toContain('user-create')
  })
})

describe('useRolePermissions — humanized search', () => {
  it('matches by human label (Spanish)', () => {
    const grouped = makeGrouped()
    const { search, filteredModules } = useRolePermissions(() => grouped)

    // Search for "miembros" should match TenantMembership permissions
    search.value = 'miembros'
    const users = filteredModules.value.find(([module]) => module === 'users')
    expect(users?.[1].map((p) => p.id)).toEqual(['tm-read', 'tm-create'])
  })

  it('matches by human description (Spanish)', () => {
    const grouped = makeGrouped()
    const { search, filteredModules } = useRolePermissions(() => grouped)

    // Search for "sucursal" should match TenantMembership (descriptions
    // mention "sucursal" extensively)
    search.value = 'sucursal'
    const users = filteredModules.value.find(([module]) => module === 'users')
    expect(users?.[1].some((p) => p.subject === 'TenantMembership')).toBe(true)
  })

  it('keeps matching by technical code for backward compatibility / support', () => {
    const grouped = makeGrouped()
    const { search, filteredModules } = useRolePermissions(() => grouped)

    // Searching for the raw technical code should still work
    search.value = 'brand:create'
    const entries = filteredModules.value
    expect(entries.length).toBeGreaterThan(0)
    const brandEntry = entries.find(([module]) => module === 'brands')
    expect(brandEntry).toBeDefined()
    expect(brandEntry?.[1].map((p) => `${p.subject}:${p.action}`)).toEqual(['Brand:create'])
  })

  it('does not surface hidden subjects through search', () => {
    const grouped = makeGrouped()
    const { search, filteredModules } = useRolePermissions(() => grouped)

    // Even if user searches for "all" or "order", hidden subjects must not appear
    const subjectsOf = () => filteredModules.value.flatMap(([, permissions]) => permissions.map((p) => p.subject))
    search.value = 'all'
    expect(subjectsOf()).not.toContain('all')

    search.value = 'order'
    expect(subjectsOf()).not.toContain('Order')
  })
})

function makeBusinessGrouped(): GroupedPermissions {
  return {
    User: [{ id: 'user-read', action: 'read', description: 'View users' }],
    Quotation: [{ id: 'q-read', action: 'read', description: 'View quotation drafts' }],
    CashSession: [{ id: 'cs-create', action: 'create', description: 'Open a POS cash session' }],
    CashClosing: [{ id: 'cc-read', action: 'read', description: 'View cash closings' }],
    Category: [{ id: 'cat-read', action: 'read', description: 'View categories' }],
    Brand: [{ id: 'brand-read', action: 'read', description: 'View brands' }],
    Sale: [{ id: 'sale-read', action: 'read', description: 'View sales' }],
    Order: [{ id: 'order-read', action: 'read', description: 'View orders' }],
  }
}

// ROLES-03: the search finds modules by the words the business uses.
describe('useRolePermissions — business-word search', () => {
  it('finds every cash module with «caja»', () => {
    const grouped = makeBusinessGrouped()
    const { search, filteredModules } = useRolePermissions(() => grouped)

    search.value = 'caja'

    // CashSession and CashClosing live in one module: «Turnos de caja».
    expect(filteredModules.value.map(([module]) => module)).toEqual(['cash-sessions'])
    expect(filteredModules.value[0]![1].map((p) => p.id)).toEqual(['cs-create', 'cc-read'])
  })

  it('finds quotations with «cotiz»', () => {
    const grouped = makeBusinessGrouped()
    const { search, filteredModules } = useRolePermissions(() => grouped)

    search.value = 'cotiz'

    expect(filteredModules.value.map(([module]) => module)).toEqual(['quotations'])
  })

  it('ignores accents and capitals («CATEGORIAS» finds «Categorías»)', () => {
    const grouped = makeBusinessGrouped()
    const { search, filteredModules } = useRolePermissions(() => grouped)

    search.value = 'CATEGORIAS'

    expect(filteredModules.value.map(([module]) => module)).toEqual(['categories'])
  })

  it('finds a whole area by its name («administración» → Usuarios)', () => {
    const grouped = makeBusinessGrouped()
    const { search, filteredModules } = useRolePermissions(() => grouped)

    search.value = 'administracion'

    expect(filteredModules.value.map(([module]) => module)).toEqual(['users'])
  })
})

// ROLES-04 + S5b: business modules grouped by area (menu order), in workflow order (never alphabetical).
describe('useRolePermissions — areas and modules', () => {
  it('groups visible modules by area in menu order, workflow order inside each area', () => {
    const grouped = makeBusinessGrouped()
    const { filteredAreas } = useRolePermissions(() => grouped)

    expect(
      filteredAreas.value.map((area) => [area.label, area.modules.map(([module]) => module)]),
    ).toEqual([
      ['Ventas y clientes', ['sales', 'quotations']],
      ['Productos e inventario', ['brands', 'categories']],
      ['Caja', ['cash-sessions']],
      ['Administración', ['users']],
    ])
  })

  it('keeps the flat module list in the same order as the areas', () => {
    const grouped = makeBusinessGrouped()
    const { filteredModules } = useRolePermissions(() => grouped)

    expect(filteredModules.value.map(([module]) => module)).toEqual([
      'sales',
      'quotations',
      'brands',
      'categories',
      'cash-sessions',
      'users',
    ])
  })

  it('merges CashSession, CashIn and CashClosing into «Turnos de caja», subjects then actions in S5c order', () => {
    const grouped: GroupedPermissions = {
      CashClosing: [
        { id: 'cc-read', action: 'read', description: null },
        { id: 'cc-create', action: 'create', description: null },
      ],
      CashIn: [{ id: 'ci-create', action: 'create', description: null }],
      CashSession: [
        { id: 'cs-create', action: 'create', description: null },
        { id: 'cs-read', action: 'read', description: null },
      ],
    }
    const { filteredAreas } = useRolePermissions(() => grouped)

    expect(filteredAreas.value).toHaveLength(1)
    const modules = filteredAreas.value[0]!.modules
    expect(modules).toHaveLength(1)
    const [id, permissions] = modules[0]!
    expect(id).toBe('cash-sessions')
    expect(permissions.map((p) => p.id)).toEqual(['cs-read', 'cs-create', 'ci-create', 'cc-read', 'cc-create'])
    expect(permissions.map((p) => p.subject)).toEqual([
      'CashSession',
      'CashSession',
      'CashIn',
      'CashClosing',
      'CashClosing',
    ])
  })

  it('orders actions read, create, update, validate, publish, export, delete, batch_delete, manage', () => {
    const grouped: GroupedPermissions = {
      Customer: [
        { id: 'manage', action: 'manage', description: null },
        { id: 'delete', action: 'delete', description: null },
        { id: 'export', action: 'export', description: null },
        { id: 'update', action: 'update', description: null },
        { id: 'create', action: 'create', description: null },
        { id: 'read', action: 'read', description: null },
      ],
      Promotion: [
        { id: 'p-batch', action: 'batch_delete', description: null },
        { id: 'p-manage', action: 'manage', description: null },
        { id: 'p-delete', action: 'delete', description: null },
        { id: 'p-read', action: 'read', description: null },
      ],
      ProductEditorialDraft: [
        { id: 'ped-publish', action: 'publish', description: null },
        { id: 'ped-update', action: 'update', description: null },
        { id: 'ped-read', action: 'read', description: null },
      ],
      DeliveryZone: [
        { id: 'dz-manage', action: 'manage', description: null },
        { id: 'dz-validate', action: 'validate', description: null },
        { id: 'dz-read', action: 'read', description: null },
      ],
    }
    const { filteredModules } = useRolePermissions(() => grouped)
    const ids = (module: string) =>
      filteredModules.value.find(([id]) => id === module)?.[1].map((p) => p.id)

    expect(ids('customers')).toEqual(['read', 'create', 'update', 'export', 'delete', 'manage'])
    expect(ids('promotions')).toEqual(['p-read', 'p-delete', 'p-batch', 'p-manage'])
    expect(ids('online-store-listings')).toEqual(['ped-read', 'ped-update', 'ped-publish'])
    expect(ids('delivery-zones')).toEqual(['dz-read', 'dz-validate', 'dz-manage'])
  })

  it('puts a subject without a module in its own module, under «Otros», last', () => {
    const grouped: GroupedPermissions = {
      Mystery: [{ id: 'm-read', action: 'read', description: null }],
      User: [{ id: 'user-read', action: 'read', description: null }],
    }
    const { filteredAreas } = useRolePermissions(() => grouped)

    expect(filteredAreas.value.map((area) => [area.label, area.modules.map(([module]) => module)])).toEqual([
      ['Administración', ['users']],
      ['Otros', ['Mystery']],
    ])
  })
})

// S5b: a module header toggles every permission of all its subjects.
describe('useRolePermissions — module selection', () => {
  function cashGrouped(): GroupedPermissions {
    return {
      CashSession: [{ id: 'cs-create', action: 'create', description: null }],
      CashClosing: [{ id: 'cc-read', action: 'read', description: null }],
      User: [{ id: 'user-read', action: 'read', description: null }],
    }
  }

  it('selects, then clears, every permission of the module subjects and leaves the rest', () => {
    const grouped = cashGrouped()
    const { toggleModule, isModuleChecked, selectedPermissionIds, setSelectedPermissions } =
      useRolePermissions(() => grouped)
    setSelectedPermissions(['user-read', 'cc-read'])

    expect(isModuleChecked('cash-sessions')).toBe(false)
    toggleModule('cash-sessions')
    expect([...selectedPermissionIds.value].sort()).toEqual(['cc-read', 'cs-create', 'user-read'])
    expect(isModuleChecked('cash-sessions')).toBe(true)

    toggleModule('cash-sessions')
    expect([...selectedPermissionIds.value]).toEqual(['user-read'])
    expect(isModuleChecked('cash-sessions')).toBe(false)
  })

  it('expands and collapses by module id; «Expandir todo» opens every module', () => {
    const grouped = cashGrouped()
    const { isModuleExpanded, toggleModuleExpanded, expandAll } = useRolePermissions(() => grouped)

    expect(isModuleExpanded('cash-sessions')).toBe(false)
    toggleModuleExpanded('cash-sessions')
    expect(isModuleExpanded('cash-sessions')).toBe(true)
    toggleModuleExpanded('cash-sessions')
    expect(isModuleExpanded('cash-sessions')).toBe(false)

    expandAll()
    expect(isModuleExpanded('cash-sessions')).toBe(true)
    expect(isModuleExpanded('users')).toBe(true)
  })
})

// S5a: the code is never shown but the search still finds it, and finds by module and subject label.
describe('useRolePermissions — module search', () => {
  function customerGrouped(): GroupedPermissions {
    return {
      Customer: [
        { id: 'c-read', action: 'read', description: null },
        { id: 'c-create', action: 'create', description: null },
      ],
      CustomerPhone: [{ id: 'cp-read', action: 'read', description: null }],
      Brand: [{ id: 'brand-read', action: 'read', description: null }],
    }
  }
  const idsFor = (search: string) => {
    const grouped = customerGrouped()
    const api = useRolePermissions(() => grouped)
    api.search.value = search
    return api.filteredModules.value.map(([module, permissions]) => [module, permissions.map((p) => p.id)])
  }

  it('finds the whole module by its label', () => {
    expect(idsFor('clientes')).toEqual([['customers', ['c-read', 'c-create', 'cp-read']]])
  })

  it('finds only the matching subject by its own label', () => {
    expect(idsFor('telefono completo')).toEqual([['customers', ['cp-read']]])
  })

  it('finds a permission by its label', () => {
    expect(idsFor('crear clientes')).toEqual([['customers', ['c-create']]])
  })

  it('finds a permission by the technical code', () => {
    expect(idsFor('customerphone:read')).toEqual([['customers', ['cp-read']]])
  })
})

// ROLES-19: the footer counts only permissions the editor shows.
describe('useRolePermissions — selected count', () => {
  it('does not count selected permissions of hidden subjects', () => {
    const grouped = makeBusinessGrouped()
    const { setSelectedPermissions, selectedCount, selectedPermissionIds } = useRolePermissions(() => grouped)

    setSelectedPermissions(['user-read', 'order-read'])

    expect(selectedCount.value).toBe(1)
    // The hidden grant is kept, so saving does not silently drop it.
    expect([...selectedPermissionIds.value]).toContain('order-read')
  })
})
