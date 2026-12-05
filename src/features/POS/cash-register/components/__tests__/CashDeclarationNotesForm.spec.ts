/* eslint-disable @typescript-eslint/ban-ts-comment */
// @ts-nocheck — mounted SFC spec (repo convention; vitest resolves `.vue` through
// the Vue plugin while the plain TS server used by tooling cannot).
// CashDeclarationNotesForm: append-only note after the declaration; one error
// summary plus the same message under the field; a polite status on success.
import { describe, expect, it } from 'vitest'
import { mountWithUApp } from '@/test/mountWithUApp'
import { nextTick, reactive } from 'vue'
import CashDeclarationNotesForm from '../CashDeclarationNotesForm.vue'

describe('CashDeclarationNotesForm', () => {
  it('emits the trimmed note and clears the field', async () => {
    const wrapper = mountWithUApp(CashDeclarationNotesForm, {})
    await wrapper.get('[data-testid="cash-declaration-notes-input"]').setValue('  Faltante de 20  ')
    await wrapper.get('form').trigger('submit')
    expect(wrapper.emitted('submit')).toEqual([['Faltante de 20']])
    expect(wrapper.get('[data-testid="cash-declaration-notes-input"]').element.value).toBe('')
  })

  it('a blank note shows one focused summary linking to the field and the same message inline', async () => {
    const wrapper = mountWithUApp(CashDeclarationNotesForm, { attachTo: document.body })
    await wrapper.get('form').trigger('submit')
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(wrapper.emitted('submit')).toBeUndefined()
    const summary = wrapper.get('[data-testid="cash-declaration-notes-summary"]')
    expect(summary.attributes('role')).toBe('alert')
    expect(document.activeElement).toBe(summary.element)
    const field = wrapper.get('[data-testid="cash-declaration-notes-input"]')
    expect(summary.get('a').attributes('href')).toBe(`#${field.attributes('id')}`)
    expect(field.attributes('aria-invalid')).toBe('true')
    const inline = wrapper.get('[data-testid="cash-declaration-notes-local-error"]')
    expect(inline.text()).toBe(summary.get('a').text())
    expect(field.attributes('aria-describedby')).toContain(inline.attributes('id'))
  })

  it('shows the server error in the summary only', () => {
    const wrapper = mountWithUApp(CashDeclarationNotesForm, {
      props: { errorMessage: 'No se pudo agregar la nota.' },
    })
    const summary = wrapper.get('[data-testid="cash-declaration-notes-summary"]')
    expect(summary.get('[data-testid="cash-declaration-notes-error"]').text()).toBe(
      'No se pudo agregar la nota.',
    )
    expect(wrapper.text().split('No se pudo agregar la nota.')).toHaveLength(2)
  })

  it('announces the added note through a polite status once the submit settles', async () => {
    const props = reactive({ submitting: true })
    const wrapper = mountWithUApp(CashDeclarationNotesForm, { props })
    props.submitting = false
    await nextTick()
    await new Promise((resolve) => setTimeout(resolve, 5))
    const status = wrapper.get('[data-testid="cash-declaration-notes-status"]')
    expect(status.attributes('role')).toBe('status')
    expect(status.text()).toMatch(/Nota agregada/)
  })

  it('uses a 44px multi-line field and submit', () => {
    const wrapper = mountWithUApp(CashDeclarationNotesForm, {})
    expect(wrapper.get('[data-testid="cash-declaration-notes-input"]').element.tagName).toBe('TEXTAREA')
    expect(wrapper.get('[data-testid="cash-declaration-notes-submit"]').classes()).toContain('min-h-11')
  })
})

// ─── Audit wave 1: CAJA-02 (note required) and CAJA-07 (what was declared) ────
import { formatShortDateTime } from '@/core/shared/utils/dateTime.utils'

function declared(notesRev1, notesRev2) {
  const counts = [
    {
      id: 'd-1', kind: 'DECLARATION', revision: 1, actorUserId: 'cashier-1',
      lines: [{ channelKey: 'CASH', amountCents: 86350 }, { channelKey: 'PM:debit', amountCents: 24900 }],
      denominations: null, notes: notesRev1, createdAt: '2026-12-05T14:57:00.000Z',
    },
  ]
  if (notesRev2 !== undefined) {
    counts.push({ ...counts[0], id: 'd-2', revision: 2, notes: notesRev2, createdAt: '2026-12-05T14:58:00.000Z' })
  }
  return {
    session: { id: 's-1', tenantId: 't', registerId: 'r', status: 'SUBMITTED', cashierUserId: 'cashier-1', openingCents: 50000, frozenAt: null, drawerReleasedAt: null, blind: false, expectedCashCents: 87350, differenceCents: -1000 },
    register: null, movements: [], handovers: [], closing: null,
    channelSnapshot: [
      { channelKey: 'CASH', channelLabel: 'Efectivo', method: 'CASH', expectedCents: 87350 },
      { channelKey: 'PM:debit', channelLabel: 'Tarjeta de débito', method: 'CARD_DEBIT', expectedCents: 24900 },
    ],
    counts,
  }
}

describe('CashDeclarationNotesForm · audit wave 1', () => {
  it('CAJA-07: shows the declared amounts per channel', () => {
    const wrapper = mountWithUApp(CashDeclarationNotesForm, { props: { detail: declared('faltan 10') } })
    const lines = wrapper.get('[data-testid="cash-declaration-declared"]')
    expect(lines.text()).toContain('Efectivo')
    expect(lines.text()).toMatch(/863[.,]50/)
    expect(lines.text()).toContain('Tarjeta de débito')
    expect(lines.text()).toMatch(/249[.,]00/)
  })

  it('CAJA-07: lists every saved note with its time, the original first', () => {
    const wrapper = mountWithUApp(CashDeclarationNotesForm, {
      props: { detail: declared('faltan 10 pesos', 'nota posterior') },
    })
    const items = wrapper.findAll('[data-testid="cash-declaration-note-item"]')
    expect(items).toHaveLength(2)
    expect(items[0].text()).toContain('faltan 10 pesos')
    expect(items[0].text()).toContain(formatShortDateTime('2026-12-05T14:57:00.000Z'))
    expect(items[1].text()).toContain('nota posterior')
  })

  it('CAJA-02: a difference without a note is announced as required, saying who is blocked', () => {
    const wrapper = mountWithUApp(CashDeclarationNotesForm, {
      props: { detail: declared(null), notesRequired: true },
    })
    const warning = wrapper.get('[data-testid="cash-declaration-notes-required"]')
    expect(warning.text()).toContain('diferencia')
    expect(warning.text()).toContain('verificar')
    expect(wrapper.get('[data-testid="cash-declaration-notes-submit"]').text()).toBe('Guardar nota')
  })

  it('without a difference to explain there is no warning', () => {
    const wrapper = mountWithUApp(CashDeclarationNotesForm, { props: { detail: declared(null) } })
    expect(wrapper.find('[data-testid="cash-declaration-notes-required"]').exists()).toBe(false)
  })
})
