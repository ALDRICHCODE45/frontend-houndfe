import { defineComponent, h } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import UApp from '@nuxt/ui/runtime/components/App.vue'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ShippingProvidersPanel from '../ShippingProvidersPanel.vue'
import { shippingProvidersApi } from '../../api/shippingProviders.api'
import type { ShippingProviderInfo, ShippingProvidersResponse } from '../../interfaces/shipping-providers.types'

vi.mock('../../api/shippingProviders.api', () => ({
  shippingProvidersApi: { getProviders: vi.fn(), getLocations: vi.fn() },
}))

const capabilities = { quote: true, label: true, track: true, cancel: true, pickup: true, insurance: true, webhooks: true }
const skydropx: ShippingProviderInfo = {
  provider: 'SKYDROPX',
  status: 'connected',
  environment: 'staging',
  capabilities,
  webhookConfigured: false,
  balance: { amountCents: 100000, currency: 'MXN' },
  balanceError: null,
}
const enviosPerros: ShippingProviderInfo = {
  provider: 'ENVIOS_PERROS',
  status: 'not_configured',
  environment: null,
  capabilities: { ...capabilities, webhooks: false },
  webhookConfigured: false,
  balance: null,
  balanceError: null,
}
const slice1: ShippingProvidersResponse = { providers: [skydropx, enviosPerros], warnings: ['ORIGIN_CONTACT_EMAIL_MISSING'] }

const dispose: Array<() => void> = []
function setup(props: { canUpdateOrigin?: boolean } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })
  const onOpenOrigin = vi.fn()
  const root = mount(
    defineComponent({
      setup: () => () => h(UApp, null, { default: () => h(ShippingProvidersPanel, { ...props, onOpenOrigin }) }),
    }),
    { attachTo: document.body, global: { plugins: [[VueQueryPlugin, { queryClient: client }]] } },
  )
  dispose.push(() => { root.unmount(); client.clear() })
  return { root, onOpenOrigin }
}

const card = (root: ReturnType<typeof setup>['root'], provider: string) => root.get(`[data-testid="provider-card-${provider}"]`)

beforeEach(() => vi.resetAllMocks())
afterEach(() => {
  dispose.splice(0).forEach((fn) => fn())
  document.body.innerHTML = ''
})

