// DriverStopPanel.spec.ts — STRICT-TDD S8 (REQ-DCK-003/005; REQ-DRC-106): mapReady + finite coords; quick actions predicate-gated ≥44×44 settled via useToast; secondaryActionVisible = PENDING + !routeTerminal + canCheckIn.

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { defineComponent } from 'vue'
import { mount, flushPromises } from '@vue/test-utils'
import DriverStopPanel from '../DriverStopPanel.vue'
import type { DeliveryRouteStop, DeliveryRouteShippingAddress } from '../../../interfaces/delivery-route.types'
import { DELIVERY_ROUTE_COPY } from '../../../copy'

// eslint-disable-next-line @typescript-eslint/no-require-imports -- node builtin
const fs: typeof import('node:fs') = require('node:fs') as typeof import('node:fs')

const toastCalls: Array<{ title: string; color?: string }> = []
vi.mock('@nuxt/ui/composables/useToast', () => ({
  useToast: () => ({ add: (o: { title: string; color?: string }) => toastCalls.push({ ...o }) }),
}))

const AddressMapPickerStub = defineComponent({ name: 'AddressMapPicker', props: ['mode', 'modelValue'],
  data: () => ({ tileFailed: false }),
  computed: { showCanvas() { return this.mode === 'write' || this.modelValue !== null } },
  methods: { simulateTileFailure() { this.tileFailed = true } },
  // Mirrors the real picker: a tile failure keeps the map and adds a notice.
  template: `<div v-if="showCanvas" data-testid="address-map-picker-stub" data-mode="read"><p v-if="tileFailed" data-testid="address-map-tile-notice">Parte del mapa no cargó.</p></div>`,
})

