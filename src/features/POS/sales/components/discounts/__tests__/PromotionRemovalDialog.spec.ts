// T4i (pos-sale-ux-redesign S11, handoff 44 §6.2): removing an automatic promotion asks for a reason.
import { describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import PromotionRemovalDialog from '../PromotionRemovalDialog.vue'

const stubs = {
  UModal: {
    props: ['title', 'description', 'dismissible', 'close', 'open'],
    emits: ['update:open'],
    template: '<div v-if="open"><h2>{{ title }}</h2><p>{{ description }}</p><slot name="body" /><slot name="footer" /></div>',
  },
  UButton: {
    props: ['label', 'disabled', 'loading'],
    emits: ['click'],
    template: '<button type="button" :disabled="disabled" @click="$emit(\'click\')">{{ label }}<slot /></button>',
  },
  UInput: {
    inheritAttrs: false,
    props: ['modelValue'],
    emits: ['update:modelValue'],
    template: '<input v-bind="$attrs" :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />',
  },
  UFormField: { props: ['label', 'error'], template: '<div><span>{{ label }}</span><slot /><p v-if="error">{{ error }}</p></div>' },
  UAlert: { props: ['description'], template: '<p role="alert">{{ description }}</p>' },
  UIcon: true,
}
// Nuxt UI resolves the components without the prefix too.
Object.assign(stubs, {
  Modal: stubs.UModal,
  Button: stubs.UButton,
  Input: stubs.UInput,
  FormField: stubs.UFormField,
  Alert: stubs.UAlert,
  Icon: stubs.UIcon,
})

function rejection(status: number, data: Record<string, unknown>) {
  return Object.assign(new Error('Request failed'), { isAxiosError: true, response: { status, data } })
}

function mountDialog(send = vi.fn().mockResolvedValue(undefined)) {
  const wrapper = mount(PromotionRemovalDialog, {
    props: { open: true, promotionTitle: 'Regalo de bienvenida', send },
    global: { stubs },
  })
  return { wrapper, send }
}

const confirmButton = (wrapper: ReturnType<typeof mount>) =>
  wrapper.findAll('button').find((b) => b.text().includes('Quitar promoción'))!

describe('PromotionRemovalDialog', () => {
  it('names the promotion and keeps «Quitar promoción» disabled without a 3–200 reason', async () => {
    const { wrapper } = mountDialog()
    expect(wrapper.text()).toContain('Regalo de bienvenida')
    expect(confirmButton(wrapper).attributes('disabled')).toBeDefined()
    await wrapper.get('[data-testid="promotion-removal-reason"]').setValue('ab')
    expect(confirmButton(wrapper).attributes('disabled')).toBeDefined()
    await wrapper.get('[data-testid="promotion-removal-reason"]').setValue('x'.repeat(201))
    expect(confirmButton(wrapper).attributes('disabled')).toBeDefined()
  })

  it('offers the quick reasons as toggle chips that fill the reason', async () => {
    const { wrapper } = mountDialog()
    const chips = wrapper.findAll('[data-testid="promotion-removal-chip"]')
    expect(chips.map((chip) => chip.text())).toEqual(['Cliente no aplica', 'Error de captura', 'Autorizado por gerente'])
    await chips[1]!.trigger('click')
    expect(chips[1]!.attributes('aria-pressed')).toBe('true')
    expect((wrapper.get('[data-testid="promotion-removal-reason"]').element as HTMLInputElement).value).toBe(
      'Error de captura',
    )
    expect(confirmButton(wrapper).attributes('disabled')).toBeUndefined()
  })

  it('sends the trimmed reason once and closes', async () => {
    const { wrapper, send } = mountDialog()
    await wrapper.get('[data-testid="promotion-removal-reason"]').setValue('  Ya pagó con otra promo  ')
    await confirmButton(wrapper).trigger('click')
    await flushPromises()
    expect(send).toHaveBeenCalledTimes(1)
    expect(send).toHaveBeenCalledWith('Ya pagó con otra promo')
    expect(wrapper.emitted('removed')).toHaveLength(1)
    expect(wrapper.emitted('update:open')).toEqual([[false]])
  })

  it('shows the Spanish error inline and does not retry', async () => {
    const send = vi.fn().mockRejectedValue(rejection(403, { error: 'INSUFFICIENT_PERMISSIONS' }))
    const { wrapper } = mountDialog(send)
    await wrapper.findAll('[data-testid="promotion-removal-chip"]')[0]!.trigger('click')
    await confirmButton(wrapper).trigger('click')
    await flushPromises()
    expect(send).toHaveBeenCalledTimes(1)
    expect(wrapper.get('[data-testid="promotion-removal-error"]').text()).toBe(
      'No tienes permiso para quitar promociones automáticas. Pide a un gerente que la quite.',
    )
    expect(wrapper.emitted('update:open')).toBeUndefined()
  })

  it('cannot be closed while the request is in flight', async () => {
    let resolveSend!: () => void
    const send = vi.fn(() => new Promise<void>((resolve) => (resolveSend = resolve)))
    const { wrapper } = mountDialog(send)
    await wrapper.findAll('[data-testid="promotion-removal-chip"]')[0]!.trigger('click')
    await confirmButton(wrapper).trigger('click')
    const modal = wrapper.findComponent(stubs.UModal)
    expect(modal.props('dismissible')).toBe(false)
    modal.vm.$emit('update:open', false)
    await flushPromises()
    expect(wrapper.emitted('update:open')).toBeUndefined()
    resolveSend()
    await flushPromises()
    expect(wrapper.emitted('update:open')).toEqual([[false]])
  })
})
