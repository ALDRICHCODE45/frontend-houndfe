// ODD move-user-customer T4: on the read-only origin of a move the linked panel footer offers no
// «Copiar a otra sucursal…» (canCopy=false) and no «Desvincular…» (canUpdate=false); «Ver historial» stays.
import { describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { mountWithUApp } from '@/test/mountWithUApp'
import CustomerLinkedPanelFooter from '../linked/CustomerLinkedPanelFooter.vue'

vi.mock('../../api/customer-links.api', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  customerLinksApi: { getPreference: vi.fn(async () => ({ applyMode: 'ASK' })) },
}))
vi.mock('@/features/auth/stores/useAuthStore', () => ({ useAuthStore: () => ({ user: { id: 'u1' }, currentTenantId: 't' }) }))

function mountFooter(props: Record<string, unknown>) {
  return mountWithUApp(CustomerLinkedPanelFooter, { props, global: { plugins: [[VueQueryPlugin, { queryClient: new QueryClient() }]] } })
}

describe('CustomerLinkedPanelFooter — read only', () => {
  it('canCopy=false hides «Copiar a otra sucursal…»', async () => {
    const wrapper = mountFooter({ canUpdate: false, canCopy: false })
    await flushPromises()
    expect(wrapper.text()).toContain('Ver historial')
    expect(wrapper.text()).not.toContain('Copiar a otra sucursal…')
    expect(wrapper.text()).not.toContain('Desvincular…')
  })
  it('pins: by default «Copiar» shows, and «Desvincular…» with canUpdate', async () => {
    const wrapper = mountFooter({ canUpdate: true })
    await flushPromises()
    expect(wrapper.text()).toContain('Copiar a otra sucursal…')
    expect(wrapper.text()).toContain('Desvincular…')
  })
})
