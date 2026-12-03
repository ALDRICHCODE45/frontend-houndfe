import { defineComponent, h } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import UApp from '@nuxt/ui/runtime/components/App.vue'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import SupportPolicyPanel from '../SupportPolicyPanel.vue'
import { supportPolicyApi } from '../../api/supportPolicy.api'
import type { SupportPolicyVersion, SupportPolicyView, SupportPreviewResult } from '../../interfaces/support-policy.types'

vi.mock('../../api/supportPolicy.api', () => ({
  supportPolicyApi: { getPolicy: vi.fn(), publish: vi.fn(), listVersions: vi.fn(), preview: vi.fn() },
}))

const v2: SupportPolicyView = {
  id: 'p-2',
  version: 2,
  active: true,
  publishedAt: '2026-11-19T00:05:00.000Z',
  actor: { id: 'u-1', name: 'Patricia Gómez' },
  note: null,
  rules: [
    { type: 'PER_PIECE', amountCents: 12000, minUnitPriceCents: 50000 },
    { type: 'FREE_FROM_TOTAL', minOrderTotalCents: 250000 },
  ],
  combine: 'MAX',
  appliesTo: { carrier: true, ownRouteSurcharge: true },
  maxPerOrderCents: null,
  botEscalation: { orderTotalAboveCents: null, supportAboveCents: null },
}

const v3: SupportPolicyView = {
  ...v2,
  id: 'p-3',
  version: 3,
  publishedAt: '2026-12-02T16:12:00.000Z',
  actor: { id: 'u-2', name: 'Óscar Méndez' },
  rules: [v2.rules[0]!, { type: 'FREE_FROM_TOTAL', minOrderTotalCents: 300000 }],
}

const preview: SupportPreviewResult = {
  supportCents: 12000,
  customerChargeCents: 5680,
  winningRule: 'PER_PIECE',
  breakdown: [
    { type: 'PER_PIECE', amountCents: 12000, applies: true },
    { type: 'FREE_FROM_TOTAL', amountCents: 0, applies: true },
  ],
  cappedBy: null,
  freeShippingRemainingCents: 47400,
  wouldEscalateBot: { escalate: false, reasonCode: null },
  policyVersion: 2,
}

const Overlay = defineComponent({
  props: ['open', 'title', 'description'],
  setup(props, { slots }) {
    return () => (props.open ? h('section', { 'data-overlay': props.title }, [props.title, slots.body?.(), slots.footer?.()]) : null)
  },
})

const dispose: Array<() => void> = []

function setup(canManage = true) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } } })
  const root = mount(
    defineComponent({
      setup: () => () => h(UApp, null, { default: () => h(SupportPolicyPanel, { tenantId: 't-1', canManage }) }),
    }),
    {
      attachTo: document.body,
      global: { plugins: [[VueQueryPlugin, { queryClient: client }]], stubs: { USlideover: Overlay, UModal: Overlay, Slideover: Overlay, Modal: Overlay } },
    },
  )
  dispose.push(() => { root.unmount(); client.clear() })
  return root
}

const menuItem = (label: string) =>
  Array.from(document.querySelectorAll<HTMLElement>('[role="menuitem"]')).find((item) => item.textContent?.trim().startsWith(label))

async function chooseAction(wrapper: ReturnType<typeof setup>, rowLabel: string, label: string) {
  await wrapper.get(`button[aria-label="Acciones de ${rowLabel}"]`).trigger('click')
  await vi.waitFor(() => expect(menuItem(label)).toBeDefined())
  menuItem(label)!.click()
  await flushPromises()
}

async function addRule(wrapper: ReturnType<typeof setup>, label: string) {
  await wrapper.get('[data-testid="support-add-rule"]').trigger('click')
  await vi.waitFor(() => expect(menuItem(label)).toBeDefined())
  menuItem(label)!.click()
  await flushPromises()
}

async function editPerPiece(wrapper: ReturnType<typeof setup>, pesos: string) {
  await chooseAction(wrapper, 'Por pieza', 'Editar')
  await wrapper.get('[data-testid="rule-PER_PIECE-amountCents"]').setValue(pesos)
  await wrapper.get('[data-testid="rule-done"]').trigger('click')
  await flushPromises()
}

