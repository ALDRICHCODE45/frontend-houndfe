/** S11 (doc 80 §3.5; board 07): «Movidos a otra sucursal». */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { mountWithUApp } from '@/test/mountWithUApp'
import MovedUsersList from '../MovedUsersList.vue'
import { staffMoveApi } from '../../api/staffMove.api'

vi.mock('../../api/staffMove.api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/staffMove.api')>()
  return { ...actual, staffMoveApi: { movedOut: vi.fn(), movedDetail: vi.fn(), moves: vi.fn() } }
})
vi.mock('@/features/auth/stores/useAuthStore', () => ({ useAuthStore: () => ({ currentTenantId: 'centro' }) }))

const api = vi.mocked(staffMoveApi)

async function mountList() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const wrapper = mountWithUApp(MovedUsersList, { global: { plugins: [[VueQueryPlugin, { queryClient: client }]] } })
  await flushPromises()
  return wrapper
}

describe('MovedUsersList', () => {
  beforeEach(() => vi.clearAllMocks())

  it('says where each person went, when and by whom', async () => {
    api.movedOut.mockResolvedValueOnce({
      supported: true,
      rows: [{ id: 'u1', moveId: 'mv1', name: 'Diego Ramírez', email: null, movedToName: 'Sucursal Norte', movedToTenantId: 'norte', movedAt: null, movedByName: 'Laura Méndez', readOnly: true }],
    })
    const wrapper = await mountList()
    expect(wrapper.text()).toContain('Diego Ramírez')
    expect(wrapper.text()).toContain('Movido a Sucursal Norte · por Laura Méndez')
    expect(wrapper.text()).toContain('Ver historial')
  })

  it('a server that does not know the filter yet is said in words, not as an error', async () => {
    api.movedOut.mockResolvedValueOnce({ supported: false, rows: [] })
    const wrapper = await mountList()
    expect(wrapper.find('[data-testid="moved-users-unsupported"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('Este filtro todavía no está disponible')
  })
  // Phase 4: only name and email are searchable here, and the screen says so.
  it('searches by name or email only, and says so', async () => {
    api.movedOut.mockResolvedValue({ supported: true, rows: [] })
    const wrapper = await mountList()
    const input = wrapper.find('input[type="search"]')
    expect(input.attributes('placeholder')).toBe('Buscar por nombre o correo…')
    expect(wrapper.text()).toContain('Aquí solo se busca por nombre o correo.')

    await input.setValue('prueba')
    await new Promise((resolve) => setTimeout(resolve, 350))
    await flushPromises()

    expect(api.movedOut).toHaveBeenLastCalledWith('prueba')
  })
})
