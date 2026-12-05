/* eslint-disable @typescript-eslint/ban-ts-comment */
// @ts-nocheck — mounted SFC spec (repo convention; vitest resolves `.vue` through
// the Vue plugin while the plain TS server used by tooling cannot).
// CashCustodyDiscovery: access-not-empty, recipient-only receipt, FLOAT vs
// WITHDRAWAL, received != declared validity, and the no-reservation copy.
import { describe, expect, it } from 'vitest'
import { mountWithUApp } from '@/test/mountWithUApp'
import { nextTick, reactive } from 'vue'
import CashCustodyDiscovery from '../CashCustodyDiscovery.vue'

const PENDING = [
  {
    id: 'h-1',
    sessionId: 's-1',
    kind: 'FLOAT',
    declaredCents: 30000,
    receivedCents: null,
    senderUserId: 'sender-1',
    receiverUserId: 'me',
    declaredAt: '2026-10-07T20:05:00.000Z',
    receivedAt: null,
    sourceRegisterId: 'r-1',
    sourceDrawerReleasedAt: null,
  },
  {
    id: 'h-2',
    sessionId: 's-2',
    kind: 'WITHDRAWAL',
    declaredCents: 12000,
    receivedCents: null,
    senderUserId: 'sender-1',
    receiverUserId: 'someone-else',
    declaredAt: '2026-10-07T20:00:00.000Z',
    receivedAt: null,
  },
]

const ELIGIBLE = [
  {
    id: 'f-1',
    sessionId: 's-3',
    kind: 'FLOAT',
    declaredCents: 30000,
    receivedCents: 29500,
    senderUserId: 'sender-1',
    receiverUserId: 'me',
    declaredAt: '2026-10-07T19:00:00.000Z',
    receivedAt: '2026-10-07T19:10:00.000Z',
    sourceRegisterId: 'r-other',
    sourceDrawerReleasedAt: '2026-10-07T19:30:00.000Z',
  },
]

function mountDiscovery(props = {}) {
  return mountWithUApp(CashCustodyDiscovery, {
    props: {
      allowed: true,
      currentUserId: 'me',
      canReceive: true,
      ...props,
    },
  })
}

describe('CashCustodyDiscovery · access state', () => {
  it('keeps the section heading visible by default and only for assistive tech when the page names it', () => {
    const shown = mountDiscovery()
    expect(shown.get('.cash-list-title').text()).toBe('Mi custodia pendiente')
    expect(shown.get('.cash-list-title').classes()).not.toContain('sr-only')

    const quiet = mountDiscovery({ showHeading: false })
    // The heading stays in the outline (h1 → h2) but is not a third visible text level.
    expect(quiet.get('.cash-list-title').text()).toBe('Mi custodia pendiente')
    expect(quiet.get('.cash-list-title').classes()).toContain('sr-only')
  })

  it('shows the missing-grant copy instead of an empty page without read:CashHandover', () => {
    const wrapper = mountWithUApp(CashCustodyDiscovery, { props: { allowed: false } })
    expect(wrapper.find('[data-testid="cash-custody-forbidden"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="cash-custody-empty"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="cash-custody-refresh"]').exists()).toBe(false)
  })

  it('names the missing access on the shared forbidden state', () => {
    const wrapper = mountWithUApp(CashCustodyDiscovery, { props: { allowed: false } })
    expect(wrapper.get('.hf-empty-state[data-kind="forbidden"]').exists()).toBe(true)
    expect(wrapper.text()).not.toContain('read:CashHandover')
  })
})