const overlay = (title: string) => document.querySelector<HTMLElement>(`[data-overlay="${title}"]`)

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(supportPolicyApi.getPolicy).mockResolvedValue(v2)
  vi.mocked(supportPolicyApi.preview).mockResolvedValue(preview)
})
afterEach(() => {
  dispose.splice(0).forEach((fn) => fn())
  document.body.innerHTML = ''
})

describe('SupportPolicyPanel — reading (S2, S3, S6, S10)', () => {
  it('shows the active version, the rules as sentences and «se da el apoyo más alto; nunca se suman»', async () => {
    const wrapper = setup()
    await flushPromises()
    expect(wrapper.get('[data-testid="support-version"]').text()).toContain('Versión 2 vigente')
    expect(wrapper.get('[data-testid="support-version"]').text()).toContain('Patricia Gómez')
    const rules = wrapper.findAll('[data-testid="support-rule"]')
    expect(rules.map((rule) => rule.text())).toEqual([
      expect.stringContaining('$120 por cada pieza con precio final mayor a $500'),
      expect.stringContaining('Envío gratis si el pedido llega a $2,500'),
    ])
    expect(wrapper.text()).toContain('se da el apoyo más alto; nunca se suman')
    expect(wrapper.find('[data-testid="support-publish-bar"]').exists()).toBe(false)
  })

  it('without manage:ShippingSupport it is read-only text: no menus, fields or bar; the test order still works', async () => {
    const wrapper = setup(false)
    await flushPromises()
    expect(wrapper.get('[data-testid="support-readonly"]').text()).toContain('Administrar apoyo de envío')
    expect(wrapper.find('[data-testid="support-add-rule"]').exists()).toBe(false)
    expect(wrapper.find('button[aria-label="Acciones de Por pieza"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="support-max-per-order"]').exists()).toBe(false)
    expect(wrapper.find('[role="switch"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('Paquetería y recargo de reparto propio')
    expect(wrapper.text()).toContain('Sin tope')
    expect(wrapper.text()).toContain('Nunca')
    await vi.waitFor(() => expect(supportPolicyApi.preview).toHaveBeenCalled(), { timeout: 2000 })
    expect(vi.mocked(supportPolicyApi.preview).mock.calls[0]![0]).not.toHaveProperty('policy')
    await vi.waitFor(() => expect(wrapper.find('[data-testid="preview-row"]').exists()).toBe(true))
  })

  it('a load error offers a retry', async () => {
    vi.mocked(supportPolicyApi.getPolicy).mockRejectedValueOnce({ response: { status: 500, data: {} } })
    const wrapper = setup()
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('No se pudo cargar la política de apoyo')
    vi.mocked(supportPolicyApi.getPolicy).mockResolvedValue(v2)
    await wrapper.get('[data-testid="empty-state-action"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-testid="support-version"]').exists()).toBe(true)
  })

  it('the history panel lists versions with date, actor (or Sistema), note, changes and the active marker', async () => {
    const versions: SupportPolicyVersion[] = [
      { ...v2, note: 'Temporada alta', changes: ['Se agregó envío gratis desde $2,500'] },
      { ...v2, id: 'p-1', version: 1, active: false, actor: null, publishedAt: '2026-10-01T15:00:00.000Z', rules: [v2.rules[0]!], changes: ['Versión inicial'] },
    ]
    vi.mocked(supportPolicyApi.listVersions).mockResolvedValue(versions)
    const wrapper = setup(false)
    await flushPromises()
    await wrapper.get('[data-testid="support-history-open"]').trigger('click')
    await flushPromises()
    const panel = overlay('Historial de versiones')!
    expect(panel).not.toBeNull()
    const items = panel.querySelectorAll('[data-testid="history-item"]')
    expect(items).toHaveLength(2)
    expect(items[0]!.textContent).toContain('v2')
    expect(items[0]!.textContent).toContain('Vigente')
    expect(items[0]!.textContent).toContain('Patricia Gómez')
    expect(items[0]!.textContent).toContain('Temporada alta')
    expect(items[0]!.textContent).toContain('Se agregó envío gratis desde $2,500')
    expect(items[1]!.textContent).toContain('Sistema')
    expect(items[1]!.textContent).toContain('Versión inicial')
    expect(items[1]!.textContent).not.toContain('Vigente')
  })
})

describe('SupportPolicyPanel — editing and publishing (S2–S5, S10)', () => {
  it('an edit shows the save bar, sends the draft to the test and reports unsaved changes', async () => {
    const wrapper = setup()
    await flushPromises()
    await editPerPiece(wrapper, '150')
    expect(wrapper.get('[data-testid="support-publish-bar"]').text()).toContain('1 cambio sin publicar')
    expect(wrapper.get('[data-testid="support-publish"]').text()).toBe('Publicar versión 3…')
    const panel = wrapper.findComponent(SupportPolicyPanel)
    const dirtyEvents = panel.emitted<[boolean]>('dirty')!
    expect(dirtyEvents[dirtyEvents.length - 1]).toEqual([true])
    await vi.waitFor(() => {
      const calls = vi.mocked(supportPolicyApi.preview).mock.calls
      const last = calls[calls.length - 1]?.[0]
      expect(last?.policy?.rules[0]).toEqual({ type: 'PER_PIECE', amountCents: 15000, minUnitPriceCents: 50000 })
    }, { timeout: 2000 })
  })

  it('confirm lists the changes, takes a note and publishes with expectedVersion', async () => {
    vi.mocked(supportPolicyApi.publish).mockResolvedValue({ policy: { ...v2, id: 'p-3', version: 3, rules: [{ type: 'PER_PIECE', amountCents: 15000, minUnitPriceCents: 50000 }, v2.rules[1]!] }, warnings: [] })
    const wrapper = setup()
    await flushPromises()
    await editPerPiece(wrapper, '150')
    await wrapper.get('[data-testid="support-publish"]').trigger('click')
    await flushPromises()
    const dialog = overlay('¿Publicar la versión 3?')!
    expect(dialog).not.toBeNull()
    const changes = Array.from(dialog.querySelectorAll('[data-testid="publish-change"]')).map((li) => li.textContent)
    expect(changes).toHaveLength(1)
    expect(changes[0]).toContain('$120 por cada pieza')
    expect(changes[0]).toContain('$150 por cada pieza')
    expect(dialog.textContent).toContain('Las cotizaciones y ventas existentes no cambian')
    const note = dialog.querySelector<HTMLTextAreaElement>('[data-testid="publish-note"]')!
    note.value = 'Sube el apoyo'
    note.dispatchEvent(new Event('input'))
    dialog.querySelector<HTMLButtonElement>('[data-testid="publish-confirm"]')!.click()
    await flushPromises()
    expect(supportPolicyApi.publish).toHaveBeenCalledWith({
      expectedVersion: 2,
      note: 'Sube el apoyo',
      rules: [{ type: 'PER_PIECE', amountCents: 15000, minUnitPriceCents: 50000 }, { type: 'FREE_FROM_TOTAL', minOrderTotalCents: 250000 }],
      appliesTo: { carrier: true, ownRouteSurcharge: true },
      maxPerOrderCents: null,
      botEscalation: { orderTotalAboveCents: null, supportAboveCents: null },
    })
    expect(overlay('¿Publicar la versión 3?')).toBeNull()
    expect(wrapper.find('[data-testid="support-publish-bar"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="support-version"]').text()).toContain('Versión 3 vigente')
  })

  it('removing every rule publishes the canonical «Sin apoyo» after an explicit warning', async () => {
    vi.mocked(supportPolicyApi.publish).mockResolvedValue({ policy: { ...v2, version: 3, rules: [{ type: 'NONE' }] }, warnings: [] })
    const wrapper = setup()
    await flushPromises()
    await chooseAction(wrapper, 'Por pieza', 'Quitar')
    await chooseAction(wrapper, 'Envío gratis desde $2,500', 'Quitar')
    expect(wrapper.text()).toContain('Sin apoyo de envío')
    await wrapper.get('[data-testid="support-publish"]').trigger('click')
    await flushPromises()
    const dialog = overlay('¿Publicar la versión 3?')!
    expect(dialog.textContent).toContain('¿Publicar sin apoyo?')
    dialog.querySelector<HTMLButtonElement>('[data-testid="publish-confirm"]')!.click()
    await flushPromises()
    const sent = vi.mocked(supportPolicyApi.publish).mock.calls[0]![0]
    expect(sent.rules).toEqual([{ type: 'NONE' }])
    expect(sent).not.toHaveProperty('note')
  })

  it('both «Aplica a» off: warns before publishing and shows NO_SUPPORT_APPLIES after', async () => {
    vi.mocked(supportPolicyApi.publish).mockResolvedValue({
      policy: { ...v2, version: 3, appliesTo: { carrier: false, ownRouteSurcharge: false } },
      warnings: ['NO_SUPPORT_APPLIES'],
    })
    const wrapper = setup()
    await flushPromises()
    await wrapper.get('[data-testid="support-applies-carrier"]').trigger('click')
    await wrapper.get('[data-testid="support-applies-surcharge"]').trigger('click')
    expect(wrapper.get('[data-testid="support-publish-bar"]').text()).toContain('2 cambios sin publicar')
    await wrapper.get('[data-testid="support-publish"]').trigger('click')
    await flushPromises()
    const dialog = overlay('¿Publicar la versión 3?')!
    expect(dialog.textContent).toContain('«Aplica a» está vacío')
    dialog.querySelector<HTMLButtonElement>('[data-testid="publish-confirm"]')!.click()
    await flushPromises()
    expect(wrapper.get('[data-testid="support-warning"]').text()).toContain('Este apoyo no aplica a ningún envío')
  })

  it('an invalid draft does not open the confirm: errors under the fields and a checklist', async () => {
    const wrapper = setup()
    await flushPromises()
    await addRule(wrapper, 'Porcentaje del costo de envío')
    await wrapper.get('[data-testid="rule-PERCENT_OF_COST-percent"]').setValue('150')
    await wrapper.get('[data-testid="support-publish"]').trigger('click')
    await flushPromises()
    expect(overlay('¿Publicar la versión 3?')).toBeNull()
    expect(wrapper.text()).toContain('Escribe un porcentaje de 1 a 100.')
    expect(wrapper.get('[data-testid="support-issues"]').text()).toContain('Porcentaje: de 1 a 100')
    expect(supportPolicyApi.publish).not.toHaveBeenCalled()
  })

  it('the add menu offers the four types and disables those already in the list', async () => {
    const wrapper = setup()
    await flushPromises()
    await wrapper.get('[data-testid="support-add-rule"]').trigger('click')
    await vi.waitFor(() => expect(menuItem('Por pieza')).toBeDefined())
    expect(menuItem('Por pieza')!.getAttribute('aria-disabled')).toBe('true')
    expect(menuItem('Envío gratis desde un monto')!.getAttribute('aria-disabled')).toBe('true')
    expect(menuItem('Porcentaje del costo de envío')!.getAttribute('aria-disabled')).toBeNull()
    expect(menuItem('Monto fijo por pedido')!.getAttribute('aria-disabled')).toBeNull()
  })

  it('400 SUPPORT_POLICY_INVALID lands under the field in Spanish and keeps the draft', async () => {
    vi.mocked(supportPolicyApi.publish).mockRejectedValue({
      response: { status: 400, data: { statusCode: 400, error: 'SUPPORT_POLICY_INVALID', message: 'invalid', details: { field: 'rules[0].amountCents', rule: 'OUT_OF_RANGE' } } },
    })
    const wrapper = setup()
    await flushPromises()
    await editPerPiece(wrapper, '150')
    await wrapper.get('[data-testid="support-publish"]').trigger('click')
    await flushPromises()
    overlay('¿Publicar la versión 3?')!.querySelector<HTMLButtonElement>('[data-testid="publish-confirm"]')!.click()
    await flushPromises()
    expect(overlay('¿Publicar la versión 3?')).toBeNull()
    expect(wrapper.text()).toContain('Por pieza: el valor está fuera del rango permitido.')
    expect(wrapper.find('[data-testid="rule-PER_PIECE-amountCents"]').exists()).toBe(true)
    expect(wrapper.get('[data-testid="support-publish-bar"]').text()).toContain('1 cambio sin publicar')
  })

  it('403 says which permission is missing, in the dialog', async () => {
    vi.mocked(supportPolicyApi.publish).mockRejectedValue({ response: { status: 403, data: { statusCode: 403, message: 'Forbidden resource' } } })
    const wrapper = setup()
    await flushPromises()
    await editPerPiece(wrapper, '150')
    await wrapper.get('[data-testid="support-publish"]').trigger('click')
    await flushPromises()
    overlay('¿Publicar la versión 3?')!.querySelector<HTMLButtonElement>('[data-testid="publish-confirm"]')!.click()
    await flushPromises()
    expect(overlay('¿Publicar la versión 3?')!.querySelector('[data-testid="publish-error"]')!.textContent)
      .toContain('Administrar apoyo de envío')
  })

  it('409: «Alguien publicó la versión 3», the draft stays and can be reapplied on top of it', async () => {
    vi.mocked(supportPolicyApi.publish)
      .mockRejectedValueOnce({
        response: { status: 409, data: { statusCode: 409, error: 'POLICY_VERSION_CONFLICT', message: 'conflict', details: { currentVersion: 3, current: v3 } } },
      })
      .mockResolvedValueOnce({ policy: { ...v3, id: 'p-4', version: 4 }, warnings: [] })
    const wrapper = setup()
    await flushPromises()
    await editPerPiece(wrapper, '150')
    await wrapper.get('[data-testid="support-publish"]').trigger('click')
    await flushPromises()
    overlay('¿Publicar la versión 3?')!.querySelector<HTMLButtonElement>('[data-testid="publish-confirm"]')!.click()
    await flushPromises()

    const conflict = overlay('Alguien publicó la versión 3')!
    expect(conflict).not.toBeNull()
    expect(conflict.textContent).toContain('Óscar Méndez')
    expect(conflict.textContent).toContain('Tus cambios no se publicaron y siguen aquí')
    expect(conflict.textContent).toContain('$3,000')
    conflict.querySelector<HTMLButtonElement>('[data-testid="conflict-rebase"]')!.click()
    await flushPromises()

    expect(wrapper.get('[data-testid="support-version"]').text()).toContain('Versión 3 vigente')
    expect(wrapper.get('[data-testid="support-publish"]').text()).toBe('Publicar versión 4…')
    await wrapper.get('[data-testid="support-publish"]').trigger('click')
    await flushPromises()
    overlay('¿Publicar la versión 4?')!.querySelector<HTMLButtonElement>('[data-testid="publish-confirm"]')!.click()
    await flushPromises()
    const second = vi.mocked(supportPolicyApi.publish).mock.calls[1]![0]
    expect(second.expectedVersion).toBe(3)
    expect(second.rules).toEqual([
      { type: 'PER_PIECE', amountCents: 15000, minUnitPriceCents: 50000 },
      { type: 'FREE_FROM_TOTAL', minOrderTotalCents: 300000 },
    ])
  })

  it('409 «Descartar mis cambios» adopts the newer version', async () => {
    vi.mocked(supportPolicyApi.publish).mockRejectedValueOnce({
      response: { status: 409, data: { statusCode: 409, error: 'POLICY_VERSION_CONFLICT', details: { currentVersion: 3, current: v3 } } },
    })
    const wrapper = setup()
    await flushPromises()
    await editPerPiece(wrapper, '150')
    await wrapper.get('[data-testid="support-publish"]').trigger('click')
    await flushPromises()
    overlay('¿Publicar la versión 3?')!.querySelector<HTMLButtonElement>('[data-testid="publish-confirm"]')!.click()
    await flushPromises()
    overlay('Alguien publicó la versión 3')!.querySelector<HTMLButtonElement>('[data-testid="conflict-discard"]')!.click()
    await flushPromises()
    expect(wrapper.find('[data-testid="support-publish-bar"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('Envío gratis si el pedido llega a $3,000')
  })

  it('a preview 400 on the draft («policy.» prefix) lands under the field', async () => {
    const wrapper = setup()
    await flushPromises()
    vi.mocked(supportPolicyApi.preview).mockRejectedValue({
      response: { status: 400, data: { statusCode: 400, error: 'SUPPORT_POLICY_INVALID', details: { field: 'policy.rules[0].amountCents', rule: 'OUT_OF_RANGE' } } },
    })
    await chooseAction(wrapper, 'Por pieza', 'Editar')
    await wrapper.get('[data-testid="rule-PER_PIECE-amountCents"]').setValue('150')
    await vi.waitFor(() => expect(wrapper.text()).toContain('Por pieza: el valor está fuera del rango permitido.'), { timeout: 2000 })
  })

  it('«Descartar» returns to the active version', async () => {
    const wrapper = setup()
    await flushPromises()
    await editPerPiece(wrapper, '150')
    await wrapper.get('[data-testid="support-discard"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-testid="support-publish-bar"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('$120 por cada pieza')
  })
})
