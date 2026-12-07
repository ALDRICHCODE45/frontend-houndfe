// useNavigation.anyOf.spec.ts — the sidebar and the command palette honor an «any of» nav
// permission (ODD shipping-support-policy T5, S6): «Configuración / Envíos» shows with read:ShippingSettings
// OR read/manage:ShippingSupport, and single-tuple entries keep their exact gate.

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'

vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: vi.fn(),
}))
vi.mock('vue-router', () => ({
  useRouter: () => ({ push: vi.fn() }),
}))
vi.stubGlobal('useToast', vi.fn(() => ({ add: vi.fn() })))
vi.mock('@vueuse/core', async () => {
  const actual = await vi.importActual('@vueuse/core')
  return { ...actual, useColorMode: () => ({ value: 'light' }) }
})

function grantOnly(...granted: Array<[string, string]>) {
  vi.mocked(useAuthStore).mockReturnValue({
    memberships: [],
    currentTenant: { id: 't-1', name: 'Centro', slug: 'centro' },
    isSuperAdmin: false,
    switchTenant: vi.fn(),
    user: { name: 'Test' },
    logout: vi.fn(),
    userCan: vi.fn((action: string, subject: string) =>
      granted.some(([a, s]) => a === action && s === subject),
    ),
  } as unknown as ReturnType<typeof useAuthStore>)
}

async function sidebarSistemaPaths() {
  const { useSidebar } = await import('../useSidebar')
  const items = useSidebar().getNavigationItems(false)
  return (items.find((item) => item.label === 'Configuración')?.children ?? []).map((child) => child.to)
}

async function paletteIds() {
  const { useDashboard } = await import('../useDashboard')
  return (useDashboard().searchGroups.value.find((g) => g.id === 'pages')?.items ?? []).map((i) => i.id)
}

describe('useSidebar / useDashboard — any-of nav permission', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
  })

  it.each([
    [['read', 'ShippingSettings']],
    [['read', 'ShippingSupport']],
    [['manage', 'ShippingSupport']],
  ] as Array<[[string, string]]>)('shows «Envíos» with only %j', async (grant) => {
    grantOnly(grant)
    expect(await sidebarSistemaPaths()).toEqual(['/sistema/envios'])
    expect(await paletteIds()).toEqual(['sistema-shipping'])
  })

  it('hides «Envíos» without any listed permission', async () => {
    grantOnly(['read', 'DeliveryZone'])
    expect(await sidebarSistemaPaths()).not.toContain('/sistema/envios')
    expect(await paletteIds()).not.toContain('sistema-shipping')
  })

  it('single-tuple entries keep their exact gate (regression)', async () => {
    grantOnly(['validate', 'DeliveryZone'])
    expect(await sidebarSistemaPaths()).toEqual(['/sistema/envios/validaciones'])
    expect(await paletteIds()).toEqual(['sistema-zone-validations'])

    grantOnly(['read', 'ShippingSupport'])
    expect(await paletteIds()).not.toContain('sistema-zone-validations')
    expect(await paletteIds()).not.toContain('pos-sales')
  })
})
