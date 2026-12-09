import { beforeEach, describe, expect, it, vi } from 'vitest'
import { navigationGroups } from '@/app/navigation/navigation.registry'
import { filterAccessibleGroups } from '@/app/navigation/navigation.access'
const auth = vi.hoisted(() => ({
  accessToken: 'token', user: { id: 'user' }, isAuthenticated: true,
  permissionsLoaded: true, authPhase: 'authenticated',
  currentTenant: { id: 'branch', name: 'Centro', slug: 'centro' },
  isSuperAdmin: false, tempToken: null,
  hydrateFromStorage: vi.fn(), fetchMe: vi.fn(), fetchPermissions: vi.fn(), clearSession: vi.fn(), userCan: vi.fn(),
}))
vi.mock('@/features/auth/stores/useAuthStore', () => ({ useAuthStore: () => auth }))
vi.mock('@/features/procurement/receipts/views/ReceiptsView.vue', () => ({ default: { name: 'ReceiptsView' } }))
vi.mock('@/features/procurement/receipts/views/ReceiptCreateView.vue', () => ({ default: { name: 'ReceiptCreateView' } }))
vi.mock('@/features/errors/views/ForbiddenView.vue', () => ({ default: { name: 'ForbiddenView' } }))
vi.mock('@/features/auth/login/views/LoginView.vue', () => ({ default: { name: 'LoginView' } }))
const grant = (...codes: string[]) => auth.userCan.mockImplementation((action: string, subject: string) => codes.includes(`${action}:${subject}`))
describe('goods receipt routes and navigation (handoff 69 §8)', () => {
  beforeEach(() => { auth.userCan.mockReturnValue(false) })
  it('protects the list with read and the direct purchase with create:ProcurementGoodsReceipt', async () => {
    const { default: router } = await import('../index')
    const list = router.getRoutes().find(item => item.path === '/procurement/receipts')
    const direct = router.getRoutes().find(item => item.path === '/procurement/receipts/nueva')
    expect(list?.meta.permission).toEqual(['read', 'ProcurementGoodsReceipt'])
    expect(direct?.meta.permission).toEqual(['create', 'ProcurementGoodsReceipt'])
    expect(list?.meta.layout).toBe('dashboard')
    expect(direct?.meta.layout).toBe('dashboard')
  })
  it('lists «Recepciones» under Compras, after the orders (then «Traspasos»), only with read:ProcurementGoodsReceipt', () => {
    const group = navigationGroups.find(item => item.id === 'procurement')!
    expect(group.children.map(child => child.to)).toEqual(['/procurement/suppliers', '/procurement/purchase-orders', '/procurement/receipts', '/inventory/transfers'])
    expect(group.children[2]).toMatchObject({ label: 'Recepciones', permission: ['read', 'ProcurementGoodsReceipt'] })
    const groups = filterAccessibleGroups(navigationGroups, permission => permission?.[0] === 'read' && permission?.[1] === 'ProcurementGoodsReceipt')
    expect(groups.flatMap(item => item.children).map(child => child.to)).toEqual(['/procurement/receipts'])
  })
  it('denies direct navigation without the grant and permits it with it', async () => {
    const { default: router } = await import('../index')
    await router.push('/procurement/receipts/nueva')
    expect(router.currentRoute.value.path).toBe('/403')
    grant('create:ProcurementGoodsReceipt')
    await router.push('/procurement/receipts/nueva?orden=order-1')
    expect(router.currentRoute.value.fullPath).toBe('/procurement/receipts/nueva?orden=order-1')
    grant('read:ProcurementGoodsReceipt')
    await router.push('/procurement/receipts')
    expect(router.currentRoute.value.path).toBe('/procurement/receipts')
  })
})