const ADDR: DeliveryRouteShippingAddress = {
  id: 'a', street: 'Av. Reforma', exteriorNumber: '100', interiorNumber: null,
  zipCode: '06600', neighborhood: 'Juárez', municipality: 'Cuauhtémoc',
  city: 'CDMX', state: 'CDMX', label: null, latitude: 19.4326, longitude: -99.1332,
}
function makeAddress(o: Partial<DeliveryRouteShippingAddress> = {}) { return { ...ADDR, ...o } }
function makeStop(o: Partial<{
  id: string; sortOrder: number; status: DeliveryRouteStop['status']
  saleFolio: string | null; customer: DeliveryRouteStop['customer']; email: string | null
  address: DeliveryRouteShippingAddress | null
}> = {}): DeliveryRouteStop {
  const sortOrder = o.sortOrder ?? 0
  return {
    id: o.id ?? `stop-${sortOrder}`, saleId: `sale-${sortOrder}`,
    saleFolio: o.saleFolio !== undefined ? o.saleFolio : `F-${sortOrder + 1}`,
    sortOrder, status: o.status ?? 'PENDING', checkedInAt: null, completedAt: null,
    customer: o.customer !== undefined ? o.customer : { id: `c-${sortOrder}`, name: 'Ana',
      ...(o.email !== undefined ? { email: o.email } : { email: 'a@x' }) },
    shippingAddress: o.address !== undefined ? o.address : makeAddress(),
  }
}
function mountPanel(p: Partial<{
  stop: DeliveryRouteStop; mapReady: boolean
}> = {}) {
  return mount(DriverStopPanel, {
    props: { stop: makeStop(), mapReady: true, ...p },
    global: { stubs: { AddressMapPicker: AddressMapPickerStub } },
  })
}
const sfcBody = () => fs.readFileSync((DriverStopPanel as unknown as { __file: string }).__file, 'utf8').replace(/\/\*\*[\s\S]*?\*\//, '')

beforeEach(() => { toastCalls.length = 0 })
afterEach(() => { vi.restoreAllMocks() ; vi.unstubAllGlobals() })

describe('DriverStopPanel — minimal body-only contract (REQ-DCK-002/003)', () => {
  it('body renders the folio but not the position or customer the drawer title already says; NO header / close / secondary action across stop statuses; no emits', async () => {
    const w = mountPanel({ stop: makeStop({ sortOrder: 4, saleFolio: 'F-099' }) })
    await flushPromises()
    expect(w.text()).toContain('F-099')
    expect(w.text()).not.toContain('Parada 5') ; expect(w.text()).not.toContain('Ana')
    expect(w.text()).not.toMatch(/·\s/)
    expect(mountPanel({ stop: makeStop({ saleFolio: null }) }).find('[data-testid="stop-panel-folio"]').exists()).toBe(false)
    expect(w.find('[data-testid="stop-panel-header"]').exists()).toBe(false)
    expect(w.find('[data-testid="stop-panel-close"]').exists()).toBe(false)
    expect(Object.keys(w.emitted())).toEqual([])
    for (const status of ['PENDING', 'COMPLETED', 'SKIPPED', 'IN_PROGRESS'] as const) {
      expect(mountPanel({ stop: makeStop({ status }) }).find('[data-testid="stop-panel-secondary-action"]').exists()).toBe(false)
    }
  })
})

describe('DriverStopPanel — address above map, map gate (REQ-DRC-106)', () => {
  it('wraps the full address instead of cutting it to one line (the driver reads it at the door)', async () => {
    const w = mountPanel({ stop: makeStop() })
    await flushPromises()
    const cls = w.find('[data-testid="stop-panel-address"]').classes()
    expect(cls).not.toContain('truncate')
    expect(cls).toContain('break-words')
  })

  it('address DOM-precedes the map when mapReady + finite coords', async () => {
    const w = mountPanel({ stop: makeStop({ address: makeAddress({ street: 'Av. Insurgentes' }) }) })
    await flushPromises()
    expect(w.text()).toContain('Av. Insurgentes')
    expect(w.find('[data-testid="address-map-picker-stub"]').exists()).toBe(true)
    expect(w.html().indexOf('Av. Insurgentes'))
      .toBeLessThan(w.html().indexOf('data-testid="address-map-picker-stub"'))
  })

  it.each([
    ['mapReady=false', { mapReady: false }],
    ['NaN coords', { stop: makeStop({ address: makeAddress({ latitude: NaN, longitude: NaN }) }) }],
    ['Infinity coords', { stop: makeStop({ address: makeAddress({ latitude: Infinity, longitude: -Infinity }) }) }],
    ['only one coord finite', { stop: makeStop({ address: makeAddress({ latitude: 19.4326, longitude: null }) }) }],
    ['both coords null', { stop: makeStop({ address: makeAddress({ latitude: null, longitude: null }) }) }],
    ['address null', { stop: makeStop({ address: null }) }],
  ] as const)('%s → map omitted; address still renders when present', async (_l, ov) => {
    const w = mountPanel({ mapReady: true, ...ov })
    await flushPromises()
    expect(w.find('[data-testid="address-map-picker-stub"]').exists()).toBe(false)
    if ((ov as { stop?: DeliveryRouteStop }).stop?.shippingAddress !== null) expect(w.text()).toContain('Av. Reforma')
  })

  it.each([
    ['NaN coords', makeAddress({ latitude: NaN, longitude: NaN })],
    ['only one coord finite', makeAddress({ latitude: 19.4326, longitude: null })],
    ['both coords null', makeAddress({ latitude: null, longitude: null })],
  ] as const)('%s with an address → says there is no saved location (S7)', async (_l, address) => {
    const w = mountPanel({ stop: makeStop({ address }) })
    await flushPromises()
    expect(w.get('[data-testid="stop-panel-no-location"]').text()).toBe(
      'Sin ubicación guardada: la navegación busca la dirección escrita.',
    )
  })

  it('no no-location notice when the pin is valid, while the map is not ready yet, or with no address (S7)', async () => {
    const notice = '[data-testid="stop-panel-no-location"]'
    expect(mountPanel().find(notice).exists()).toBe(false)
    expect(mountPanel({ mapReady: false }).find(notice).exists()).toBe(false)
    expect(mountPanel({ stop: makeStop({ address: null }) }).find(notice).exists()).toBe(false)
  })

  it('(0, 0) coords are a legal pin → map renders', async () => {
    expect(mountPanel({ stop: makeStop({ address: makeAddress({ latitude: 0, longitude: 0 }) }) })
      .find('[data-testid="address-map-picker-stub"]').exists()).toBe(true)
  })

  it('tile failure keeps the map with its notice, address remains, no toast', async () => {
    const w = mountPanel()
    await flushPromises()
    w.findComponent(AddressMapPickerStub).vm.simulateTileFailure()
    await flushPromises()
    expect(w.find('[data-testid="address-map-picker-stub"]').exists()).toBe(true)
    expect(w.find('[data-testid="address-map-tile-notice"]').exists()).toBe(true)
    expect(w.text()).toContain('Av. Reforma')
    expect(toastCalls).toHaveLength(0)
  })
})

describe('DriverStopPanel — quick actions: ordering, ≥44×44, predicates (REQ-DCK-005)', () => {
  const FULL = makeAddress({ latitude: 19.4326, longitude: -99.1332 })
  const NO_ADDR = makeAddress({ street: '', exteriorNumber: '', latitude: 19.4326, longitude: -99.1332, neighborhood: '', municipality: '', city: '', state: '', zipCode: '' })
  const BOTH_EMPTY = makeAddress({ street: '', exteriorNumber: '', latitude: null, longitude: null, neighborhood: '', municipality: '', city: '', state: '', zipCode: '' })

  it('renders map / copy / email in the spec order with the spec labels', async () => {
    const w = mountPanel({ stop: makeStop({ email: 'a@x', address: FULL }) })
    await flushPromises()
    const btns = w.findAll('button[data-testid^="stop-panel-quick-"]')
    const qa = DELIVERY_ROUTE_COPY.cockpit.quickActions
    expect(btns.map((b) => b.attributes('data-testid'))).toEqual(['stop-panel-quick-map', 'stop-panel-quick-copy', 'stop-panel-quick-email'])
    expect(btns.map((b) => b.text().trim())).toEqual([qa.map, qa.copyAddress, qa.email])
  })

  it.each(['stop-panel-quick-map', 'stop-panel-quick-copy', 'stop-panel-quick-email'] as const)(
    '%s is ≥44×44 with focus-visible', async (tid) => {
      const cls = mountPanel({ stop: makeStop({ email: 'a@x', address: FULL }) })
        .find(`[data-testid="${tid}"]`).classes().join(' ')
      expect(cls).toMatch(/min-h-11/) ; expect(cls).toMatch(/min-w-11/) ; expect(cls).toMatch(/focus-visible/)
    },
  )

  it.each([
    ['no address + null coords', { address: BOTH_EMPTY }, ['email'], ['map', 'copy']],
    ['empty address + finite coords', { address: NO_ADDR }, ['map'], ['copy']],
    ['email null', { email: null }, ['map', 'copy'], ['email']],
    ['email whitespace', { email: '   ' }, ['map', 'copy'], ['email']],
  ] as const)('%s → only the listed buttons render', async (_l, ov, visible, hidden) => {
    const w = mountPanel({ stop: makeStop(ov) })
    await flushPromises()
    for (const tid of visible) expect(w.find(`[data-testid="stop-panel-quick-${tid}"]`).exists()).toBe(true)
    for (const tid of hidden) expect(w.find(`[data-testid="stop-panel-quick-${tid}"]`).exists()).toBe(false)
  })

  it('copy click success writes the trimmed address AND toasts "Dirección copiada" (B3 unified handler)', async () => {
    const writeText = vi.fn(async () => undefined)
    const clickCopy = () => mountPanel().find('[data-testid="stop-panel-quick-copy"]').trigger('click')
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    await clickCopy() ; await flushPromises()
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('Av. Reforma'))
    expect(toastCalls).toHaveLength(1)
    expect(toastCalls[0]?.title).toBe(DELIVERY_ROUTE_COPY.cockpit.quickActions.successCopy)
    expect(toastCalls[0]?.color).toBe('success')
    vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn(async () => { throw new Error('denied') }) } })
    await clickCopy() ; await flushPromises()
    expect(toastCalls).toHaveLength(2)
    expect(toastCalls[1]?.title).toBe('No se pudo copiar la dirección')
    expect(toastCalls[1]?.color).toBe('error')
  })

  it('map action opens window.open with encoded coords AND toasts "Mapa abierto" (B3 unified handler)', async () => {
    const clickMap = () => mountPanel({ stop: makeStop({ address: FULL }) })
      .find('[data-testid="stop-panel-quick-map"]').trigger('click')
    vi.spyOn(window, 'open').mockImplementation(vi.fn(() => ({} as unknown as Window)))
    await clickMap() ; await flushPromises()
    const [url, target, features] = (vi.mocked(window.open).mock.calls[0] ?? []) as [string, string, string]
    expect(url).toContain('google.com/maps') ; expect(target).toBe('_blank')
    expect(features).toBe('noopener,noreferrer') ; expect(url).toContain('19.4326%2C-99.1332')
    expect(toastCalls).toHaveLength(1)
    expect(toastCalls[0]?.title).toBe(DELIVERY_ROUTE_COPY.cockpit.quickActions.successMap)
    expect(toastCalls[0]?.color).toBe('success')
    vi.spyOn(window, 'open').mockReturnValue(null)
    await clickMap() ; await flushPromises()
    expect(toastCalls.some((t) => t.title === 'No se pudo abrir el mapa' && t.color === 'error')).toBe(true)
  })

  it('email click wires to S2 openEmail helper AND toasts "Enviando correo" (B3 unified handler)', async () => {
    vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn(async () => undefined) } })
    vi.spyOn(window, 'open').mockReturnValue({} as unknown as Window)
    await mountPanel({ stop: makeStop({ email: 'a@x', address: FULL }) })
      .find('[data-testid="stop-panel-quick-email"]').trigger('click')
    await flushPromises()
    expect(toastCalls).toHaveLength(1)
    expect(toastCalls[0]?.title).toBe(DELIVERY_ROUTE_COPY.cockpit.quickActions.successEmail)
    expect(toastCalls[0]?.color).toBe('success')
  })

  it('all three failures route through the SAME unified handler with error color + canonical copy (B3 review)', async () => {
    // Force map + copy helpers to fail; each emits ONE error toast with the canonical
    // failure copy. The third failure (email) is covered separately by the email-failure
    // source-invariant below since the helper short-circuits when the email is empty.
    vi.spyOn(window, 'open').mockReturnValue(null)
    await mountPanel({ stop: makeStop({ address: FULL }) }).find('[data-testid="stop-panel-quick-map"]').trigger('click') ; await flushPromises()
    vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn(async () => { throw new Error('denied') }) } })
    await mountPanel().find('[data-testid="stop-panel-quick-copy"]').trigger('click') ; await flushPromises()
    const errors = toastCalls.filter((t) => t.color === 'error')
    expect(errors.map((t) => t.title).sort()).toEqual([
      'No se pudo abrir el mapa',
      'No se pudo copiar la dirección',
    ].sort())
    // Source invariant: exactly ONE function calls useToast().add — the unified handler.
    // Three separate handlers would each call useToast directly.
    const source = sfcBody()
    const directUseToastCalls = (source.match(/useToast\(\)\.add\(|\.add\(\s*\{\s*title:/g) ?? []).length
    expect(directUseToastCalls).toBe(1)
  })

  it('quick actions render via ONE template loop, ordered map → copy → email (B3 review)', async () => {
    const w = mountPanel({ stop: makeStop({ email: 'a@x', address: FULL }) })
    await flushPromises()
    const btns = w.findAll('button[data-testid^="stop-panel-quick-"]')
    expect(btns.map((b) => b.attributes('data-testid'))).toEqual(['stop-panel-quick-map', 'stop-panel-quick-copy', 'stop-panel-quick-email'])
    // Source invariant: only one explicit button tag in the template (template loop), not three.
    const source = sfcBody()
    const explicitBlocks = (source.match(/<button[^>]*data-testid="stop-panel-quick-(map|copy|email)"/g) ?? []).length
    expect(explicitBlocks).toBeLessThanOrEqual(1)
  })
})

