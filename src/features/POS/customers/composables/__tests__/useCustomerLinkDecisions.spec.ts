/**
 * linked-customers T2 (board 01, handoff 76 §5.2): the answers are sent right after the customer
 * is saved (they need its id), one by one, each reported in words; a failure keeps the customer
 * and offers «Reintentar»; «Traer sus datos» is offered only for a link with read access.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useCustomerLinkDecisions } from '../useCustomerLinkDecisions'
import { customerLinksApi } from '../../api/customer-links.api'
import type { CustomerDuplicateMatch, LinkedDecisionDraft } from '../../interfaces/customer-links.types'

vi.mock('../../api/customer-links.api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/customer-links.api')>()
  return { ...actual, customerLinksApi: { decide: vi.fn(), duplicateCheck: vi.fn() } }
})

const match = (over: Partial<CustomerDuplicateMatch>): CustomerDuplicateMatch => ({
  tenantId: 'n', branchName: 'Sucursal Norte', customerId: 'c-n', customerName: 'Roberto Pérez Gómez',
  matchedBy: ['PHONE'], access: 'EDIT', decision: null, matchToken: 'tok-n', linkable: true, linkReason: null, ...over,
})
const norte = match({})
const sur = match({ tenantId: 's', branchName: 'Sucursal Sur', customerId: 'c-s', customerName: 'Roberto Pérez Ruiz', matchToken: 'tok-s' })
const poniente = match({ tenantId: 'p', branchName: 'Sucursal Poniente', customerId: null, customerName: 'Roberto P.', access: 'NONE', matchToken: 'tok-p' })

const toast = { add: vi.fn() }
const onChanged = vi.fn()

beforeEach(() => {
  vi.mocked(customerLinksApi.decide).mockReset()
  vi.mocked(customerLinksApi.duplicateCheck).mockReset()
  toast.add.mockReset()
  onChanged.mockReset()
})

describe('useCustomerLinkDecisions', () => {
  it('sends each answer with the visible id, or the match token without access', async () => {
    vi.mocked(customerLinksApi.decide).mockResolvedValue({ status: 'LINKED', groupId: 'g', decisionId: null })
    const decisions = useCustomerLinkDecisions({ toast, onChanged })
    const drafts: LinkedDecisionDraft[] = [{ match: norte, answer: 'SAME' }, { match: poniente, answer: 'LATER' }]
    await decisions.send('c-1', drafts)
    expect(vi.mocked(customerLinksApi.decide).mock.calls.map((call) => call[0])).toEqual([
      { customerId: 'c-1', other: { tenantId: 'n', customerId: 'c-n' }, answer: 'SAME' },
      { customerId: 'c-1', other: { tenantId: 'p', matchToken: 'tok-p' }, answer: 'LATER' },
    ])
    expect(onChanged).toHaveBeenCalledWith('c-1')
  })

  it('all saved and nothing to bring: one toast that says each result in words, no dialog', async () => {
    vi.mocked(customerLinksApi.decide)
      .mockResolvedValueOnce({ status: 'DISTINCT', groupId: null, decisionId: 'd' })
      .mockResolvedValueOnce({ status: 'PENDING', groupId: null, decisionId: 'd2' })
      .mockResolvedValueOnce({ status: 'LINKED', groupId: 'g', decisionId: null })
    const decisions = useCustomerLinkDecisions({ toast, onChanged })
    await decisions.send('c-1', [
      { match: sur, answer: 'DISTINCT' },
      { match: norte, answer: 'LATER' },
      { match: poniente, answer: 'SAME' },
    ])
    expect(decisions.open.value).toBe(false)
    expect(toast.add).toHaveBeenCalledWith({
      title: 'Respuestas guardadas',
      description:
        'Roberto Pérez Ruiz (Sucursal Sur) quedó como otro cliente. Roberto Pérez Gómez (Sucursal Norte) quedó en Posibles duplicados. Se vinculó con Roberto P. (Sucursal Poniente). Las dos fichas dicen «Mismo cliente».',
      color: 'success',
    })
  })

  it('a link with read access opens the results with «Traer sus datos»', async () => {
    vi.mocked(customerLinksApi.decide).mockResolvedValue({ status: 'LINKED', groupId: 'g', decisionId: null })
    const decisions = useCustomerLinkDecisions({ toast, onChanged })
    await decisions.send('c-1', [{ match: norte, answer: 'SAME' }])
    expect(decisions.open.value).toBe(true)
    expect(decisions.outcomes.value).toEqual([
      expect.objectContaining({ state: 'done', canBring: true, text: 'Se vinculó con Roberto Pérez Gómez (Sucursal Norte). Las dos fichas dicen «Mismo cliente».' }),
    ])
    expect(toast.add).not.toHaveBeenCalled()
  })

  it('a refusal is said in words and not offered again', async () => {
    vi.mocked(customerLinksApi.decide).mockRejectedValueOnce({ response: { status: 409, data: { code: 'GROUP_CONFLICT' } } })
    const decisions = useCustomerLinkDecisions({ toast, onChanged })
    await decisions.send('c-1', [{ match: poniente, answer: 'SAME' }])
    expect(decisions.outcomes.value[0]).toMatchObject({
      state: 'failed', retryable: false, text: 'No se pudo vincular: quedarían dos clientes de la misma sucursal juntos.',
    })
    expect(decisions.summary.value).toBe('Se guardó el cliente. 1 respuesta no se pudo guardar.')
    await decisions.retry(decisions.outcomes.value[0]!.key)
    expect(customerLinksApi.decide).toHaveBeenCalledTimes(1)
  })

  it('a failure keeps the customer, says why in words and can be retried', async () => {
    vi.mocked(customerLinksApi.decide)
      .mockRejectedValueOnce({ response: { status: 409, data: { code: 'LINKED_CONCURRENT_UPDATE' } } })
      .mockResolvedValueOnce({ status: 'LINKED', groupId: 'g', decisionId: null })
    const decisions = useCustomerLinkDecisions({ toast, onChanged })
    await decisions.send('c-1', [{ match: poniente, answer: 'SAME' }])
    expect(decisions.open.value).toBe(true)
    const [failed] = decisions.outcomes.value
    expect(failed).toMatchObject({ state: 'failed', retryable: true, text: 'Otra persona estaba cambiando estos clientes al mismo tiempo. No se guardó nada.' })
    expect(decisions.summary.value).toBe('Se guardó el cliente. 1 respuesta no se pudo guardar; puedes reintentar.')
    await decisions.retry(failed!.key)
    expect(decisions.outcomes.value[0]).toMatchObject({ state: 'done', canBring: false })
    expect(decisions.summary.value).toBe('Se guardaron todas las respuestas.')
  })

  it('nothing to send does nothing', async () => {
    const decisions = useCustomerLinkDecisions({ toast, onChanged })
    await decisions.send('c-1', [])
    expect(customerLinksApi.decide).not.toHaveBeenCalled()
    expect(toast.add).not.toHaveBeenCalled()
    expect(onChanged).not.toHaveBeenCalled()
  })

  // T4 · L8 L4: never an empty matchToken.
  it('a hidden match without a token is not sent: it says so and offers «Revisar de nuevo»', async () => {
    const decisions = useCustomerLinkDecisions({ toast, onChanged })
    await decisions.send('c-1', [{ match: { ...poniente, matchToken: null }, answer: 'LATER' }], 'Roberto', contact)
    expect(customerLinksApi.decide).not.toHaveBeenCalled()
    expect(decisions.open.value).toBe(true)
    expect(decisions.outcomes.value[0]).toMatchObject({ state: 'failed', retryable: false, recheck: true })
    expect(decisions.outcomes.value[0]!.text).toBe('No se envió tu respuesta sobre Roberto P. (Sucursal Poniente): la revisión no trajo cómo identificarlo. Revisa de nuevo para responder.')
  })

  // T4 · L8 L5: 410 MATCH_TOKEN_EXPIRED → a direct «Revisar de nuevo» for that customer, then answer again.
  it('an expired token re-runs the check for the saved customer and lets the person answer again', async () => {
    vi.mocked(customerLinksApi.decide)
      .mockRejectedValueOnce({ response: { status: 410, data: { code: 'MATCH_TOKEN_EXPIRED' } } })
      .mockResolvedValueOnce({ status: 'DISTINCT', groupId: null, decisionId: 'd' })
    const fresh = { ...poniente, matchToken: 'tok-fresh' }
    vi.mocked(customerLinksApi.duplicateCheck).mockResolvedValue([sur, fresh])
    const decisions = useCustomerLinkDecisions({ toast, onChanged })
    await decisions.send('c-1', [{ match: poniente, answer: 'DISTINCT' }], 'Roberto', contact)
    const [expired] = decisions.outcomes.value
    expect(expired).toMatchObject({ state: 'failed', recheck: true, retryable: false, text: 'La revisión venció. Revisa de nuevo para responder.' })

    await decisions.recheck(expired!.key)
    expect(customerLinksApi.duplicateCheck).toHaveBeenCalledWith({ ...contact, customerId: 'c-1' })
    expect(decisions.outcomes.value[0]).toMatchObject({ state: 'ask', text: 'Sigue coincidiendo con Roberto P. (Sucursal Poniente). ¿Es la misma persona?' })
    expect(decisions.outcomes.value[0]!.draft.match.matchToken).toBe('tok-fresh')

    await decisions.answer(decisions.outcomes.value[0]!.key, 'DISTINCT')
    expect(vi.mocked(customerLinksApi.decide).mock.calls[1]![0]).toEqual({
      customerId: 'c-1', other: { tenantId: 'p', matchToken: 'tok-fresh' }, answer: 'DISTINCT',
    })
    expect(decisions.outcomes.value[0]).toMatchObject({ state: 'done', text: 'Roberto P. (Sucursal Poniente) quedó como otro cliente.' })
    expect(onChanged).toHaveBeenCalledTimes(2)
  })

  it('«Revisar de nuevo» says when they no longer match, and when the check fails', async () => {
    vi.mocked(customerLinksApi.decide).mockRejectedValue({ response: { status: 410, data: { code: 'MATCH_TOKEN_EXPIRED' } } })
    vi.mocked(customerLinksApi.duplicateCheck).mockRejectedValueOnce(new Error('500')).mockResolvedValueOnce([])
    const decisions = useCustomerLinkDecisions({ toast, onChanged })
    await decisions.send('c-1', [{ match: poniente, answer: 'LATER' }], 'Roberto', contact)
    const key = decisions.outcomes.value[0]!.key
    await decisions.recheck(key)
    expect(decisions.outcomes.value[0]).toMatchObject({ state: 'failed', recheck: true, text: 'No se pudo revisar de nuevo. Inténtalo en un momento.' })
    await decisions.recheck(key)
    expect(decisions.outcomes.value[0]).toMatchObject({ state: 'gone', recheck: false, text: 'Roberto P. (Sucursal Poniente) ya no coincide: no hay nada que decidir.' })
  })

  it('without the saved contact there is no «Revisar de nuevo»', async () => {
    vi.mocked(customerLinksApi.decide).mockRejectedValue({ response: { status: 410, data: { code: 'MATCH_TOKEN_EXPIRED' } } })
    const decisions = useCustomerLinkDecisions({ toast, onChanged })
    await decisions.send('c-1', [{ match: poniente, answer: 'LATER' }])
    expect(decisions.outcomes.value[0]).toMatchObject({ state: 'failed', recheck: false })
  })
})

const contact = { phoneCountryCode: '+52', phone: '5512345678', email: 'roberto@mail.mx' }
