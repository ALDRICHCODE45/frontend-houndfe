import { beforeEach, describe, expect, it, vi } from 'vitest'
import { navigationGroups } from '@/app/navigation/navigation.registry'
import { filterAccessibleGroups } from '@/app/navigation/navigation.access'
const auth = vi.hoisted(() => ({
  accessToken: 'token', user: { id: 'user' }, isAuthenticated: true,
  permissionsLoaded: true, authPhase: 'authenticated',
  currentTenant: { id: 'cedis', name: 'CEDIS', slug: 'cedis' },
  isSuperAdmin: false, tempToken: null,
  hydrateFromStorage: vi.fn(), fetchMe: vi.fn(), fetchPermissions: vi.fn(), clearSession: vi.fn(), userCan: vi.fn(),
}))
vi.mock('@/features/auth/stores/useAuthStore', () => ({ useAuthStore: () => auth }))
vi.mock('@/features/inventory-transfers/views/TransfersView.vue', () => ({ default: { name: 'TransfersView' } }))
vi.mock('@/features/errors/views/ForbiddenView.vue', () => ({ default: { name: 'ForbiddenView' } }))
vi.mock('@/features/auth/login/views/LoginView.vue', () => ({ default: { name: 'LoginView' } }))
const grant = (...codes: string[]) => auth.userCan.mockImplementation((action: string, subject: string) => codes.includes(`${action}:${subject}`))

// Handoff 71 §11: «Traspasos» with «Enviados» and «Por recibir»; gated by read:BranchTransfer, never by role.
describe('branch transfer route and navigation', () => {
  beforeEach(() => { auth.userCan.mockReturnValue(false) })
  it('protects /inventory/transfers with read:BranchTransfer on the dashboard layout', async () => {
    const { default: router } = await import('../index')
    const route = router.getRoutes().find(item => item.path === '/inventory/transfers')
    expect(route?.meta.permission).toEqual(['read', 'BranchTransfer'])
    expect(route?.meta.layout).toBe('dashboard')
  })
  // Audit B1: handoff 71 §11 and artboard 01 put «Traspasos» under «Inventario», before «Compras».
  it('lists «Traspasos» in its own «Inventario» group before Compras, only with read:BranchTransfer', () => {
    const ids = navigationGroups.map(item => item.id)
    expect(ids.indexOf('inventory')).toBe(ids.indexOf('procurement') - 1)
    const group = navigationGroups.find(item => item.id === 'inventory')!
    expect(group.label).toBe('Inventario')
    expect(group.children).toHaveLength(1)
    expect(group.children[0]).toMatchObject({ id: 'inventory-transfers', label: 'Traspasos', to: '/inventory/transfers', permission: ['read', 'BranchTransfer'] })
    const groups = filterAccessibleGroups(navigationGroups, permission => permission?.[0] === 'read' && permission?.[1] === 'BranchTransfer')
    expect(groups.flatMap(item => item.children).map(child => child.to)).toEqual(['/inventory/transfers'])
  })
  it('denies direct navigation without the grant and keeps the query (tab, stale filter, open transfer) with it', async () => {
    const { default: router } = await import('../index')
    await router.push('/inventory/transfers')
    expect(router.currentRoute.value.path).toBe('/403')
    grant('read:BranchTransfer')
    await router.push('/inventory/transfers?vista=incoming&atorados=1&traspaso=t-1')
    expect(router.currentRoute.value.fullPath).toBe('/inventory/transfers?vista=incoming&atorados=1&traspaso=t-1')
  })
})
