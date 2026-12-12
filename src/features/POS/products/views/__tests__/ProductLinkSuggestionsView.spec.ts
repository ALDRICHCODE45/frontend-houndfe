/**
 * linked-products T5 (S1, S2, S5, S6; artboard 06 «Vincular productos existentes»; handoff 75 §6):
 * «Vincular con otras sucursales». Suggestions with the reasons and the confidence in words,
 * exact-only bulk selection, ambiguous branches picked by the person, dryRun → confirmation → real
 * POST, per-group results with «Reintentar», «No son el mismo» with «Deshacer», paging by cursor.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { mountWithUApp } from '@/test/mountWithUApp'
import ProductLinkSuggestionsView from '../ProductLinkSuggestionsView.vue'
import { productLinksApi } from '../../api/product-links.api'
import type { LinkSuggestion, LinkSuggestionCandidate, LinkSuggestionsQuery } from '../../interfaces/product-links.types'

vi.mock('../../api/product-links.api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/product-links.api')>()
  return {
    ...actual,
    productLinksApi: {
      listBranches: vi.fn(),
      suggestions: vi.fn(),
      link: vi.fn(),
      dismiss: vi.fn(),
      undoDismissal: vi.fn(),
      pairVariants: vi.fn(),
    },
  }
})

vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({
    currentTenantId: 'centro',
    currentTenant: { id: 'centro', name: 'Sucursal Centro', slug: 'centro' },
    memberships: [{ tenantId: 'centro' }, { tenantId: 'norte' }, { tenantId: 'sur' }],
    userCan: () => true,
  }),
}))

vi.mock('vue-router', () => ({
  useRouter: () => ({ push: vi.fn() }),
  useRoute: () => ({ path: '/pos/products/vincular', query: {}, params: {} }),
  RouterLink: { props: ['to'], template: '<a><slot /></a>' },
}))

const api = vi.mocked(productLinksApi)

function candidate(over: Partial<LinkSuggestionCandidate>): LinkSuggestionCandidate {
  return {
    tenantId: 'norte', branchName: 'Sucursal Norte', productId: 'n1', productName: 'Arena Ever Clean 9kg', sku: 'EVC-9', barcode: '7501101830152',
    groupId: null, reasons: ['BARCODE', 'SKU'], confidence: 'EXACT', dismissed: null, ...over,
  }
}

function row(id: string, name: string, candidates: LinkSuggestionCandidate[], ambiguousBranches: string[] = []): LinkSuggestion {
  return {
    product: { productId: id, productName: name, sku: 'EVC-9', barcode: null, groupId: null, linkedBranchCount: 0 },
    candidates,
    ambiguousBranches,
  }
}

const arena = row('p1', 'Arena aglutinante Ever Clean 9 kg', [candidate({})])
const collar = row('p2', 'Collar Kong Chico', [candidate({ productId: 'n2', productName: 'Collar Kong talla S', reasons: ['SKU'] })])
const shampoo = row('p3', 'Shampoo de avena', [candidate({ productId: 'n3', productName: 'Shampoo de avena', reasons: ['NAME'], confidence: 'POSSIBLE' })])
const arnes = row(
  'p4',
  'Arnés Ruffwear',
  [
    candidate({ productId: 'n4a', productName: 'Arnés Ruffwear Front Range', reasons: ['BARCODE'] }),
    candidate({ productId: 'n4b', productName: 'Arnés Ruffwear (viejo)', reasons: ['BARCODE_TWIN'] }),
  ],
  ['norte'],
)

function mountView() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return mountWithUApp(ProductLinkSuggestionsView, {
    attachTo: document.body,
    global: { plugins: [[VueQueryPlugin, { queryClient: client }]] },
  })
}

const text = () => document.body.textContent ?? ''
const button = (label: string) =>
  [...document.querySelectorAll<HTMLButtonElement>('button')].find((el) => el.textContent?.replace(/\s+/g, ' ').trim() === label)
const dialogButton = (label: string) =>
  [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find((el) => el.textContent?.replace(/\s+/g, ' ').trim() === label)
const byLabel = (label: string) => document.querySelector<HTMLElement>(`[aria-label="${label}"]`)
const rowEl = (id: string) => document.querySelector<HTMLElement>(`[data-testid="link-row"][data-product="${id}"]`)!
const lastQuery = () => api.suggestions.mock.calls.at(-1)?.[0] as LinkSuggestionsQuery

beforeEach(() => {
  vi.clearAllMocks()
  api.link.mockReset()
  api.listBranches.mockResolvedValue([
    { tenantId: 'norte', name: 'Sucursal Norte', canRead: true, canCreate: true, canEdit: true },
    { tenantId: 'sur', name: 'Sucursal Sur', canRead: true, canCreate: true, canEdit: false },
  ])
  api.suggestions.mockResolvedValue({ items: [arena, collar, shampoo, arnes], nextCursor: null })
})
afterEach(() => {
  document.body.innerHTML = ''
})

describe('ProductLinkSuggestionsView', () => {
  it('explains that linking changes no data and shows each match with its reasons and confidence', async () => {
    mountView()
    await flushPromises()
    expect(text()).toContain('Vincular con otras sucursales')
    expect(text()).toContain('Vincular no cambia ningún dato.')
    const first = rowEl('p1').textContent!
    expect(first).toContain('Arena aglutinante Ever Clean 9 kg')
    expect(first).toContain('Sucursal Norte')
    expect(first).toContain('Mismo código de barras')
    expect(first).toContain('Mismo SKU')
    expect(first).toContain('Exacta')
    expect(rowEl('p3').textContent).toContain('Mismo nombre')
    expect(rowEl('p3').textContent).toContain('Posible')
    // Defaults sent: only exact matches, without dismissed ones.
    expect(lastQuery()).toMatchObject({ includePossible: false, includeDismissed: false, q: '', tenantIds: [] })
  })

  it('«Seleccionar todas las exactas» never takes a POSSIBLE match nor an ambiguous branch', async () => {
    mountView()
    await flushPromises()
    button('Seleccionar todas las exactas')!.click()
    await flushPromises()
    expect(rowEl('p1').querySelector('[aria-label^="Seleccionar"]')!.getAttribute('aria-pressed')).toBe('true')
    expect(rowEl('p2').querySelector('[aria-label^="Seleccionar"]')!.getAttribute('aria-pressed')).toBe('true')
    expect(rowEl('p3').querySelector('[aria-label^="Seleccionar"]')!.getAttribute('aria-pressed')).toBe('false')
    expect(rowEl('p4').querySelector('[aria-label^="Seleccionar"]')!.getAttribute('aria-pressed')).toBe('false')
    expect(text()).toContain('2 seleccionadas')
    expect(button('Vincular 2')).toBeDefined()
  })

  it('an ambiguous branch asks the person to pick one; nothing is picked for them', async () => {
    mountView()
    await flushPromises()
    byLabel('Seleccionar Arnés Ruffwear')!.click()
    await flushPromises()
    expect(byLabel('Seleccionar Arnés Ruffwear')!.getAttribute('aria-pressed')).toBe('false')
    expect(rowEl('p4').textContent).toContain('2 productos de Sucursal Norte coinciden: elige cuál es el mismo.')
    const radios = rowEl('p4').querySelectorAll<HTMLElement>('[role="radio"]')
    expect([...radios].map((radio) => radio.getAttribute('aria-checked'))).toEqual(['false', 'false'])

    radios[1]!.click()
    await flushPromises()
    expect(byLabel('Seleccionar Arnés Ruffwear')!.getAttribute('aria-pressed')).toBe('true')
    expect(radios[1]!.getAttribute('aria-checked')).toBe('true')
    expect(button('Vincular 1')).toBeDefined()
  })

  it('«Vincular N»: dryRun first, confirmation in words, then the real POST and results with «Reintentar» for one group', async () => {
    api.link
      .mockResolvedValueOnce([
        { status: 'WOULD_LINK', groupId: null, merged: false, variantMatches: { matched: [], unmatched: [] } },
        { status: 'WOULD_LINK', groupId: 'g7', merged: false, variantMatches: { matched: [], unmatched: [] } },
      ])
      .mockResolvedValueOnce([
        { status: 'LINKED', groupId: 'g1', merged: false, variantMatches: { matched: [], unmatched: [] } },
        { status: 'FAILED' },
      ])
      .mockResolvedValueOnce([{ status: 'LINKED', groupId: 'g7', merged: false, variantMatches: { matched: [], unmatched: [] } }])
    mountView()
    await flushPromises()
    button('Seleccionar todas las exactas')!.click()
    await flushPromises()
    button('Vincular 2')!.click()
    await flushPromises()

    expect(api.link).toHaveBeenCalledTimes(1)
    expect(api.link).toHaveBeenNthCalledWith(
      1,
      [
        { members: [{ tenantId: 'centro', productId: 'p1' }, { tenantId: 'norte', productId: 'n1' }] },
        { members: [{ tenantId: 'centro', productId: 'p2' }, { tenantId: 'norte', productId: 'n2' }] },
      ],
      { dryRun: true },
    )
    expect(text()).toContain('Se vincularán Sucursal Centro y Sucursal Norte.')
    expect(text()).toContain('Se unirá a un grupo existente con Sucursal Centro y Sucursal Norte.')

    dialogButton('Vincular 2')!.click()
    await flushPromises()
    expect(api.link).toHaveBeenNthCalledWith(2, expect.any(Array), { dryRun: false })
    expect(text()).toContain('Quedaron vinculados Sucursal Centro y Sucursal Norte.')
    expect(text()).toContain('No se pudo vincular. No cambió nada; reintentar es seguro.')

    button('Reintentar')!.click()
    await flushPromises()
    expect(api.link).toHaveBeenNthCalledWith(3, [{ members: [{ tenantId: 'centro', productId: 'p2' }, { tenantId: 'norte', productId: 'n2' }] }], {
      dryRun: false,
    })
  })

  it('a skipped group says why in words and is not sent for real', async () => {
    api.link.mockResolvedValueOnce([{ status: 'SKIPPED', reason: 'NO_PERMISSION', groupId: null }])
    mountView()
    await flushPromises()
    byLabel('Seleccionar Arena aglutinante Ever Clean 9 kg')!.click()
    await flushPromises()
    button('Vincular 1')!.click()
    await flushPromises()
    expect(text()).toContain('No se puede vincular ninguno')
    expect(text()).toContain('Te falta el permiso «Editar productos» en alguna de estas sucursales. No se vinculó.')
    expect(dialogButton('Vincular 0')).toBeUndefined()
    expect(dialogButton('Cerrar')).toBeDefined()
  })

  it('names the variants paired and without a pair before confirming', async () => {
    api.link.mockResolvedValueOnce([
      {
        status: 'WOULD_LINK', groupId: null, merged: false,
        variantMatches: {
          matched: [{ variantLinkKey: null, matchedBy: 'BARCODE', variants: [{ tenantId: 'centro', variantId: 'v1', name: 'Rojo / M' }, { tenantId: 'norte', variantId: 'w1', name: 'Rojo / M' }] }],
          unmatched: [{ tenantId: 'norte', variantId: 'w2', name: 'Azul / L' }],
        },
      },
    ])
    mountView()
    await flushPromises()
    byLabel('Seleccionar Arena aglutinante Ever Clean 9 kg')!.click()
    await flushPromises()
    button('Vincular 1')!.click()
    await flushPromises()
    expect(text()).toContain('1 variante con pareja: por código de barras.')
    expect(text()).toContain('Sin pareja en Sucursal Norte: Azul / L.')
  })

  it('«No son el mismo» saves the pair from this branch and «Deshacer» removes it', async () => {
    api.dismiss.mockResolvedValue([{ status: 'DISMISSED', id: 'd1' }])
    api.undoDismissal.mockResolvedValue()
    mountView()
    await flushPromises()
    byLabel('No son el mismo: Collar Kong talla S de Sucursal Norte')!.click()
    await flushPromises()
    expect(api.dismiss).toHaveBeenCalledWith([{ a: { tenantId: 'centro', productId: 'p2' }, b: { tenantId: 'norte', productId: 'n2' } }])
    expect(rowEl('p2').textContent).toContain('Listo: no volveremos a sugerirlos juntos.')

    button('Deshacer')!.click()
    await flushPromises()
    expect(api.undoDismissal).toHaveBeenCalledWith('d1')
    expect(rowEl('p2').textContent).not.toContain('Listo: no volveremos a sugerirlos juntos.')
  })

  it('a dismissal that is not saved says why', async () => {
    api.dismiss.mockResolvedValue([{ status: 'SKIPPED', reason: 'NO_PERMISSION' }])
    mountView()
    await flushPromises()
    byLabel('No son el mismo: Collar Kong talla S de Sucursal Norte')!.click()
    await flushPromises()
    expect(rowEl('p2').textContent).toContain('Te falta el permiso «Ver productos» en Sucursal Norte. No se guardó.')
  })

  it('«Ver descartados» shows who and when, with «Deshacer»', async () => {
    api.suggestions.mockImplementation(async (query: LinkSuggestionsQuery) => ({
      items: query.includeDismissed
        ? [row('p9', 'Rascador', [candidate({ productId: 'n9', productName: 'Rascador', dismissed: { id: 'd9', byName: 'Laura Méndez', at: '2026-12-10T15:00:00.000Z' } })])]
        : [arena],
      nextCursor: null,
    }))
    api.undoDismissal.mockResolvedValue()
    mountView()
    await flushPromises()
    button('Ver descartados')!.click()
    await flushPromises()
    expect(lastQuery()).toMatchObject({ includeDismissed: true })
    expect(rowEl('p9').textContent).toContain('Descartado por Laura Méndez')
    button('Deshacer')!.click()
    await flushPromises()
    expect(api.undoDismissal).toHaveBeenCalledWith('d9')
  })

  it('filters by name matches and by branch', async () => {
    mountView()
    await flushPromises()
    button('Incluir coincidencias por nombre')!.click()
    await flushPromises()
    expect(lastQuery()).toMatchObject({ includePossible: true })
    button('Sucursal Sur')!.click()
    await flushPromises()
    expect(lastQuery()).toMatchObject({ tenantIds: ['sur'] })
  })

  it('keeps loading pages while there is a cursor («Cargar más»), even after a short page', async () => {
    api.suggestions.mockImplementation(async (query: LinkSuggestionsQuery) =>
      query.cursor ? { items: [collar], nextCursor: null } : { items: [arena], nextCursor: 'c2' },
    )
    mountView()
    await flushPromises()
    expect(document.querySelectorAll('[data-testid="link-row"]')).toHaveLength(1)
    button('Cargar más')!.click()
    await flushPromises()
    expect(lastQuery()).toMatchObject({ cursor: 'c2' })
    expect(document.querySelectorAll('[data-testid="link-row"]')).toHaveLength(2)
    expect(button('Cargar más')).toBeUndefined()
  })

  it('with a search and no result, says it is the search (no-match), not that nothing looks alike', async () => {
    api.suggestions.mockResolvedValue({ items: [], nextCursor: null })
    mountView()
    await flushPromises()
    const search = document.querySelector<HTMLInputElement>('input[aria-label="Buscar productos de esta sucursal"]')!
    search.value = 'collar rojo'
    search.dispatchEvent(new Event('input'))
    await new Promise((resolve) => setTimeout(resolve, 350))
    await flushPromises()
    expect(lastQuery()).toMatchObject({ q: 'collar rojo' })
    expect(text()).toContain('Sin resultados para «collar rojo»')
    expect(text()).not.toContain('No encontramos productos parecidos')
  })

  it('the link confirmation header never shrinks and leaves room for ✕ (390px live audit)', async () => {
    api.link.mockResolvedValueOnce([{ status: 'WOULD_LINK', groupId: null, merged: false, variantMatches: { matched: [], unmatched: [] } }])
    mountView()
    await flushPromises()
    byLabel('Seleccionar Arena aglutinante Ever Clean 9 kg')!.click()
    await flushPromises()
    button('Vincular 1')!.click()
    await flushPromises()
    const header = document.querySelector<HTMLElement>('[role="dialog"] [data-slot="header"]')!
    expect(header.className).toContain('shrink-0')
    expect(header.className).toContain('pe-14')
  })

  it('an empty page with a cursor keeps going instead of saying there is nothing', async () => {
    api.suggestions.mockImplementation(async (query: LinkSuggestionsQuery) =>
      query.cursor ? { items: [collar], nextCursor: null } : { items: [], nextCursor: 'c2' },
    )
    mountView()
    await flushPromises()
    await flushPromises()
    expect(document.querySelectorAll('[data-testid="link-row"]')).toHaveLength(1)
    expect(text()).not.toContain('No encontramos productos parecidos')
  })
})
