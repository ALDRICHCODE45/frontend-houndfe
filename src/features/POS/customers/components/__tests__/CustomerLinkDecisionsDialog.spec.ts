/**
 * linked-customers T4 (L8 L4, L5): the per-answer results after saving — «Revisar de nuevo» for a
 * missing or expired match token, the answers again once it still matches («Es el mismo» disabled
 * when it cannot be linked), and «ya no coincide» in words.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { mountWithUApp } from '@/test/mountWithUApp'
import CustomerLinkDecisionsDialog from '../linked/CustomerLinkDecisionsDialog.vue'
import type { LinkDecisionOutcome } from '../../composables/useCustomerLinkDecisions'
import type { CustomerDuplicateMatch } from '../../interfaces/customer-links.types'

const match = (over: Partial<CustomerDuplicateMatch> = {}): CustomerDuplicateMatch => ({
  tenantId: 'p', branchName: 'Sucursal Poniente', customerId: null, customerName: 'Roberto P.', matchedBy: ['EMAIL'],
  access: 'NONE', decision: null, matchToken: 'tok', linkable: true, linkReason: null, ...over,
})
const outcome = (over: Partial<LinkDecisionOutcome>): LinkDecisionOutcome => ({
  key: 'k', draft: { match: match(), answer: 'LATER' }, state: 'failed', text: 'La revisión venció. Revisa de nuevo para responder.',
  canBring: false, retryable: false, recheck: true, ...over,
})

const onRecheck = vi.fn()
const onAnswer = vi.fn()
function mountDialog(outcomes: LinkDecisionOutcome[]) {
  onRecheck.mockReset()
  onAnswer.mockReset()
  return mountWithUApp(CustomerLinkDecisionsDialog, {
    attachTo: document.body,
    props: { open: true, customerName: 'Roberto', branchName: 'Sucursal Centro', outcomes, summary: 'x', onRecheck, onAnswer },
  })
}
const buttonByText = (text: string) => [...document.querySelectorAll<HTMLButtonElement>('button')].find((el) => el.textContent?.trim() === text)

afterEach(() => {
  document.body.innerHTML = ''
})

describe('CustomerLinkDecisionsDialog — T4', () => {
  it('an expired or missing token offers «Revisar de nuevo», never «Reintentar»', async () => {
    mountDialog([outcome({})])
    await flushPromises()
    expect(document.body.textContent).toContain('La revisión venció. Revisa de nuevo para responder.')
    expect(buttonByText('Reintentar')).toBeUndefined()
    buttonByText('Revisar de nuevo')!.click()
    await flushPromises()
    expect(onRecheck.mock.calls).toEqual([['k']])
  })

  it('when it still matches, asks again; «Es el mismo» is disabled with the reason when it cannot be linked', async () => {
    mountDialog([
      outcome({ state: 'ask', recheck: false, text: 'Sigue coincidiendo. ¿Es la misma persona?', draft: { match: match({ linkable: false, linkReason: 'GROUP_CONFLICT' }), answer: 'LATER' } }),
    ])
    await flushPromises()
    expect(buttonByText('Es el mismo')!.disabled).toBe(true)
    expect(document.body.textContent).toContain('Ya está vinculado con otro cliente de esta sucursal')
    buttonByText('Es otro cliente')!.click()
    buttonByText('Decidir después')!.click()
    await flushPromises()
    expect(onAnswer.mock.calls).toEqual([['k', 'DISTINCT'], ['k', 'LATER']])
  })

  it('«ya no coincide» is said as a neutral result', async () => {
    mountDialog([outcome({ state: 'gone', recheck: false, text: 'Roberto P. (Sucursal Poniente) ya no coincide: no hay nada que decidir.' })])
    await flushPromises()
    const row = document.querySelector<HTMLElement>('[data-testid="customer-link-decision"]')!
    expect(row.getAttribute('data-state')).toBe('gone')
    expect(row.textContent).toContain('Ya no coincide')
  })
})