describe('CashCustodyDiscovery · four states (S10)', () => {
  it('empty: "No hay entregas pendientes" on the shared empty state, with no action', () => {
    const wrapper = mountDiscovery()
    const state = wrapper.get('.hf-empty-state[data-kind="empty"]')
    expect(state.text()).toContain('No hay entregas pendientes')
    expect(wrapper.find('[data-testid="empty-state-action"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="cash-custody-empty"]').exists()).toBe(true)
  })

  it('loading: renders a skeleton shaped like the cards and no content', () => {
    const wrapper = mountDiscovery({ loading: true })
    const loading = wrapper.get('[data-testid="cash-custody-loading"]')
    expect(loading.attributes('aria-busy')).toBe('true')
    expect(wrapper.find('[data-testid="cash-custody-pending"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="cash-custody-empty"]').exists()).toBe(false)
    // Two card-shaped placeholders (badge, amount, meta line, fields), not plain boxes.
    const cards = loading.findAll('.cash-card')
    expect(cards).toHaveLength(2)
    expect(cards[0]!.findAll('.animate-pulse').length).toBeGreaterThanOrEqual(5)
  })

  it('error: the default state is a title and Reintentar, with no repeated sentence', () => {
    const wrapper = mountDiscovery({ error: true })
    const state = wrapper.get('[data-testid="cash-custody-error"]')
    expect(state.text()).toContain('No se pudo cargar tu custodia')
    expect(state.text()).not.toContain('Reintenta.')
    expect(state.find('p').exists()).toBe(true)
    expect(state.findAll('p')).toHaveLength(1)
  })

  it('error: shows the message with Reintentar that asks for a refresh', async () => {
    const wrapper = mountDiscovery({ error: true, errorMessage: 'Falla de red' })
    const state = wrapper.get('[data-testid="cash-custody-error"]')
    expect(state.attributes('role')).toBe('alert')
    expect(state.text()).toContain('Falla de red')
    await wrapper.get('[data-testid="empty-state-action"]').trigger('click')
    expect(wrapper.emitted('refresh')).toEqual([[]])
  })

  it('data: a card per handover with the kind badge, the declared money and no ids', () => {
    const wrapper = mountDiscovery({ pendingHandovers: PENDING })
    const badge = wrapper.get('[data-testid="cash-custody-kind-h-1"]')
    expect(badge.classes()).toContain('hf-status-badge')
    expect(badge.attributes('data-tone')).toBe('info')
    expect(wrapper.get('[data-testid="cash-custody-kind-h-2"]').attributes('data-tone')).toBe(
      'neutral',
    )
    expect(wrapper.text()).not.toMatch(/\bh-1\b|\bh-2\b|Entrega h/)
    expect(wrapper.text()).not.toContain('Se confirma al recibir')
  })
})

describe('CashCustodyDiscovery · receipt is recipient-only', () => {
  it('offers the receipt action ONLY for the designated recipient', () => {
    const wrapper = mountDiscovery({ pendingHandovers: PENDING })

    // h-1 is addressed to the current user → actionable.
    expect(wrapper.find('[data-testid="cash-custody-receive-h-1"]').exists()).toBe(true)
    // h-2 is addressed to someone else → explanation, never an action.
    expect(wrapper.find('[data-testid="cash-custody-receive-h-2"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="cash-custody-not-mine-h-2"]').exists()).toBe(true)
  })

  it('hides the receipt action without update:CashHandover', () => {
    const wrapper = mountDiscovery({ pendingHandovers: PENDING, canReceive: false })
    expect(wrapper.find('[data-testid="cash-custody-receive-h-1"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="cash-custody-receive-forbidden-h-1"]').exists()).toBe(true)
  })

  it('emits the explicit received amount the recipient declares', async () => {
    const wrapper = mountDiscovery({ pendingHandovers: PENDING })

    await wrapper.get('[data-testid="cash-custody-received-input-h-1"]').setValue('295.00')
    await wrapper
      .get('[data-testid="cash-custody-received-notes-h-1"]')
      .setValue('Recibido completo')
    await wrapper.get('[data-testid="cash-custody-receive-h-1"]').trigger('click')

    expect(wrapper.emitted('receive')).toEqual([
      [{ id: 'h-1', receivedCents: 29500, notes: 'Recibido completo' }],
    ])
  })

  it('rejects a fraction beyond two decimals instead of coercing it', async () => {
    const wrapper = mountDiscovery({ pendingHandovers: PENDING })
    await wrapper.get('[data-testid="cash-custody-received-input-h-1"]').setValue('295.555')
    await wrapper.get('[data-testid="cash-custody-receive-h-1"]').trigger('click')

    expect(wrapper.emitted('receive')).toBeUndefined()
    expect(wrapper.find('[data-testid="cash-custody-local-error"]').exists()).toBe(true)
  })

  it('separates the declared amount from what the recipient actually receives', () => {
    const wrapper = mountDiscovery({ pendingHandovers: PENDING })
    const card = wrapper.get('[data-testid="cash-custody-pending-h-1"]')
    expect(card.get('[data-testid="cash-custody-declared-h-1"]').text()).toMatch(/300[.,]00/)
    expect(card.text()).toMatch(/declarado/i)
    expect(card.get('[data-testid="cash-custody-received-input-h-1"]').exists()).toBe(true)
    // The declared amount is never presented as the amount already received.
    expect(card.get('[data-testid="cash-custody-declared-h-1"]').text()).not.toMatch(/recibido/i)
  })

  it('distinguishes a fondo from a retiro, in Spanish', () => {
    const wrapper = mountDiscovery({ pendingHandovers: PENDING })
    expect(wrapper.get('[data-testid="cash-custody-kind-h-1"]').text()).toBe('Fondo')
    expect(wrapper.get('[data-testid="cash-custody-kind-h-2"]').text()).toBe('Retiro')
  })
})

