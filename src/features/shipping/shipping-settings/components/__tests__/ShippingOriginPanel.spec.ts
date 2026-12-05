import { defineComponent, h } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import UApp from '@nuxt/ui/runtime/components/App.vue'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ShippingOriginPanel from '../ShippingOriginPanel.vue'
import { shippingSettingsApi } from '../../api/shippingSettings.api'
import type { ShippingOrigin } from '../../interfaces/shipping-settings.types'
import { shippingProvidersApi } from '@/features/shipping/shipping-providers/api/shippingProviders.api'
import {
  resetMapProvider,
  setMapProvider,
  type CreateMapOptions,
  type GeoPoint,
  type MapProvider,
} from '@/core/shared/maps/map-provider'

vi.mock('../../api/shippingSettings.api', () => ({
  shippingSettingsApi: { getOrigin: vi.fn(), putOrigin: vi.fn() },
}))
vi.mock('@/features/shipping/shipping-providers/api/shippingProviders.api', () => ({
  shippingProvidersApi: {
    getProviders: vi.fn(),
    getLocations: vi.fn(),
    getCartaPorteProductCodes: vi.fn(),
    getCartaPortePackagings: vi.fn(),
    getCartaPorteUnitCodes: vi.fn(),
  },
}))

// jsdom does not implement `scrollIntoView`, which Reka calls on the highlighted item.
if (!Element.prototype.scrollIntoView) Element.prototype.scrollIntoView = () => {}

const origin: ShippingOrigin = {
  addressLine1: 'Av. Insurgentes Sur 1458',
  addressLine2: 'Local 3, planta baja',
  neighborhood: 'Del Valle Centro',
  municipality: 'Benito Juárez',
  state: 'Ciudad de México',
  postalCode: '03100',
  contactPhone: '5555432100',
  updatedAt: '2026-11-06T18:00:00.000Z',
}

const dispose: Array<() => void> = []
function setup(canUpdate = true, canReadShipment = false) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } } })
  const root = mount(
    defineComponent({ setup: () => () => h(UApp, null, { default: () => h(ShippingOriginPanel, { tenantId: 't-1', canUpdate, canReadShipment }) }) }),
    { attachTo: document.body, global: { plugins: [[VueQueryPlugin, { queryClient: client }]] } },
  )
  dispose.push(() => { root.unmount(); client.clear() })
  return root
}

const button = (wrapper: ReturnType<typeof setup>, label: string) =>
  wrapper.findAll('button').find((b) => b.text().trim() === label)

// A fake map vendor: the real AddressMapPicker runs; the test raises the vendor's tap itself.
let lastMap: { options: CreateMapOptions; marker: GeoPoint | null } | null = null
const FAKE_MAP: MapProvider = {
  kind: 'leaflet',
  createMap(_container, options) {
    const map = { options, marker: null as GeoPoint | null }
    lastMap = map
    return {
      setMarker: (point) => { map.marker = point },
      clearMarker: () => { map.marker = null },
      getMarker: () => map.marker,
      getPopupText: () => null,
      isMarkerDraggable: () => options.draggableMarker === true,
      simulateMarkerDrag: (point) => options.onMarkerDrag?.(point),
      simulateMapClick: (point) => options.onMapClick?.(point),
      simulateTileError: () => options.onTileError?.(null),
      destroy: () => undefined,
    }
  },
  searchPlaces: async () => ({ status: 'ok', results: [] }),
}

beforeEach(() => {
  vi.resetAllMocks()
  lastMap = null
  setMapProvider(FAKE_MAP)
})
afterEach(() => {
  resetMapProvider()
  dispose.splice(0).forEach((fn) => fn())
  document.body.innerHTML = ''
})

