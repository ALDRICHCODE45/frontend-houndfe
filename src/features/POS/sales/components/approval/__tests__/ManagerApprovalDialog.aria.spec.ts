// Browser recheck 3.6 / N4: with the real Nuxt UFormField the field owns the input's aria-invalid, so
// an error rendered beside it left the PIN at aria-invalid="false". The error now goes through the
// field (`:error` plus its #error slot): aria-invalid is true and aria-describedby names the message.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { mountWithUApp } from '@/test/mountWithUApp'
import ManagerApprovalDialog from '../ManagerApprovalDialog.vue'
import { loadApprovers } from '../../../api/approval.api'

vi.mock('../../../api/approval.api', () => ({ loadApprovers: vi.fn() }))
vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({ user: { id: 'u-me', name: 'Paola', email: 'p@x.mx' }, userCan: () => true }),
}))

// Only the dialog shell is replaced (no teleport); the field and the input are the real ones.
const modalStub = {
  props: ['title', 'description'],
  template: '<div><h2>{{ title }}</h2><slot name="body" /><slot name="footer" /></div>',
}

function rejection(data: Record<string, unknown>) {
  return Object.assign(new Error('Request failed'), { isAxiosError: true, response: { status: 422, data } })
}

afterEach(() => {
  document.body.innerHTML = ''
})

async function openWithFailure(data: Record<string, unknown>) {
  vi.mocked(loadApprovers).mockResolvedValue({
    approvers: [{ id: 'u-me', name: 'Paola', hasPin: true, lockedUntil: null }],
    source: 'approvers',
  })
  const send = vi.fn().mockRejectedValue(rejection(data))
  const wrapper = mountWithUApp(ManagerApprovalDialog, {
    props: { open: true, zeroTotal: true, body: { amountCents: 0 }, send },
    global: { stubs: { UModal: modalStub, Modal: modalStub } },
    attachTo: document.body,
  })
  await flushPromises()
  await wrapper.get('[data-testid="approval-pin"]').setValue('4821')
  await wrapper.get('[data-testid="approval-reason"]').setValue('Cortesía')
  await wrapper.findAll('button').find((b) => b.text() === 'Autorizar y cobrar')!.trigger('click')
  await flushPromises()
  return wrapper
}

describe('ManagerApprovalDialog — aria with the real form field', () => {
  it('a PIN error sets aria-invalid on the PIN and describes it with the message', async () => {
    const wrapper = await openWithFailure({ error: 'APPROVAL_PIN_INVALID', remainingAttempts: 3 })
    const pin = wrapper.get('[data-testid="approval-pin"]')
    expect(pin.attributes('aria-invalid')).toBe('true')
    const message = wrapper.get('[data-testid="approval-error"]')
    expect(message.text()).toContain('PIN incorrecto')
    const describedBy = pin.attributes('aria-describedby') ?? ''
    const describer = describedBy.split(' ').map((id) => document.getElementById(id)).find(Boolean)
    expect(describer?.contains(message.element)).toBe(true)
    expect(wrapper.get('[data-testid="approval-reason"]').attributes('aria-invalid')).not.toBe('true')
  })

  it('a missing reason marks the reason field instead', async () => {
    const wrapper = await openWithFailure({ error: 'APPROVAL_REASON_REQUIRED' })
    expect(wrapper.get('[data-testid="approval-reason"]').attributes('aria-invalid')).toBe('true')
    expect(wrapper.get('[data-testid="approval-pin"]').attributes('aria-invalid')).not.toBe('true')
  })
})