describe('CashCustodyDiscovery · eligible FLOAT is a hint', () => {
  it('shows the RECEIVED amount and accepts it differing from the declared one', () => {
    const wrapper = mountDiscovery({ eligibleFloat: ELIGIBLE })
    const received = wrapper.get('[data-testid="cash-custody-float-received-f-1"]').text()
    expect(received).toMatch(/295[.,]00/)
    expect(wrapper.get('[data-testid="cash-custody-float-f-1"]').text()).toMatch(/300[.,]00/)
  })

  it('displays an unreleased source drawer rather than filtering the FLOAT', () => {
    const wrapper = mountDiscovery({
      registerId: 'r-1',
      eligibleFloat: [{ ...ELIGIBLE[0], sourceRegisterId: 'r-1', sourceDrawerReleasedAt: null }],
    })
    const advisory = wrapper.get('[data-testid="cash-custody-float-drawer-f-1"]')
    expect(advisory.text()).toMatch(/misma caja/i)
  })

  it('never marks anything as reserved and ships no help paragraph (CR6)', () => {
    const wrapper = mountDiscovery({ eligibleFloat: ELIGIBLE })
    const text = wrapper.text().toLowerCase()
    expect(text).not.toContain('reservado')
    expect(text).not.toContain('no una reserva')
  })

  it('says «Declarado» only when it differs from the received amount (CR6)', () => {
    const differs = mountDiscovery({ eligibleFloat: ELIGIBLE })
    expect(differs.find('[data-testid="cash-custody-float-declared-f-1"]').exists()).toBe(true)

    const same = mountDiscovery({ eligibleFloat: [{ ...ELIGIBLE[0], receivedCents: 30000 }] })
    expect(same.find('[data-testid="cash-custody-float-declared-f-1"]').exists()).toBe(false)
    expect(same.get('[data-testid="cash-custody-float-f-1"]').text()).not.toMatch(/declarado/i)
  })

  it('shows when the fondo was received as a short date (CR6)', () => {
    const wrapper = mountDiscovery({ eligibleFloat: ELIGIBLE })
    const meta = wrapper.get('[data-testid="cash-custody-float-received-at-f-1"]')
    expect(meta.text()).toMatch(/^Recibido el \d{1,2} \w+/)
    expect(meta.text()).not.toContain('2026-10-07T')
    expect(meta.get('time').attributes('datetime')).toBe('2026-10-07T19:10:00.000Z')
  })
})