describe('ShippingOriginPanel (handoff §6, S6)', () => {
  it('loading shows a skeleton', () => {
    vi.mocked(shippingSettingsApi.getOrigin).mockReturnValue(new Promise(() => {}))
    const wrapper = setup()
    expect(wrapper.find('[data-testid="origin-loading"]').exists()).toBe(true)
  })

  it('error: a fixed Spanish title with Reintentar', async () => {
    vi.mocked(shippingSettingsApi.getOrigin).mockRejectedValueOnce({ response: { status: 500, data: { message: 'Internal' } } })
    vi.mocked(shippingSettingsApi.getOrigin).mockResolvedValueOnce({ configured: true, origin })
    const wrapper = setup()
    await flushPromises()
    expect(wrapper.get('.hf-empty-state').attributes('data-kind')).toBe('error')
    expect(wrapper.text()).toContain('No se pudo cargar el origen')
    expect(wrapper.text()).not.toContain('Internal')
    await wrapper.get('[data-testid="origin-retry"]').trigger('click')
    await flushPromises()
    expect((wrapper.get('input[name="addressLine1"]').element as HTMLInputElement).value).toBe('Av. Insurgentes Sur 1458')
  })

  it('configured false: empty state with «Configurar origen» for editors, which opens a blank form', async () => {
    vi.mocked(shippingSettingsApi.getOrigin).mockResolvedValue({ configured: false, origin: null })
    const wrapper = setup()
    await flushPromises()
    expect(wrapper.get('.hf-empty-state').text()).toContain('Aún no hay origen de envíos')
    await wrapper.get('[data-testid="origin-configure"]').trigger('click')
    expect((wrapper.get('input[name="addressLine1"]').element as HTMLInputElement).value).toBe('')
  })

  it('configured false for a reader: the empty state has no action', async () => {
    vi.mocked(shippingSettingsApi.getOrigin).mockResolvedValue({ configured: false, origin: null })
    const wrapper = setup(false)
    await flushPromises()
    expect(wrapper.get('.hf-empty-state').text()).toContain('Aún no hay origen de envíos')
    expect(wrapper.find('[data-testid="origin-configure"]').exists()).toBe(false)
  })

  it('a reader sees the address as a description list, without inputs', async () => {
    vi.mocked(shippingSettingsApi.getOrigin).mockResolvedValue({ configured: true, origin })
    const wrapper = setup(false)
    await flushPromises()
    expect(wrapper.find('dl').text()).toContain('Av. Insurgentes Sur 1458')
    expect(wrapper.find('dl').text()).toContain('03100')
    expect(wrapper.find('input').exists()).toBe(false)
  })

  it('an editor saves the whole address with PUT; client rules block a bad postal code', async () => {
    vi.mocked(shippingSettingsApi.getOrigin).mockResolvedValue({ configured: true, origin })
    vi.mocked(shippingSettingsApi.putOrigin).mockResolvedValue({ configured: true, origin: { ...origin, postalCode: '03104' } })
    const wrapper = setup()
    await flushPromises()
    await wrapper.get('input[name="postalCode"]').setValue('0310')
    await button(wrapper, 'Guardar')!.trigger('click')
    await flushPromises()
    expect(shippingSettingsApi.putOrigin).not.toHaveBeenCalled()
    expect(wrapper.get('#origin-postalCode-message').text()).toBe('El código postal tiene 5 dígitos.')

    await wrapper.get('input[name="postalCode"]').setValue('03104')
    await wrapper.get('input[name="addressLine2"]').setValue('')
    await button(wrapper, 'Guardar')!.trigger('click')
    await flushPromises()
    expect(shippingSettingsApi.putOrigin).toHaveBeenCalledWith('t-1', {
      addressLine1: 'Av. Insurgentes Sur 1458',
      addressLine2: null,
      neighborhood: 'Del Valle Centro',
      municipality: 'Benito Juárez',
      state: 'Ciudad de México',
      postalCode: '03104',
      contactPhone: '5555432100',
    })
  })

  it('a 400 from the backend lands on its field in Spanish', async () => {
    vi.mocked(shippingSettingsApi.getOrigin).mockResolvedValue({ configured: true, origin })
    vi.mocked(shippingSettingsApi.putOrigin).mockRejectedValue({
      response: {
        status: 400,
        data: { statusCode: 400, error: 'Bad Request', message: [{ property: 'contactPhone', children: [], constraints: { matches: 'contactPhone must be 10 to 15 digits' } }] },
      },
    })
    const wrapper = setup()
    await flushPromises()
    await wrapper.get('input[name="state"]').setValue('CDMX')
    await button(wrapper, 'Guardar')!.trigger('click')
    await flushPromises()
    expect(wrapper.get('#origin-contactPhone-message').text()).toBe('Escribe un teléfono de 10 a 15 dígitos; puede empezar con +.')
    expect(wrapper.text()).not.toContain('must be')
  })

  // ODD pos-orders-shipping T2 (S9, S10; handoff 34 §3). Risk 3: the address keeps saving as before.
  const extended: ShippingOrigin = {
    ...origin,
    contactName: 'Óscar Méndez',
    contactEmail: 'ventas@tutienda.mx',
    rfc: 'HMA190312KZ4',
    defaultSatProductCode: '10121800',
    defaultSatUnitCode: 'H87',
    defaultSkydropxPackageType: '4G',
  }

  it('an address-only edit sends exactly the old body: the six new keys are omitted, so the backend keeps them', async () => {
    vi.mocked(shippingSettingsApi.getOrigin).mockResolvedValue({ configured: true, origin: extended })
    vi.mocked(shippingSettingsApi.putOrigin).mockResolvedValue({ configured: true, origin: { ...extended, state: 'CDMX' } })
    const wrapper = setup()
    await flushPromises()
    expect((wrapper.get('input[name="rfc"]').element as HTMLInputElement).value).toBe('HMA190312KZ4')
    await wrapper.get('input[name="state"]').setValue('CDMX')
    await button(wrapper, 'Guardar')!.trigger('click')
    await flushPromises()
    expect(shippingSettingsApi.putOrigin).toHaveBeenCalledWith('t-1', {
      addressLine1: 'Av. Insurgentes Sur 1458',
      addressLine2: 'Local 3, planta baja',
      neighborhood: 'Del Valle Centro',
      municipality: 'Benito Juárez',
      state: 'CDMX',
      postalCode: '03100',
      contactPhone: '5555432100',
    })
  })

  it('an editor fills contact, RFC and Carta Porte defaults; bad values are blocked in Spanish', async () => {
    vi.mocked(shippingSettingsApi.getOrigin).mockResolvedValue({ configured: true, origin })
    vi.mocked(shippingSettingsApi.putOrigin).mockResolvedValue({ configured: true, origin: extended })
    const wrapper = setup()
    await flushPromises()
    await wrapper.get('input[name="contactEmail"]').setValue('ventas@')
    await wrapper.get('input[name="defaultSatProductCode"]').setValue('1012')
    await button(wrapper, 'Guardar')!.trigger('click')
    await flushPromises()
    expect(shippingSettingsApi.putOrigin).not.toHaveBeenCalled()
    expect(wrapper.get('#origin-contactEmail-message').text()).toBe('Escribe un correo válido, como ventas@tutienda.mx.')
    expect(wrapper.get('#origin-defaultSatProductCode-message').text()).toBe('La clave de producto SAT tiene 8 dígitos.')

    await wrapper.get('input[name="contactName"]').setValue('Óscar Méndez')
    await wrapper.get('input[name="contactEmail"]').setValue('ventas@tutienda.mx')
    await wrapper.get('input[name="rfc"]').setValue('hma190312kz4')
    await wrapper.get('input[name="defaultSatProductCode"]').setValue('10121800')
    await wrapper.get('input[name="defaultSatUnitCode"]').setValue('h87')
    await wrapper.get('input[name="defaultSkydropxPackageType"]').setValue('4g')
    await button(wrapper, 'Guardar')!.trigger('click')
    await flushPromises()
    expect(shippingSettingsApi.putOrigin).toHaveBeenCalledWith('t-1', expect.objectContaining({
      postalCode: '03100',
      contactName: 'Óscar Méndez',
      contactEmail: 'ventas@tutienda.mx',
      rfc: 'HMA190312KZ4',
      defaultSatProductCode: '10121800',
      defaultSatUnitCode: 'H87',
      defaultSkydropxPackageType: '4G',
    }))
  })

  it('clearing a stored new field sends null for that key only', async () => {
    vi.mocked(shippingSettingsApi.getOrigin).mockResolvedValue({ configured: true, origin: extended })
    vi.mocked(shippingSettingsApi.putOrigin).mockResolvedValue({ configured: true, origin: { ...extended, rfc: null } })
    const wrapper = setup()
    await flushPromises()
    await wrapper.get('input[name="rfc"]').setValue('')
    await button(wrapper, 'Guardar')!.trigger('click')
    await flushPromises()
    const body = vi.mocked(shippingSettingsApi.putOrigin).mock.calls[0]![1]
    expect(body.rfc).toBeNull()
    expect(body).not.toHaveProperty('contactEmail')
  })

  it('warns when the origin has no contact email (owner Q3)', async () => {
    vi.mocked(shippingSettingsApi.getOrigin).mockResolvedValue({ configured: true, origin })
    const wrapper = setup()
    await flushPromises()
    expect(wrapper.get('[data-testid="origin-email-missing"]').text()).toContain('Falta el correo de contacto del origen')

    vi.mocked(shippingSettingsApi.getOrigin).mockResolvedValue({ configured: true, origin: extended })
    const complete = setup()
    await flushPromises()
    expect(complete.find('[data-testid="origin-email-missing"]').exists()).toBe(false)
  })

  it('a reader sees the new fields in the description list', async () => {
    vi.mocked(shippingSettingsApi.getOrigin).mockResolvedValue({ configured: true, origin: extended })
    const wrapper = setup(false)
    await flushPromises()
    const list = wrapper.get('dl').text()
    expect(list).toContain('ventas@tutienda.mx')
    expect(list).toContain('HMA190312KZ4')
    expect(list).toContain('10121800')
    expect(list).toContain('H87')
    expect(list).toContain('4G')
  })

  it('without read:Shipment the colonia stays free text and /shipping/locations is never called', async () => {
    vi.mocked(shippingSettingsApi.getOrigin).mockResolvedValue({ configured: true, origin })
    const wrapper = setup(true, false)
    await flushPromises()
    expect(shippingProvidersApi.getLocations).not.toHaveBeenCalled()
    expect((wrapper.get('input[name="neighborhood"]').element as HTMLInputElement).value).toBe('Del Valle Centro')
  })

  it('with read:Shipment and 503 LOCATIONS_UNAVAILABLE the colonia stays typeable and says why', async () => {
    vi.mocked(shippingSettingsApi.getOrigin).mockResolvedValue({ configured: true, origin })
    vi.mocked(shippingProvidersApi.getLocations).mockRejectedValue({
      response: { status: 503, data: { statusCode: 503, code: 'LOCATIONS_UNAVAILABLE', message: 'x' } },
    })
    vi.mocked(shippingSettingsApi.putOrigin).mockResolvedValue({ configured: true, origin })
    const wrapper = setup(true, true)
    await flushPromises()
    expect(shippingProvidersApi.getLocations).toHaveBeenCalledWith('03100')
    expect(wrapper.text()).toContain('Selector de colonias no disponible: falta conectar Envíos Perros')
    await wrapper.get('input[name="neighborhood"]').setValue('Del Valle Norte')
    await button(wrapper, 'Guardar')!.trigger('click')
    await flushPromises()
    expect(shippingSettingsApi.putOrigin).toHaveBeenCalledWith('t-1', expect.objectContaining({ neighborhood: 'Del Valle Norte' }))
  })
  // T9 (S9; handoff 37 §10): Carta Porte defaults are picked from the catalogs (read:Shipment).
  const catalogsReady = () => {
    vi.mocked(shippingProvidersApi.getLocations).mockResolvedValue({ zipCode: '03100', state: 'CDMX', municipality: 'Benito Juárez', neighborhoods: ['Del Valle Centro'], source: 'ENVIOS_PERROS' })
    vi.mocked(shippingProvidersApi.getCartaPorteProductCodes).mockResolvedValue({ items: [{ code: '10121800', description: 'Alimento para perros y gatos' }], source: 'SKYDROPX' })
    vi.mocked(shippingProvidersApi.getCartaPortePackagings).mockResolvedValue({ items: [{ code: '4G', name: 'Caja de cartón' }, { code: '1A', name: 'Tambor de acero' }], source: 'SKYDROPX' })
    vi.mocked(shippingProvidersApi.getCartaPorteUnitCodes).mockResolvedValue({ items: [{ code: 'H87', name: 'Pieza' }, { code: 'XBX', name: 'Caja' }], source: 'SAT' })
  }
  const pick = async (testId: string, label: string) => {
    document.querySelector<HTMLElement>(`[data-testid="${testId}-picker"] [data-slot="base"]`)!.click()
    await new Promise((resolve) => setTimeout(resolve, 50))
    await flushPromises()
    Array.from(document.querySelectorAll<HTMLElement>('[role="option"]')).find((option) => option.textContent?.includes(label))!.click()
    await flushPromises()
  }

  it('with read:Shipment the Carta Porte defaults are pickers; untouched keys are omitted, a cleared one goes as null', async () => {
    catalogsReady()
    vi.mocked(shippingSettingsApi.getOrigin).mockResolvedValue({ configured: true, origin: extended })
    vi.mocked(shippingSettingsApi.putOrigin).mockResolvedValue({ configured: true, origin: extended })
    const wrapper = setup(true, true)
    await flushPromises()
    expect(wrapper.find('input[name="defaultSatProductCode"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="origin-defaultSatProductCode-picker"]').text()).toContain('10121800 · Alimento para perros y gatos')
    expect(wrapper.get('[data-testid="origin-defaultSkydropxPackageType-picker"]').text()).toContain('4G · Caja de cartón')
    expect(wrapper.get('[data-testid="origin-defaultSatUnitCode-picker"]').text()).toContain('H87 · Pieza')

    await pick('origin-defaultSkydropxPackageType', '1A · Tambor de acero')
    await pick('origin-defaultSatUnitCode', 'Sin valor por defecto')
    await button(wrapper, 'Guardar')!.trigger('click')
    await flushPromises()
    const body = vi.mocked(shippingSettingsApi.putOrigin).mock.calls[0]![1]
    expect(body.defaultSkydropxPackageType).toBe('1A')
    expect(body.defaultSatUnitCode).toBeNull()
    expect(body).not.toHaveProperty('defaultSatProductCode')
    expect(body).not.toHaveProperty('rfc')
  })

  it('Carta Porte catalog unavailable (503): the product and packaging defaults stay typeable and say why', async () => {
    catalogsReady()
    const unavailable = { response: { status: 503, data: { statusCode: 503, code: 'CARTA_PORTE_CATALOG_UNAVAILABLE', details: { provider: 'SKYDROPX', reason: 'PROVIDER_NOT_CONNECTED' } } } }
    vi.mocked(shippingProvidersApi.getCartaPorteProductCodes).mockRejectedValue(unavailable)
    vi.mocked(shippingProvidersApi.getCartaPortePackagings).mockRejectedValue(unavailable)
    vi.mocked(shippingSettingsApi.getOrigin).mockResolvedValue({ configured: true, origin: extended })
    vi.mocked(shippingSettingsApi.putOrigin).mockResolvedValue({ configured: true, origin: extended })
    const wrapper = setup(true, true)
    await flushPromises()
    expect(wrapper.text()).toContain('Catálogo de claves no disponible: Skydropx no está conectado.')
    await wrapper.get('input[name="defaultSatProductCode"]').setValue('1012')
    await button(wrapper, 'Guardar')!.trigger('click')
    await flushPromises()
    expect(shippingSettingsApi.putOrigin).not.toHaveBeenCalled()
    expect(wrapper.get('#origin-defaultSatProductCode-message').text()).toBe('La clave de producto SAT tiene 8 dígitos.')
    await wrapper.get('input[name="defaultSatProductCode"]').setValue('10121801')
    await button(wrapper, 'Guardar')!.trigger('click')
    await flushPromises()
    expect(vi.mocked(shippingSettingsApi.putOrigin).mock.calls[0]![1]).toMatchObject({ defaultSatProductCode: '10121801' })
  })

  // Audit S3 (owner production finding): «agregar el selector de mapa en la pestaña “Origen”».
  describe('branch map pin (S3)', () => {
    const pinned: ShippingOrigin = { ...origin, latitude: 19.374212, longitude: -99.177801 }

    it('tapping the map and saving sends latitude and longitude together', async () => {
      vi.mocked(shippingSettingsApi.getOrigin).mockResolvedValue({ configured: true, origin })
      vi.mocked(shippingSettingsApi.putOrigin).mockResolvedValue({ configured: true, origin: { ...origin, latitude: 19.43, longitude: -99.13 } })
      const wrapper = setup()
      await flushPromises()
      expect(wrapper.find('[data-testid="origin-location"]').exists()).toBe(true)
      lastMap!.options.onMapClick!({ lat: 19.43, lng: -99.13 })
      await flushPromises()
      await button(wrapper, 'Guardar')!.trigger('click')
      await flushPromises()
      expect(shippingSettingsApi.putOrigin).toHaveBeenCalledWith('t-1', expect.objectContaining({ latitude: 19.43, longitude: -99.13 }))
    })

    it('the saved pin shows on the map and «Quitar pin» sends both as null', async () => {
      vi.mocked(shippingSettingsApi.getOrigin).mockResolvedValue({ configured: true, origin: pinned })
      vi.mocked(shippingSettingsApi.putOrigin).mockResolvedValue({ configured: true, origin: { ...pinned, latitude: null, longitude: null } })
      const wrapper = setup()
      await flushPromises()
      expect(lastMap!.marker).toEqual({ lat: 19.374212, lng: -99.177801 })
      await wrapper.get('[data-testid="address-map-clear-pin"]').trigger('click')
      await button(wrapper, 'Guardar')!.trigger('click')
      await flushPromises()
      expect(shippingSettingsApi.putOrigin).toHaveBeenCalledWith('t-1', expect.objectContaining({ latitude: null, longitude: null }))
    })

    it('an address-only edit keeps the pin by omitting both keys', async () => {
      vi.mocked(shippingSettingsApi.getOrigin).mockResolvedValue({ configured: true, origin: pinned })
      vi.mocked(shippingSettingsApi.putOrigin).mockResolvedValue({ configured: true, origin: pinned })
      const wrapper = setup()
      await flushPromises()
      await wrapper.get('input[name="state"]').setValue('CDMX')
      await button(wrapper, 'Guardar')!.trigger('click')
      await flushPromises()
      const body = vi.mocked(shippingSettingsApi.putOrigin).mock.calls[0]![1]
      expect(body).not.toHaveProperty('latitude')
      expect(body).not.toHaveProperty('longitude')
    })

    it('moving only the pin counts as a change, so «Guardar» is available', async () => {
      vi.mocked(shippingSettingsApi.getOrigin).mockResolvedValue({ configured: true, origin: pinned })
      vi.mocked(shippingSettingsApi.putOrigin).mockResolvedValue({ configured: true, origin: pinned })
      const wrapper = setup()
      await flushPromises()
      lastMap!.options.onMarkerDrag!({ lat: 19.38, lng: -99.18 })
      await flushPromises()
      await button(wrapper, 'Guardar')!.trigger('click')
      await flushPromises()
      expect(shippingSettingsApi.putOrigin).toHaveBeenCalledWith('t-1', expect.objectContaining({ latitude: 19.38, longitude: -99.18 }))
    })

    it('a reader sees the saved pin on a read-only map, without «Quitar pin»', async () => {
      vi.mocked(shippingSettingsApi.getOrigin).mockResolvedValue({ configured: true, origin: pinned })
      const wrapper = setup(false)
      await flushPromises()
      expect(wrapper.find('[data-testid="origin-location"]').exists()).toBe(true)
      expect(lastMap!.marker).toEqual({ lat: 19.374212, lng: -99.177801 })
      expect(lastMap!.options.draggableMarker).toBe(false)
      expect(wrapper.find('[data-testid="address-map-clear-pin"]').exists()).toBe(false)
    })
  })
})
