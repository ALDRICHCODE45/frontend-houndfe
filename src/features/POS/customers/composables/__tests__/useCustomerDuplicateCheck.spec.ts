/**
 * linked-customers T2 (board 01, S1, S3; handoff 76 §5.1): the duplicate check while typing —
 * ~400 ms after a checkable phone (with country code) or email, one request, never for a
 * single-branch user, never blocking, stale answers ignored, choices kept per match.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, reactive, ref } from 'vue'
import { flushPromises } from '@vue/test-utils'
import { useCustomerDuplicateCheck } from '../useCustomerDuplicateCheck'
import { customerLinksApi } from '../../api/customer-links.api'
import type { CustomerDuplicateMatch } from '../../interfaces/customer-links.types'

vi.mock('../../api/customer-links.api', () => ({ customerLinksApi: { duplicateCheck: vi.fn() } }))

const norte: CustomerDuplicateMatch = {
  tenantId: 'n', branchName: 'Sucursal Norte', customerId: 'c-n', customerName: 'Roberto Pérez Gómez',
  matchedBy: ['PHONE'], access: 'EDIT', decision: null, matchToken: 'tok-n', linkable: true, linkReason: null,
}
const poniente: CustomerDuplicateMatch = {
  tenantId: 'p', branchName: 'Sucursal Poniente', customerId: null, customerName: 'Roberto Pérez',
  matchedBy: ['EMAIL'], access: 'NONE', decision: null, matchToken: 'tok-p', linkable: true, linkReason: null,
}

function setup(options: { enabled?: boolean; customerId?: string | null; baseline?: { phoneCountryCode: string; phone: string; email: string } | null } = {}) {
  const form = reactive({ phoneCountryCode: '+52', phone: '', email: '' })
  const enabled = ref(options.enabled ?? true)
  const scope = effectScope()
  const check = scope.run(() =>
    useCustomerDuplicateCheck({
      enabled: () => enabled.value,
      values: () => form,
      customerId: () => options.customerId ?? null,
      baseline: () => options.baseline ?? null,
    }),
  )!
  return { form, enabled, check, scope }
}

const calls = () => vi.mocked(customerLinksApi.duplicateCheck).mock.calls

beforeEach(() => {
  vi.useFakeTimers()
  vi.mocked(customerLinksApi.duplicateCheck).mockReset().mockResolvedValue([norte])
})
afterEach(() => {
  vi.useRealTimers()
})

describe('useCustomerDuplicateCheck', () => {
  it('a single-branch user (disabled) makes no request at all (S1)', async () => {
    const { form, check } = setup({ enabled: false })
    form.phone = '5512345678'
    form.email = 'roberto@mail.mx'
    await nextTick()
    await vi.advanceTimersByTimeAsync(2000)
    expect(calls()).toHaveLength(0)
    expect(check.status.value).toBe('idle')
    expect(check.matches.value).toEqual([])
  })

  it('asks ~400 ms after the last keystroke of a checkable phone, once', async () => {
    const { form, check } = setup()
    form.phone = '551234567'
    await nextTick()
    await vi.advanceTimersByTimeAsync(500)
    expect(calls()).toHaveLength(0)
    form.phone = '5512345678'
    await nextTick()
    await vi.advanceTimersByTimeAsync(300)
    expect(calls()).toHaveLength(0)
    expect(check.status.value).toBe('idle')
    await vi.advanceTimersByTimeAsync(100)
    expect(calls()).toHaveLength(1)
    expect(calls()[0]![0]).toEqual({ phoneCountryCode: '+52', phone: '5512345678', email: '', customerId: null })
    expect(check.trigger.value).toBe('phone')
    await flushPromises()
    expect(check.status.value).toBe('ready')
    expect(check.matches.value).toEqual([norte])
  })

  it('asks for a checkable email and says which field started it', async () => {
    const { form, check } = setup()
    form.email = 'roberto@mail'
    await nextTick()
    await vi.advanceTimersByTimeAsync(500)
    expect(calls()).toHaveLength(0)
    form.email = 'roberto@mail.mx'
    await nextTick()
    await vi.advanceTimersByTimeAsync(400)
    expect(calls()).toHaveLength(1)
    expect(check.trigger.value).toBe('email')
  })

  it('a failed check never blocks: it reports and can be retried', async () => {
    vi.mocked(customerLinksApi.duplicateCheck).mockRejectedValueOnce(new Error('500'))
    const { form, check } = setup()
    form.phone = '5512345678'
    await nextTick()
    await vi.advanceTimersByTimeAsync(400)
    await flushPromises()
    expect(check.status.value).toBe('failed')
    expect(check.matches.value).toEqual([])
    check.retry()
    await flushPromises()
    expect(calls()).toHaveLength(2)
    expect(check.status.value).toBe('ready')
  })

  it('ignores an answer for older text', async () => {
    let resolveFirst: (value: CustomerDuplicateMatch[]) => void = () => {}
    vi.mocked(customerLinksApi.duplicateCheck)
      .mockImplementationOnce(() => new Promise((resolve) => (resolveFirst = resolve)))
      .mockResolvedValueOnce([poniente])
    const { form, check } = setup()
    form.phone = '5512345678'
    await nextTick()
    await vi.advanceTimersByTimeAsync(400)
    form.email = 'roberto@mail.mx'
    await nextTick()
    await vi.advanceTimersByTimeAsync(400)
    await flushPromises()
    resolveFirst([norte])
    await flushPromises()
    expect(check.matches.value).toEqual([poniente])
  })

  it('clearing the contact clears the matches without asking', async () => {
    const { form, check } = setup()
    form.phone = '5512345678'
    await nextTick()
    await vi.advanceTimersByTimeAsync(400)
    await flushPromises()
    form.phone = ''
    await nextTick()
    expect(check.matches.value).toEqual([])
    expect(check.status.value).toBe('idle')
    await vi.advanceTimersByTimeAsync(1000)
    expect(calls()).toHaveLength(1)
  })

  it('keeps each choice for a match that is still there and drops vanished ones', async () => {
    vi.mocked(customerLinksApi.duplicateCheck).mockResolvedValueOnce([norte, poniente]).mockResolvedValueOnce([norte])
    const { form, check } = setup()
    form.phone = '5512345678'
    await nextTick()
    await vi.advanceTimersByTimeAsync(400)
    await flushPromises()
    check.choose(norte, 'SAME')
    check.choose(poniente, 'LATER')
    expect(check.undecidedCount.value).toBe(0)
    expect(check.decisions.value).toEqual([
      { match: norte, answer: 'SAME' },
      { match: poniente, answer: 'LATER' },
    ])
    form.email = 'otro@mail.mx'
    await nextTick()
    await vi.advanceTimersByTimeAsync(400)
    await flushPromises()
    expect(check.decisions.value).toEqual([{ match: norte, answer: 'SAME' }])
    check.choose(norte, null)
    expect(check.decisions.value).toEqual([])
    expect(check.undecidedCount.value).toBe(1)
  })

  it('editing: sends the customer and does not ask while phone and email are the saved ones', async () => {
    const baseline = { phoneCountryCode: '+52', phone: '5512345678', email: 'roberto@mail.mx' }
    const { form } = setup({ customerId: 'c-1', baseline })
    Object.assign(form, baseline)
    await nextTick()
    await vi.advanceTimersByTimeAsync(1000)
    expect(calls()).toHaveLength(0)
    form.email = 'nuevo@mail.mx'
    await nextTick()
    await vi.advanceTimersByTimeAsync(400)
    expect(calls()).toHaveLength(1)
    expect(calls()[0]![0]).toMatchObject({ customerId: 'c-1', email: 'nuevo@mail.mx' })
  })

  it('reset forgets matches and choices', async () => {
    const { form, check } = setup()
    form.phone = '5512345678'
    await nextTick()
    await vi.advanceTimersByTimeAsync(400)
    await flushPromises()
    check.choose(norte, 'DISTINCT')
    check.reset()
    expect(check.matches.value).toEqual([])
    expect(check.decisions.value).toEqual([])
    expect(check.status.value).toBe('idle')
  })
})
