import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import TransferSettingsForm from '../TransferSettingsForm.vue'
import { settings } from '../../__tests__/fixtures'

const stubs = {
  Icon: true,
  HfSegmented: { props: ['modelValue', 'items', 'label'], emits: ['update:modelValue'], template: '<div class="seg" :data-label="label" :data-value="modelValue"><button v-for="item in items" :key="item.value" type="button" class="seg-item" :data-value="item.value" @click="$emit(\'update:modelValue\', item.value)">{{ item.label }}</button></div>' },
}
const radio = (wrapper: ReturnType<typeof mount>, text: string) => wrapper.findAll('[role="radio"]').find(item => item.text().includes(text))!

// Handoff 71 §6: full replacement of the branch settings, configurable and reversible.
describe('transfer settings form', () => {
  it('saves every field with the version it read', async () => {
    const wrapper = mount(TransferSettingsForm, { props: { settings, canUpdate: true }, global: { stubs } })
    expect(wrapper.text()).toContain('El próximo traspaso será T-236.')
    await radio(wrapper, 'Crear copia automáticamente').trigger('click')
    await wrapper.get('[role="switch"]').trigger('click')
    await wrapper.get('.seg-item[data-value="KEEP"]').trigger('click')
    await wrapper.get('[data-testid="settings-folio-prefix"]').setValue('TR-')
    await wrapper.get('[data-testid="settings-next-folio"]').setValue('300')
    await wrapper.get('[data-testid="settings-stale-days"]').setValue('5')
    await wrapper.get('form').trigger('submit')
    expect(wrapper.emitted('save')).toEqual([[{ folioPrefix: 'TR-', nextFolioNumber: 300, staleDays: 5, copyPolicy: 'AUTO', copyPrices: false, costPolicy: 'KEEP', version: 4 }]])
  })
  it('validates the prefix, the next number and the stale days like the backend', async () => {
    const wrapper = mount(TransferSettingsForm, { props: { settings, canUpdate: true }, global: { stubs } })
    await wrapper.get('[data-testid="settings-folio-prefix"]').setValue('T1')
    await wrapper.get('[data-testid="settings-next-folio"]').setValue('0')
    await wrapper.get('[data-testid="settings-stale-days"]').setValue('366')
    await wrapper.get('form').trigger('submit')
    expect(wrapper.emitted('save')).toBeUndefined()
    expect(wrapper.text()).toContain('El prefijo no puede terminar en número')
    expect(wrapper.text()).toContain('Escribe un número entero mayor que cero.')
    expect(wrapper.text()).toContain('Escribe de 1 a 365 días.')
  })
  it('is read only without update:BranchTransferSettings', () => {
    const wrapper = mount(TransferSettingsForm, { props: { settings, canUpdate: false }, global: { stubs } })
    expect(wrapper.find('[data-testid="settings-save"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('Solo lectura')
  })
})
