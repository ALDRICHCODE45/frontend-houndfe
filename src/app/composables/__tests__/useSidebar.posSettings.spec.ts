// «Punto de venta» in the Sistema sidebar group, gated by read:PosSettings (ODD pos-sale-ux-redesign T4h1).
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

const permissions = vi.hoisted(() => ({ codes: new Set<string>() }))

vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({
    user: { name: 'Test User' },
    userCan: (action: string, subject: string) => permissions.codes.has(`${action}:${subject}`),
    currentTenantId: 'tenant-1',
    logout: vi.fn().mockResolvedValue(undefined),
  }),
}))

vi.mock('vue-router', () => ({
  useRouter: () => ({ push: vi.fn() }),
}))

vi.mock('@vueuse/core', async () => {
  const actual = await vi.importActual('@vueuse/core')
  return { ...actual, useColorMode: () => ({ value: 'light' }) }
})

import { useSidebar } from '../useSidebar'

function sistemaLabels() {
  const items = useSidebar().getNavigationItems(false)
  return items.find((item) => item.label === 'Configuración')?.children?.map((child) => child.label) ?? []
}

describe('useSidebar — Punto de venta', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    permissions.codes = new Set()
  })

  it('shows «Punto de venta» under Sistema with read:PosSettings', () => {
    permissions.codes = new Set(['read:PosSettings'])
    expect(sistemaLabels()).toEqual(['Punto de venta'])
    const entry = useSidebar()
      .getNavigationItems(false)
      .find((item) => item.label === 'Configuración')!
      .children!.find((child) => child.label === 'Punto de venta')!
    expect(entry.to).toBe('/sistema/punto-de-venta')
  })

  it('hides it without read:PosSettings (update:PosSettings or validate:PriceOverride alone do not open it)', () => {
    permissions.codes = new Set(['update:PosSettings', 'validate:PriceOverride'])
    expect(sistemaLabels()).not.toContain('Punto de venta')
  })
})