describe('CashCustodyDiscovery · pending card presentation (T3 CR1–CR5)', () => {
  it('CR1: labels the declared amount right next to it', () => {
    const wrapper = mountDiscovery({ pendingHandovers: PENDING })
    const amount = wrapper.get('[data-testid="cash-custody-amount-h-1"]')
    expect(amount.get('dt').text()).toBe('Declarado')
    expect(amount.get('dt').classes()).not.toContain('sr-only')
    expect(amount.get('dd').text()).toMatch(/300[.,]00/)
  })

  it('CR2: a meta line says when it was handed over, as a short date', () => {
    const wrapper = mountDiscovery({ pendingHandovers: PENDING })
    const meta = wrapper.get('[data-testid="cash-custody-declared-at-h-1"]')
    expect(meta.text()).toMatch(/^Entregado el \d{1,2} \w+/)
    expect(meta.get('time').attributes('datetime')).toBe('2026-10-07T20:05:00.000Z')
  })

  it('CR3: the note hint appears only once the received amount differs', async () => {
    const wrapper = mountDiscovery({ pendingHandovers: PENDING })
    const hint = '[data-testid="cash-custody-received-note-hint-h-1"]'
    expect(wrapper.find(hint).exists()).toBe(false)

    await wrapper.get('[data-testid="cash-custody-received-input-h-1"]').setValue('300.00')
    expect(wrapper.find(hint).exists()).toBe(false)

    await wrapper.get('[data-testid="cash-custody-received-input-h-1"]').setValue('290.00')
    expect(wrapper.get(hint).text()).toMatch(/nota/i)
  })

  it('CR4: a missing note is reported on its own card and marks the note field invalid', async () => {
    const wrapper = mountDiscovery({
      pendingHandovers: [PENDING[0], { ...PENDING[1], receiverUserId: 'me' }],
    })
    await wrapper.get('[data-testid="cash-custody-received-input-h-1"]').setValue('290.00')
    await wrapper.get('[data-testid="cash-custody-receive-h-1"]').trigger('click')

    const card = wrapper.get('[data-testid="cash-custody-pending-h-1"]')
    const error = card.get('[data-testid="cash-custody-local-error"]')
    // The card's summary is the alert; the inline message repeats it quietly.
    const summary = card.get('[data-testid="cash-custody-summary-h-1"]')
    expect(summary.attributes('role')).toBe('alert')
    expect(summary.get('a').text()).toBe(error.text())
    const notes = card.get('[data-testid="cash-custody-received-notes-h-1"]')
    expect(notes.attributes('aria-invalid')).toBe('true')
    // The message is the note field's own error, linked to the field.
    const described = card.get(`#${notes.attributes('aria-describedby')}`)
    expect(described.text()).toBe(error.text())
    expect(error.text()).toMatch(/nota/i)
    // The other card stays clean.
    const other = wrapper.get('[data-testid="cash-custody-pending-h-2"]')
    expect(other.find('[data-testid="cash-custody-local-error"]').exists()).toBe(false)
    expect(
      other.get('[data-testid="cash-custody-received-notes-h-2"]').attributes('aria-invalid'),
    ).not.toBe('true')
  })

  it('CR4: an unreadable amount marks the amount field invalid, not the note', async () => {
    const wrapper = mountDiscovery({ pendingHandovers: PENDING })
    await wrapper.get('[data-testid="cash-custody-received-input-h-1"]').setValue('abc')
    await wrapper.get('[data-testid="cash-custody-receive-h-1"]').trigger('click')
    const card = wrapper.get('[data-testid="cash-custody-pending-h-1"]')
    expect(
      card.get('[data-testid="cash-custody-received-input-h-1"]').attributes('aria-invalid'),
    ).toBe('true')
    expect(
      card.get('[data-testid="cash-custody-received-notes-h-1"]').attributes('aria-invalid'),
    ).not.toBe('true')
  })

  it('CR5: the receipt fields stack full width below sm and sit on one row from sm', () => {
    const wrapper = mountDiscovery({ pendingHandovers: PENDING })
    const fields = wrapper.get('[data-testid="cash-custody-fields-h-1"]')
    expect(fields.classes()).toContain('grid')
    expect(fields.classes().some((c) => c.startsWith('sm:grid-cols-'))).toBe(true)
    expect(fields.classes()).not.toContain('flex-wrap')
    expect(wrapper.get('[data-testid="cash-custody-receive-h-1"]').classes()).toContain('w-full')
  })
})