describe('ShippingProvidersPanel (S5, handoff 34 §1)', () => {
  it('asks for the balance and shows a skeleton while loading', () => {
    vi.mocked(shippingProvidersApi.getProviders).mockReturnValue(new Promise(() => {}))
    const { root } = setup()
    expect(root.find('[data-testid="providers-loading"]').exists()).toBe(true)
    expect(shippingProvidersApi.getProviders).toHaveBeenCalledWith({ withBalance: true })
  })

  it('one card per provider: connected staging with balance, and not configured', async () => {
    vi.mocked(shippingProvidersApi.getProviders).mockResolvedValue(slice1)
    const { root } = setup()
    await flushPromises()

    const sky = card(root, 'SKYDROPX')
    expect(sky.text()).toContain('Skydropx')
    expect(sky.text()).toContain('Conectado')
    expect(sky.text()).toContain('Pruebas (staging)')
    expect(sky.text()).toContain('$1,000.00')
    expect(sky.text()).toContain('Sin configurar') // webhook
    expect(sky.text()).toContain('En pruebas las guías no son reales.')

    const perros = card(root, 'ENVIOS_PERROS')
    expect(perros.text()).toContain('Envíos Perros')
    expect(perros.text()).toContain('No configurado')
    expect(perros.text()).toContain('Falta la clave de API en el servidor.')
    expect(perros.text()).not.toContain('Saldo')

    // Read-only: no credential inputs and no save button.
    expect(root.find('input').exists()).toBe(false)
    expect(root.findAll('button').some((b) => b.text().includes('Guardar'))).toBe(false)
  })

  it('renders the warnings in Spanish; «Completar origen» opens the Origen tab for editors', async () => {
    vi.mocked(shippingProvidersApi.getProviders).mockResolvedValue({
      ...slice1,
      warnings: ['ORIGIN_CONTACT_EMAIL_MISSING', 'PRODUCTION_PROVIDER_IN_NON_PRODUCTION'],
    })
    const { root, onOpenOrigin } = setup({ canUpdateOrigin: true })
    await flushPromises()
    const warnings = root.get('[data-testid="providers-warnings"]')
    expect(warnings.text()).toContain('Falta el correo de contacto del origen')
    expect(warnings.text()).toContain('Proveedor en producción bloqueado en ambiente de pruebas')
    expect(warnings.text()).not.toContain('ORIGIN_CONTACT_EMAIL_MISSING')
    await root.get('[data-testid="providers-open-origin"]').trigger('click')
    expect(onOpenOrigin).toHaveBeenCalledTimes(1)
  })

  it('a reader sees the origin warning without the «Completar origen» action', async () => {
    vi.mocked(shippingProvidersApi.getProviders).mockResolvedValue(slice1)
    const { root } = setup({ canUpdateOrigin: false })
    await flushPromises()
    expect(root.get('[data-testid="providers-warnings"]').text()).toContain('Falta el correo de contacto del origen')
    expect(root.find('[data-testid="providers-open-origin"]').exists()).toBe(false)
  })

  it('balance error in Spanish; a missing balance without error reads «No disponible», not $0', async () => {
    vi.mocked(shippingProvidersApi.getProviders).mockResolvedValue({
      providers: [
        { ...skydropx, environment: 'production', balance: null, balanceError: 'PROVIDER_AUTH_FAILED' },
        { ...enviosPerros, status: 'connected', environment: 'custom', webhookConfigured: true, balance: null, balanceError: null },
      ],
    })
    const { root } = setup()
    await flushPromises()
    const sky = card(root, 'SKYDROPX')
    expect(sky.text()).toContain('Producción')
    expect(sky.text()).toContain('Las credenciales fueron rechazadas.')
    expect(sky.text()).not.toContain('PROVIDER_AUTH_FAILED')
    const perros = card(root, 'ENVIOS_PERROS')
    expect(perros.text()).toContain('Personalizado')
    expect(perros.text()).toContain('No disponible')
    expect(perros.text()).not.toContain('$0')
    expect(perros.text()).toContain('Configurado')
    expect(root.find('[data-testid="providers-warnings"]').exists()).toBe(false)
  })

  it('«Revisar conexión» refetches', async () => {
    vi.mocked(shippingProvidersApi.getProviders).mockResolvedValue(slice1)
    const { root } = setup()
    await flushPromises()
    await root.get('[data-testid="providers-refresh"]').trigger('click')
    await flushPromises()
    expect(shippingProvidersApi.getProviders).toHaveBeenCalledTimes(2)
  })

  it('error: a Spanish title with Reintentar that reloads', async () => {
    vi.mocked(shippingProvidersApi.getProviders)
      .mockRejectedValueOnce({ response: { status: 500, data: { message: 'Internal' } } })
      .mockResolvedValueOnce(slice1)
    const { root } = setup()
    await flushPromises()
    expect(root.get('.hf-empty-state').attributes('data-kind')).toBe('error')
    expect(root.text()).toContain('No se pudieron cargar los proveedores')
    expect(root.text()).not.toContain('Internal')
    await root.get('[data-testid="providers-retry"]').trigger('click')
    await flushPromises()
    expect(root.find('[data-testid="provider-card-SKYDROPX"]').exists()).toBe(true)
  })

  it('a 403 says the permission is missing (roles not assigned yet)', async () => {
    vi.mocked(shippingProvidersApi.getProviders).mockRejectedValue({
      response: { status: 403, data: { error: 'INSUFFICIENT_PERMISSIONS', message: 'Insufficient permissions' } },
    })
    const { root } = setup()
    await flushPromises()
    expect(root.get('.hf-empty-state').attributes('data-kind')).toBe('forbidden')
    expect(root.text()).toContain('No tienes permiso para ver los proveedores')
  })

  it('empty: no providers reported', async () => {
    vi.mocked(shippingProvidersApi.getProviders).mockResolvedValue({ providers: [], warnings: [] })
    const { root } = setup()
    await flushPromises()
    expect(root.get('.hf-empty-state').text()).toContain('Sin proveedores de envío')
  })
})
