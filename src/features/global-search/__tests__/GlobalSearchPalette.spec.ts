import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { defineComponent, h, nextTick, ref } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import UApp from '@nuxt/ui/runtime/components/App.vue'
import { appLocale } from '@/core/shared/utils/app-locale'
import GlobalSearchPalette from '../components/GlobalSearchPalette.vue'
import type { GlobalSearchRemoteSource } from '../remote/remote.types'

/**
 * ODD global-search T3a (S2 (7)): the palette's accessible structure — dialog
 * named through appLocale, combobox + listbox with aria-activedescendant,
 * groups, live count, highlight, footer key hints and focus return.
 */

const held = vi.hoisted(() => ({ tuples: [] as Array<[string, string]> }))
vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({
    isSuperAdmin: false,
    userCan: (a: string, s: string) => held.tuples.some(([ha, hs]) => ha === a && hs === s),
  }),
}))

if (!Element.prototype.scrollIntoView) Element.prototype.scrollIntoView = () => {}

const open = ref(false)
let wrapper: VueWrapper | null = null

function mountPalette(props: Record<string, unknown> = {}) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/:p(.*)*', component: { template: '<div />' } }],
  })
  const Host = defineComponent({
    setup: () => () =>
      h(UApp, { locale: appLocale, toaster: null }, {
        default: () =>
          h(GlobalSearchPalette, {
            open: open.value,
            'onUpdate:open': (v: boolean) => (open.value = v),
            branches: [],
            currentBranchName: 'Sucursal Centro',
            switchBranch: vi.fn(),
            toggleColorMode: vi.fn(),
            ...props,
          }),
      }),
  })
  wrapper = mount(Host, { attachTo: document.body, global: { plugins: [router] } })
  return wrapper
}

async function openPalette(props: Record<string, unknown> = {}) {
  mountPalette(props)
  open.value = true
  await flushPromises()
  await nextTick()
}

const $ = <T extends Element = HTMLElement>(sel: string) => document.body.querySelector<T>(sel)
const $$ = (sel: string) => Array.from(document.body.querySelectorAll<HTMLElement>(sel))
const input = () => $<HTMLInputElement>('input[role="combobox"]')!

async function type(text: string) {
  input().value = text
  input().dispatchEvent(new Event('input'))
  await flushPromises()
}

async function press(key: string, init: KeyboardEventInit = {}) {
  input().dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }))
  await flushPromises()
}

beforeEach(() => {
  held.tuples = [
    ['read', 'Sale'],
    ['read', 'CashRegister'],
    ['create', 'CashSession'],
  ]
  open.value = false
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  document.body.innerHTML = ''
})