describe('CashCustodyDiscovery · received money is entered in pesos', () => {
  it('converts received pesos to exact integer cents in the emitted body', async () => {
    const wrapper = mountDiscovery({ pendingHandovers: PENDING })
    await wrapper
      .get('[data-testid="cash-custody-received-notes-h-1"]')
      .setValue('Diferencia aceptada')

    await wrapper.get('[data-testid="cash-custody-received-input-h-1"]').setValue('350.25')
    await wrapper.get('[data-testid="cash-custody-receive-h-1"]').trigger('click')
    expect(wrapper.emitted('receive')?.[0]?.[0]?.receivedCents).toBe(35025)

    await wrapper.get('[data-testid="cash-custody-received-input-h-1"]').setValue('0.01')
    await wrapper.get('[data-testid="cash-custody-receive-h-1"]').trigger('click')
    expect(wrapper.emitted('receive')?.[1]?.[0]?.receivedCents).toBe(1)
  })

  it('requires a note when the received amount differs from the declared one', async () => {
    const wrapper = mountDiscovery({ pendingHandovers: PENDING })
    await wrapper.get('[data-testid="cash-custody-received-input-h-1"]').setValue('300.01')
    await wrapper.get('[data-testid="cash-custody-receive-h-1"]').trigger('click')
    expect(wrapper.emitted('receive')).toBeUndefined()
    expect(wrapper.find('[data-testid="cash-custody-local-error"]').exists()).toBe(true)

    await wrapper
      .get('[data-testid="cash-custody-received-notes-h-1"]')
      .setValue('Faltante de un centavo')
    await wrapper.get('[data-testid="cash-custody-receive-h-1"]').trigger('click')
    expect(wrapper.emitted('receive')).toEqual([
      [{ id: 'h-1', receivedCents: 30001, notes: 'Faltante de un centavo' }],
    ])
  })

  it('needs no difference note when the received amount equals the declared one', async () => {
    const wrapper = mountDiscovery({ pendingHandovers: PENDING })
    await wrapper.get('[data-testid="cash-custody-received-input-h-1"]').setValue('300.00')
    await wrapper.get('[data-testid="cash-custody-receive-h-1"]').trigger('click')
    expect(wrapper.emitted('receive')).toEqual([[{ id: 'h-1', receivedCents: 30000 }]])
  })

  it('accepts an explicit zero received amount and treats a blank as missing, never zero', async () => {
    const zero = mountDiscovery({ pendingHandovers: PENDING })
    await zero.get('[data-testid="cash-custody-received-input-h-1"]').setValue('0')
    await zero
      .get('[data-testid="cash-custody-received-notes-h-1"]')
      .setValue('Sin efectivo recibido')
    await zero.get('[data-testid="cash-custody-receive-h-1"]').trigger('click')
    expect(zero.emitted('receive')).toEqual([
      [{ id: 'h-1', receivedCents: 0, notes: 'Sin efectivo recibido' }],
    ])

    const blank = mountDiscovery({ pendingHandovers: PENDING })
    await blank.get('[data-testid="cash-custody-received-input-h-1"]').setValue('')
    await blank.get('[data-testid="cash-custody-receive-h-1"]').trigger('click')
    expect(blank.emitted('receive')).toBeUndefined()
    expect(blank.find('[data-testid="cash-custody-local-error"]').exists()).toBe(true)
  })

  it('rejects over-precision, exponent, negative and overflow received amounts without emitting', async () => {
    for (const value of ['295.555', '1e2', '-1', '21474836.48']) {
      const wrapper = mountDiscovery({ pendingHandovers: PENDING })
      await wrapper.get('[data-testid="cash-custody-received-input-h-1"]').setValue(value)
      await wrapper.get('[data-testid="cash-custody-receive-h-1"]').trigger('click')
      expect(wrapper.emitted('receive')).toBeUndefined()
      expect(wrapper.find('[data-testid="cash-custody-local-error"]').exists()).toBe(true)
    }
  })

  it('does not ask for centavos in the receipt entry', () => {
    const wrapper = mountDiscovery({ pendingHandovers: PENDING })
    expect(wrapper.text()).not.toMatch(/centavos/i)
    expect(
      wrapper.get('[data-testid="cash-custody-received-input-h-1"]').attributes('inputmode'),
    ).toBe('decimal')
  })
})