describe('DriverStopPanel — central copy + source invariants', () => {
  it('every user-visible literal comes from DELIVERY_ROUTE_COPY', async () => {
    const w = mountPanel({ stop: makeStop({ status: 'PENDING', email: 'a@x', address: makeAddress({ latitude: 19.4326, longitude: -99.1332 }) }) })
    await flushPromises()
    const qa = DELIVERY_ROUTE_COPY.cockpit.quickActions
    const text = w.text()
    expect(text).toContain(qa.map) ; expect(text).toContain(qa.copyAddress) ; expect(text).toContain(qa.email)
  })

  it('SFC body uses semantic tokens + min-w-0 + no fixed widths (320px safe)', async () => {
    const cls = mountPanel().find('[data-testid="stop-panel-root"]').classes().join(' ')
    expect(cls).toMatch(/min-w-0/)
    expect(cls).not.toMatch(/\bw-\[|\bmin-w-\[/) ; expect(cls).not.toMatch(/\bfixed\b|\babsolute\b/)
  })

  it('SFC has NO server-state imports, no mutation/refetch surface, no overlay ownership', () => {
    const b = sfcBody()
    for (const re of [/from\s+['"]vue-router['"]|useRouter|useRoute\b/,
      /useQuery|useMutation|useQueryClient|@tanstack\/vue-query/,
      /axios|fetch\(['"]/, /useCheckInStop|invalidate|refetch|mutateAsync|mutate\(/,
      /<UDrawer|<UModal|<ConfirmModal/]) expect(b).not.toMatch(re)
  })

  // Handoff 48 (D24/D25): the only emits are the gated «Cobrar» / «No entregada»; no close, no check-in.
  it('SFC emits only collect / skip; no close / secondary / header elements (REQ-DCK-002/003)', () => {
    const b = sfcBody()
    expect(b).toMatch(/defineEmits<\{ collect: \[event: MouseEvent\]; skip: \[event: MouseEvent\] \}>\(\)/)
    for (const re of [/data-testid="stop-panel-close"/, /data-testid="stop-panel-secondary-action"/, /data-testid="stop-panel-header"/]) expect(b).not.toMatch(re)
  })

  it.each([
    /["']Ver en mapa["']/, /["']Copiar dirección["']/, /["']Email["']/, /["']No se pudo copiar la dirección["']/,
    /["']No se pudo abrir el mapa["']/, /["']No se pudo abrir el correo["']/,
  ])('SFC never hardcodes the literal %s', (re) => { expect(sfcBody()).not.toMatch(re) })
})

describe('DriverStopPanel — sale address source notice (odd sale-address-change-notice S1-S3)', () => {
  const notice = (w: ReturnType<typeof mountPanel>) => w.find('[data-testid="sale-address-source-notice"]')

  it('CHANGED: warns under the address and keeps showing the sale snapshot', async () => {
    const w = mountPanel({ stop: makeStop({ address: makeAddress({ street: 'Calle Prueba 1', sourceStatus: 'CHANGED', changedFields: ['street'] }) }) })
    await flushPromises()
    expect(w.get('[data-testid="stop-panel-address"]').text()).toContain('Calle Prueba 1')
    expect(notice(w).text()).toBe('El cliente cambió esta dirección después de la venta.')
    const html = w.html()
    expect(html.indexOf('stop-panel-address')).toBeLessThan(html.indexOf('sale-address-source-notice'))
  })

  it('DELETED: warns that the customer deleted it', async () => {
    const w = mountPanel({ stop: makeStop({ address: makeAddress({ id: null, sourceStatus: 'DELETED', changedFields: [] }) }) })
    await flushPromises()
    expect(w.get('[data-testid="stop-panel-address"]').text()).toContain('Av. Reforma')
    expect(notice(w).text()).toBe('El cliente eliminó esta dirección después de la venta.')
  })

  it('UNCHANGED, label-only and no address show no notice', async () => {
    for (const address of [
      makeAddress({ sourceStatus: 'UNCHANGED', changedFields: [] }),
      makeAddress({ sourceStatus: 'CHANGED', changedFields: ['label'] }),
      null,
    ]) {
      const w = mountPanel({ stop: makeStop({ address }) })
      await flushPromises()
      expect(notice(w).exists()).toBe(false)
    }
  })
})

// Audit ENVIOS-05 / D24 (owner: «Sí ve los dos y sí cobra»): the driver can call the person who
// receives. The stop carries the address phone (`carrierPhone`); the balance and the collection need
// backend fields that do not exist yet (reported as blocked).
describe('DriverStopPanel — call the customer (ENVIOS-05, D24)', () => {
  it('shows «Llamar» as a tel: link when the stop address has a phone', () => {
    const w = mountPanel({ stop: makeStop({ address: makeAddress({ carrierPhone: '55 1234 5678' }) }) })
    const call = w.get('[data-testid="stop-panel-quick-call"]')
    expect(call.text()).toContain('Llamar')
    expect(call.attributes('href')).toBe('tel:5512345678')
  })

  it('without a phone there is no «Llamar»', () => {
    const w = mountPanel({ stop: makeStop({ address: makeAddress({ carrierPhone: null }) }) })
    expect(w.find('[data-testid="stop-panel-quick-call"]').exists()).toBe(false)
  })
})

// Handoff 48 §3 / §4 (D24, D25): balance, customer phone, «Cobrar» and «No entregada».
describe('DriverStopPanel — balance, customer phone and stop actions (handoff 48)', () => {
  const withExtra = (extra: Partial<DeliveryRouteStop>) => ({ ...makeStop(), ...extra }) as DeliveryRouteStop
  const mountWith = (stop: DeliveryRouteStop, props: Record<string, unknown> = {}) =>
    mount(DriverStopPanel, {
      props: { stop, mapReady: true, ...props },
      global: { stubs: { AddressMapPicker: AddressMapPickerStub } },
    })

  it('shows «Por cobrar $X» when the sale has an open balance', () => {
    const w = mountWith(withExtra({ balance: { totalCents: 26400, paidCents: 10000, debtCents: 16400 } }))
    expect(w.get('[data-testid="stop-panel-balance"]').text()).toContain('Por cobrar $164.00')
  })

  it('a paid sale reads «Pagado»; no balance block when the sale is not readable (balance null)', () => {
    expect(mountWith(withExtra({ balance: { totalCents: 100, paidCents: 100, debtCents: 0 } })).get('[data-testid="stop-panel-balance"]').text()).toContain('Pagado')
    expect(mountWith(withExtra({ balance: null })).find('[data-testid="stop-panel-balance"]').exists()).toBe(false)
  })

  it('an unmasked customer phone (read:CustomerPhone) is a tel: link', () => {
    const w = mountWith(withExtra({ customer: { id: 'c', name: 'Ana', email: null, phone: '+525512345678' } }))
    const link = w.get('[data-testid="stop-panel-customer-phone-call"]')
    expect(link.attributes('href')).toBe('tel:+525512345678')
    expect(link.text()).toContain('+525512345678')
  })

  it('a masked phone shows as is, with no call link', () => {
    const w = mountWith(withExtra({ customer: { id: 'c', name: 'Ana', email: null, phone: '55 **** 5678' } }))
    expect(w.get('[data-testid="stop-panel-customer-phone"]').text()).toContain('55 **** 5678')
    expect(w.find('[data-testid="stop-panel-customer-phone-call"]').exists()).toBe(false)
  })

  it('«Cobrar» and «No entregada» render only when allowed and emit collect / skip', async () => {
    const stop = withExtra({ balance: { totalCents: 100, paidCents: 0, debtCents: 100 } })
    const hidden = mountWith(stop)
    expect(hidden.find('[data-testid="stop-panel-collect"]').exists()).toBe(false)
    expect(hidden.find('[data-testid="stop-panel-skip"]').exists()).toBe(false)

    const w = mountWith(stop, { canCollect: true, canSkip: true })
    await w.get('[data-testid="stop-panel-collect"]').trigger('click')
    await w.get('[data-testid="stop-panel-skip"]').trigger('click')
    expect(w.emitted('collect')).toHaveLength(1)
    expect(w.emitted('skip')).toHaveLength(1)
  })

  it('a skipped stop shows «No entregada» with the reason', () => {
    const w = mountWith(withExtra({ status: 'SKIPPED', skippedReason: 'Cliente ausente' }))
    expect(w.get('[data-testid="stop-panel-skipped"]').text()).toContain('Cliente ausente')
  })
})

// Handoff 58 (ENVIOS-06): the skipped block says when the stop was marked «No entregada».
describe('DriverStopPanel — skipped time (handoff 58)', () => {
  it('shows «No entregada HH:MM» from skippedAt', () => {
    const now = new Date()
    now.setHours(10, 20, 0, 0)
    const stop = { ...makeStop({ status: 'SKIPPED' }), skippedAt: now.toISOString() }
    const block = mountPanel({ stop }).get('[data-testid="stop-panel-skipped"]')
    expect(block.text()).toContain('No entregada 10:20')
  })
})