describe('GlobalSearchPalette — accessible structure', () => {
  it('is a modal dialog named in Spanish through appLocale', async () => {
    await openPalette()
    const dialog = $('[role="dialog"]')!
    expect(dialog).not.toBeNull()
    const labelId = dialog.getAttribute('aria-labelledby')!
    expect(document.getElementById(labelId)?.textContent?.trim()).toBe('Buscar en el sistema')
  })

  it('has a labelled combobox that controls one listbox and points at the active option', async () => {
    await openPalette()
    const field = input()
    expect(field.getAttribute('aria-expanded')).toBe('true')
    expect(field.getAttribute('aria-autocomplete')).toBe('list')
    expect(field.getAttribute('aria-label')).toBeTruthy()
    const listbox = document.getElementById(field.getAttribute('aria-controls')!)!
    expect(listbox.getAttribute('role')).toBe('listbox')
    const activeId = field.getAttribute('aria-activedescendant')!
    const active = document.getElementById(activeId)!
    expect(active.getAttribute('role')).toBe('option')
    expect(active.getAttribute('aria-selected')).toBe('true')
    expect($$('[role="option"][aria-selected="true"]')).toHaveLength(1)
  })

  it('moves aria-activedescendant with ↓', async () => {
    await openPalette()
    const first = input().getAttribute('aria-activedescendant')
    await press('ArrowDown')
    const second = input().getAttribute('aria-activedescendant')
    expect(second).not.toBe(first)
    expect(document.getElementById(second!)?.getAttribute('aria-selected')).toBe('true')
  })

  it('labels each group by its visible header', async () => {
    await openPalette()
    const groups = $$('[role="listbox"] [role="group"]')
    expect(groups.length).toBeGreaterThan(0)
    const labels = groups.map((g) => document.getElementById(g.getAttribute('aria-labelledby')!)?.textContent?.trim())
    expect(labels).toEqual(['Acciones', 'Páginas'])
  })

  it('renders the row anatomy: icon, title with a <mark>, context line, visible shortcut', async () => {
    await openPalette()
    await type('caja')
    const row = $$('[role="option"]').find((o) => o.textContent?.includes('Abrir caja'))!
    expect(row.querySelector('mark')?.textContent).toBe('caja')
    expect(row.querySelector('[data-slot="gs-icon"]')).not.toBeNull()
    expect(row.querySelector('[data-slot="gs-context"]')?.textContent).toContain('Caja')
    await type('tema')
    const theme = $$('[role="option"]').find((o) => o.textContent?.includes('Cambiar tema'))!
    expect(theme.querySelector('kbd')?.textContent).toBe('T')
  })

  it('announces the count politely', async () => {
    await openPalette()
    await type('caja')
    // Spoken once the results settle (debounced live region).
    await vi.waitFor(() => expect($('[role="status"]')?.textContent).toContain('2 resultados'))
  })

  it('shows the footer key hints', async () => {
    await openPalette()
    const footer = $('[data-slot="gs-footer"]')!.textContent!.replace(/\s+/g, ' ')
    for (const hint of ['↑', '↓', 'moverse', 'Enter', 'abrir', 'Tab', 'filtrar', 'Esc', 'cerrar']) {
      expect(footer).toContain(hint)
    }
  })

  it('offers the scope chips as pressed toggles, hiding the scopes the user cannot read', async () => {
    await openPalette()
    const chips = $$('[role="group"][aria-label="Filtrar resultados"] button')
    expect(chips.map((c) => c.textContent?.trim())).toEqual(['Todo', 'Ventas', 'Pedidos', 'Páginas', 'Acciones'])
    expect(chips[0]!.getAttribute('aria-pressed')).toBe('true')
    await press('Tab')
    expect(chips[1]!.getAttribute('aria-pressed')).toBe('true')
  })

  it('shows «#» as a removable token and the folios placeholder while the remote search is not live', async () => {
    await openPalette()
    await type('#87')
    expect($('[data-slot="gs-token"]')?.textContent).toContain('Folios y guías')
    expect($('[data-slot="gs-state"]')?.textContent).toContain('Pronto')
  })

  it('shows the remote error with role="alert" and a retry', async () => {
    const remote: GlobalSearchRemoteSource = {
      available: true,
      searchRemote: vi.fn().mockRejectedValue(new Error('offline')),
    }
    await openPalette({ remote, debounceMs: 0 })
    await type('cro')
    await new Promise((r) => setTimeout(r, 5))
    await flushPromises()
    const alert = $('[role="alert"]')!
    expect(alert.textContent).toContain('No pudimos buscar')
    expect(alert.querySelector('button')?.textContent).toContain('Reintentar')
  })

  it('returns focus to the trigger on close', async () => {
    const trigger = document.createElement('button')
    trigger.textContent = 'Buscar'
    document.body.appendChild(trigger)
    trigger.focus()
    await openPalette()
    expect(document.activeElement).toBe(input())
    await press('Escape')
    await new Promise((r) => setTimeout(r, 250))
    await flushPromises()
    expect(open.value).toBe(false)
    expect(document.activeElement).toBe(trigger)
  })
})