describe('CashCustodyDiscovery · display fields (T12)', () => {
  const NAMED = {
    senderDisplayName: 'Ana Cajera',
    sourceRegisterName: 'Caja Mostrador 2',
    notes: 'Entrego todo el efectivo',
  }

  it('says who handed the cash over and from which register on the date line', () => {
    const wrapper = mountDiscovery({ pendingHandovers: [{ ...PENDING[1], ...NAMED }] })
    const line = wrapper.get('[data-testid="cash-custody-declared-at-h-2"]').text()
    expect(line).toContain('Entregado el')
    expect(line).toContain('de Ana Cajera · Caja Mostrador 2')
  })

  it("shows the sender's notes on a pending card", () => {
    const wrapper = mountDiscovery({ pendingHandovers: [{ ...PENDING[1], ...NAMED }] })
    expect(wrapper.get('[data-testid="cash-custody-notes-h-2"]').text()).toContain(
      'Entrego todo el efectivo',
    )
  })

  it('gives a fondo the same origin and notes', () => {
    const wrapper = mountDiscovery({ eligibleFloat: [{ ...ELIGIBLE[0], ...NAMED }] })
    expect(wrapper.get('[data-testid="cash-custody-float-received-at-f-1"]').text()).toContain(
      'de Ana Cajera · Caja Mostrador 2',
    )
    expect(wrapper.get('[data-testid="cash-custody-float-notes-f-1"]').text()).toContain(
      'Entrego todo el efectivo',
    )
  })

  it('shows nothing for missing names or notes: no placeholder, no id', () => {
    const wrapper = mountDiscovery({
      pendingHandovers: [
        { ...PENDING[1], senderDisplayName: null, sourceRegisterName: null, notes: null },
      ],
      eligibleFloat: [ELIGIBLE[0]],
    })
    const line = wrapper.get('[data-testid="cash-custody-declared-at-h-2"]').text()
    expect(line).not.toContain('·')
    expect(line).not.toMatch(/\bde\s*$/)
    expect(wrapper.find('[data-testid="cash-custody-notes-h-2"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="cash-custody-float-notes-f-1"]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('sender-1')
    expect(wrapper.text()).not.toContain('r-other')
  })
})

describe('CashCustodyDiscovery · receive cards (direction A)', () => {
  it('links the card summary to the field in error and focuses it', async () => {
    const wrapper = mountWithUApp(CashCustodyDiscovery, {
      props: { allowed: true, currentUserId: 'me', canReceive: true, pendingHandovers: PENDING },
      attachTo: document.body,
    })
    await wrapper.get('[data-testid="cash-custody-received-input-h-1"]').setValue('abc')
    await wrapper.get('[data-testid="cash-custody-receive-h-1"]').trigger('click')
    await new Promise((resolve) => setTimeout(resolve, 0))

    const summary = wrapper.get('[data-testid="cash-custody-summary-h-1"]')
    const input = wrapper.get('[data-testid="cash-custody-received-input-h-1"]')
    expect(summary.get('a').attributes('href')).toBe(`#${input.attributes('id')}`)
    expect(document.activeElement).toBe(summary.element)
    expect(wrapper.findAll('[data-testid="cash-custody-local-error"]')).toHaveLength(1)
  })

  it('names the typed amount in the receive button (never an amount before typing, CAJA-14) and the kind in the card title', async () => {
    const wrapper = mountWithUApp(CashCustodyDiscovery, {
      props: { allowed: true, currentUserId: 'me', canReceive: true, pendingHandovers: PENDING },
    })
    expect(wrapper.get('[data-testid="cash-custody-receive-h-1"]').text()).toBe('Recibir')
    await wrapper.get('[data-testid="cash-custody-received-input-h-1"]').setValue('300')
    expect(wrapper.get('[data-testid="cash-custody-receive-h-1"]').text()).toMatch(/Recibir \$300\.00/)
    expect(wrapper.get('[data-testid="cash-custody-pending-h-1"]').text()).toContain('Fondo para el siguiente turno')
  })

  it('announces a receipt once the in-flight item leaves the pending list', async () => {
    const props = reactive({
      allowed: true,
      currentUserId: 'me',
      canReceive: true,
      pendingHandovers: PENDING,
      receivingId: 'h-1',
    })
    const wrapper = mountWithUApp(CashCustodyDiscovery, { props })
    props.pendingHandovers = [PENDING[1]]
    props.receivingId = null
    await nextTick()
    const status = wrapper.get('[data-testid="cash-custody-status"]')
    expect(status.attributes('role')).toBe('status')
    expect(status.text()).toMatch(/Recibiste \$300\.00/)
  })

  it('stays silent when the receipt failed and the item is still pending', async () => {
    const props = reactive({ allowed: true, currentUserId: 'me', canReceive: true, pendingHandovers: PENDING, receivingId: 'h-1' })
    const wrapper = mountWithUApp(CashCustodyDiscovery, { props })
    props.receivingId = null
    await nextTick()
    expect(wrapper.get('[data-testid="cash-custody-status"]').text()).toBe('')
  })
})

describe('CashCustodyDiscovery · audit wave 1 (CAJA-14)', () => {
  it('confirms a receipt visibly, naming who handed it over and from which register', async () => {
    const named = [{ ...PENDING[0], senderDisplayName: 'Audit Cajero', sourceRegisterName: 'Audit Caja A' }, PENDING[1]]
    const props = reactive({ allowed: true, currentUserId: 'me', canReceive: true, pendingHandovers: named, receivingId: 'h-1' })
    const wrapper = mountWithUApp(CashCustodyDiscovery, { props })
    props.pendingHandovers = [PENDING[1]]
    props.receivingId = null
    await nextTick()
    const status = wrapper.get('[data-testid="cash-custody-status"]')
    expect(status.classes()).not.toContain('sr-only')
    expect(status.text()).toBe('Recibiste $300.00 de Audit Cajero (Audit Caja A): fondo para el siguiente turno.')
  })
})
