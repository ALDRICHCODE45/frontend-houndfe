/**
 * EditorialWorkspace — D34 (PRODUCTOS-03) the editor says whether the store shows the published
 * sheet, from the branch switch «Mostrar solo productos con ficha publicada»; PRODUCTOS-04
 * «Publicar» asks for confirmation and says what will change in the store.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { reactive } from 'vue'
import EditorialWorkspace from '../EditorialWorkspace.vue'
import HfSectionNav from '@/core/shared/components/form/HfSectionNav.vue'
import { useConfirm } from '@/core/shared/composables/useConfirm'
import type { EditorialContractDocument } from '../../../interfaces/editorial-contract-document.types'
import type { EditorialContractVocabulary } from '../../../interfaces/editorial-contract-vocabulary.types'
import type { EditorialContractState } from '../../../interfaces/editorial-contract-response.types'
import { document as emptyDocument, publish, R, read, state, success, update, vocabularyEnvelope } from '../../../__tests__/editorial-contract-fixtures'

if (!Element.prototype.scrollIntoView) Element.prototype.scrollIntoView = () => {}
const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn() }))
vi.mock('@/core/shared/api/http', () => ({ http }))
vi.stubGlobal('useToast', () => ({ add: vi.fn() }))
const auth = reactive({ isAuthenticated: true, authPhase: 'authenticated', user: { id: 'u' }, currentTenant: { id: 't' }, currentTenantId: 't',
  permissionsLoaded: true, permissionCodes: [] as string[] })
vi.mock('@/features/auth/stores/useAuthStore', () => ({ useAuthStore: () => auth }))

const vocabulary = (): EditorialContractVocabulary => ({
  semanticsVersion: 'editorial-production-1',
  families: [{ id: 'food', code: 'food', label: 'Alimento', bindings: [] }],
  definitions: [],
})
const doc = (): EditorialContractDocument => ({ ...emptyDocument(), commercialTitle: 'Croqueta', familyCode: 'food' })
const readiness = { ready: true, cycle: 2, draftRevision: 3, vocabularyRevision: R, items: [], bySection: {} }
const ok = (data: unknown) => ({ status: 200, data, headers: { 'Editorial-Contract-Version': '2', 'Editorial-Vocabulary-Revision': R } })
const catalogSettings = (requires: boolean) => ({
  tenantId: 't', catalogPublished: true, catalogRequiresPublishedEditorial: requires, effectivePublication: true,
  priceContexts: [], stockPresentationDefault: { mode: 'SYSTEM_STATUS', customQuantity: null }, warnings: [], updatedAt: '2026-12-05T00:00:00.000Z',
})

let snapshot: EditorialContractState
let requires: boolean | 'fail'
function serve() {
  http.get.mockImplementation((url: string) => {
    if (url.endsWith('/catalog-settings')) return requires === 'fail' ? Promise.reject(new Error('boom')) : Promise.resolve({ data: catalogSettings(requires) })
    if (url.includes('vocabulary')) return Promise.resolve({ ...success(), data: vocabularyEnvelope(vocabulary()) })
    if (url.endsWith('/context')) return Promise.resolve({ status: 200, data: { variants: [] } })
    if (url.endsWith('/draft/readiness')) return Promise.resolve(ok(readiness))
    return Promise.resolve(success(snapshot))
  })
}
let wrapper: VueWrapper
const render = async () => {
  wrapper = mount(EditorialWorkspace, { attachTo: document.body, props: { productId: 'p1', embedded: true } })
  await flushPromises()
}
const notice = () => wrapper.get('[data-testid="store-visibility"]')
const settingsReads = () => http.get.mock.calls.filter(([url]) => String(url).endsWith('/catalog-settings'))

beforeEach(() => {
  vi.resetAllMocks()
  auth.permissionCodes = [read, update, publish, 'read:TenantCatalogSettings']
  snapshot = state(doc())
  requires = false
  serve()
})
afterEach(() => { useConfirm().cancelAll(); wrapper?.unmount(); document.body.innerHTML = '' })

describe('EditorialWorkspace — is the sheet visible in the store?', () => {
  it('switch off: says the store keeps showing the product data, and how to change it', async () => {
    await render()
    expect(settingsReads()[0]![0]).toBe('/tenants/t/catalog-settings')
    expect(notice().attributes('data-tone')).toBe('warning')
    expect(notice().text()).toContain('La tienda en línea no muestra esta ficha')
    expect(notice().text()).toContain('«Mostrar solo productos con ficha publicada»')
  })

  it('switch on with a published version: says the store shows it', async () => {
    requires = true
    snapshot = { ...state(doc()), published: { revision: 1, document: doc() } }
    await render()
    expect(notice().attributes('data-tone')).toBe('success')
    expect(notice().text()).toContain('La tienda en línea muestra la versión publicada de esta ficha.')
  })

  it('switch on and never published: the product is out of the store', async () => {
    requires = true
    await render()
    expect(notice().text()).toBe('Este producto no aparece en la tienda en línea hasta que publiques su ficha.')
  })

  it('without permission to read the catalog settings: says what it depends on, with no request', async () => {
    auth.permissionCodes = [read, update, publish]
    await render()
    expect(settingsReads()).toHaveLength(0)
    expect(notice().attributes('data-tone')).toBe('neutral')
    expect(notice().text()).toContain('solo si la sucursal tiene encendido')
  })

  it('a failed read of the settings is the unknown case, never «visible»', async () => {
    requires = 'fail'
    await render()
    expect(notice().attributes('data-tone')).toBe('neutral')
  })
})

describe('EditorialWorkspace — «Publicar» asks first', () => {
  it('asks to confirm, says what changes in the store, and publishes only after «Publicar»', async () => {
    await render()
    http.post.mockResolvedValue(success({ cycle: 2, draft: null, published: { revision: 1, document: doc() } }))
    await wrapper.get('[data-testid="publish"]').trigger('click')
    await flushPromises()
    const { pending, settle } = useConfirm()
    expect(pending.value?.options).toMatchObject({
      title: '¿Publicar esta ficha?',
      confirmLabel: 'Publicar',
      description: 'La tienda en línea seguirá mostrando el nombre y la descripción del producto: esta ficha se verá cuando se encienda «Mostrar solo productos con ficha publicada» en Configuración › Tienda en línea.',
    })
    expect(http.post).not.toHaveBeenCalled()
    settle(true)
    await flushPromises()
    expect(http.post).toHaveBeenCalledTimes(1)
  })

  it('cancelling the confirmation publishes nothing', async () => {
    await render()
    await wrapper.get('[data-testid="publish"]').trigger('click')
    await flushPromises()
    useConfirm().settle(false)
    await flushPromises()
    expect(http.post).not.toHaveBeenCalled()
  })
})

// PRODUCTOS-05: the index never reads «Completo» on a card that still lacks what publishing needs.
describe('EditorialWorkspace — section index', () => {
  const navCounts = () => Object.fromEntries(wrapper.getComponent(HfSectionNav).props('sections').map(section => [section.label, section.missing]))

  it('marks «Presentación» while the family is missing and «Título y descripción» while the title is blank', async () => {
    snapshot = state({ ...emptyDocument(), commercialTitle: '   ', familyCode: null })
    await render()
    expect(navCounts()).toMatchObject({ Presentación: 1, 'Título y descripción': 1 })
  })

  it('reads them complete once the family and the title are there', async () => {
    await render()
    expect(navCounts()).toMatchObject({ Presentación: 0, 'Título y descripción': 0 })
  })
})
