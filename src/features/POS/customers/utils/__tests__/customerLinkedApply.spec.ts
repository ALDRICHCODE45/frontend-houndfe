/**
 * linked-customers T4 (S2, S4, S5; handoff 76 §6, board 05): the pure words and rules of
 * «¿Aplicar también en…?» for customers — keys of an edit (never money), values in words, one row
 * per branch with the own-value warning, the redacted phone, targets per preference, results.
 */
import { describe, expect, it } from 'vitest'
import type { CustomerDetail, UpdateCustomerPayload } from '../../interfaces/customer.types'
import type { CustomerLinkedPreview } from '../../interfaces/customer-links.types'
import {
  buildCustomerApplyRows,
  customerApplyResultView,
  customerAutoTargets,
  customerChangeRows,
  customerEditChanges,
  customerTargetsFor,
  linkedCustomerKeyLabel,
  linkedCustomerValueText,
} from '../customerLinkedApply'

const detail = (over: Partial<CustomerDetail> = {}): CustomerDetail =>
  ({
    id: 'c1',
    firstName: 'Roberto',
    lastName: 'Pérez',
    fullName: 'Roberto Pérez',
    phoneCountryCode: '52',
    phone: '5512345678',
    email: 'roberto@mail.mx',
    comments: 'Pide factura',
    globalPriceListId: null,
    globalPriceListName: null,
    businessName: null,
    rfc: null,
    fiscalRegime: null,
    fiscalZipCode: null,
    billingStreet: null,
    billingExteriorNumber: null,
    billingInteriorNumber: null,
    billingZipCode: null,
    billingNeighborhood: null,
    billingMunicipality: null,
    billingCity: null,
    billingState: null,
    isTrusted: false,
    addresses: [],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...over,
  }) as unknown as CustomerDetail

const payload = (over: Partial<UpdateCustomerPayload> = {}): UpdateCustomerPayload => ({
  firstName: 'Roberto',
  lastName: 'Pérez',
  phoneCountryCode: '+52',
  phone: '5512345678',
  email: 'roberto@mail.mx',
  comments: 'Pide factura',
  globalPriceListId: undefined,
  isTrusted: true,
  ...over,
})

describe('customerEditChanges (§6.1 keys of an edit)', () => {
  it('lists only the changed keys, phone as one key, never money (isTrusted)', () => {
    const { changes, after } = customerEditChanges(detail(), payload({ phone: '5581234400', comments: 'Pide factura; sábado', isTrusted: true }))
    expect(changes).toEqual(['phone', 'comments'])
    expect(after.phone).toEqual({ phoneCountryCode: '52', phone: '5581234400' })
    expect(after.comments).toBe('Pide factura; sábado')
  })

  it('does not count format-only differences (+52 vs 52, case of the email, spaces)', () => {
    expect(customerEditChanges(detail(), payload({ email: ' ROBERTO@mail.mx ', phoneCountryCode: '52' })).changes).toEqual([])
  })

  it('reads the billing address as one key and a price list change', () => {
    const { changes } = customerEditChanges(detail(), payload({ billingStreet: 'Reforma 1', billingCity: 'CDMX', globalPriceListId: 'pl-2' }))
    expect(changes).toEqual(['billingAddress', 'globalPriceListId'])
  })
})

describe('values and labels in words', () => {
  const context = { priceListName: (id: string) => (id === 'pl-2' ? 'Mayoreo mascotas' : null) }
  it('labels every key kind', () => {
    expect(linkedCustomerKeyLabel('phone')).toBe('Teléfono')
    expect(linkedCustomerKeyLabel('addAddress:a1')).toBe('Dirección de envío')
    expect(linkedCustomerKeyLabel('addPet:p1')).toBe('Mascota')
    expect(linkedCustomerKeyLabel('archiveCustomer')).toBe('Archivado')
    expect(linkedCustomerKeyLabel('restoreCustomer')).toBe('Archivado')
  })
  it('says values in words', () => {
    expect(linkedCustomerValueText('phone', { phoneCountryCode: '52', phone: '5581234400' })).toMatch(/55 ?8123 ?4400/)
    expect(linkedCustomerValueText('phone', { redacted: true })).toBe('Oculto')
    expect(linkedCustomerValueText('globalPriceListId', 'pl-2', context)).toBe('Mayoreo mascotas')
    expect(linkedCustomerValueText('comments', null)).toBe('Vacío')
    expect(linkedCustomerValueText('addPet:p1', { name: 'Coco', species: 'DOG' })).toBe('Coco')
    expect(linkedCustomerValueText('addAddress:a1', { street: 'Cerro 88', exteriorNumber: null, neighborhood: 'Campestre' })).toContain('Cerro 88')
    expect(linkedCustomerValueText('addAddress:a1', null)).toBe('No la tiene')
    expect(linkedCustomerValueText('archiveCustomer', true)).toBe('Archivado')
    expect(linkedCustomerValueText('restoreCustomer', false)).toBe('Activo')
  })
})

const preview = (over: Partial<CustomerLinkedPreview> = {}): CustomerLinkedPreview => ({
  groupId: 'g',
  source: { values: { phone: { phoneCountryCode: '52', phone: '5512345678' }, comments: 'Pide factura' }, redacted: [] },
  branches: [
    {
      tenantId: 'n', name: 'Sucursal Norte', access: 'EDIT', customerId: 'c-n', customerName: 'Roberto', token: 'tok-n', skipReason: null,
      fields: {
        phone: { kind: 'value', value: { phoneCountryCode: '52', phone: '5512345678' }, sameAsSource: true },
        comments: { kind: 'value', value: 'Notas de Norte', sameAsSource: false },
      },
    },
    { tenantId: 'p', name: 'Sucursal Poniente', access: 'NONE', customerId: null, customerName: 'Roberto', token: null, skipReason: 'NOT_A_MEMBER', fields: {} },
    { tenantId: 's', name: 'Sucursal Sur', access: 'READ', customerId: 'c-s', customerName: 'Roberto', token: 'tok-s', skipReason: 'NO_PERMISSION', fields: {} },
  ],
  ...over,
})

describe('buildCustomerApplyRows (board 05 «Dónde más aplicar»)', () => {
  const after = { phone: { phoneCountryCode: '52', phone: '5581234400' }, comments: 'Pide factura; sábado' }
  it('warns about an own value, disables branches that cannot receive it with the reason in words', () => {
    const rows = buildCustomerApplyRows(preview(), { changes: ['phone', 'comments'], after })
    const [norte, poniente, sur] = rows
    expect(norte).toMatchObject({ tenantId: 'n', selectable: true, token: 'tok-n', reason: null })
    expect(norte!.warnings).toEqual(['Sucursal Norte tiene un valor propio en «Notas»: Notas de Norte → quedará Pide factura; sábado'])
    expect(norte!.keys.find((key) => key.key === 'comments')).toMatchObject({ ownValue: true, toggleable: true })
    expect(poniente).toMatchObject({ selectable: false, reason: 'No perteneces a Sucursal Poniente: se queda como está.' })
    expect(sur).toMatchObject({ selectable: false, reason: 'No tienes permiso para editar clientes en Sucursal Sur: se queda como está.' })
  })

  it('a branch with the same values says so instead of a warning', () => {
    const same = preview()
    same.branches[0]!.fields.comments = { kind: 'value', value: 'Pide factura', sameAsSource: true }
    const [norte] = buildCustomerApplyRows(same, { changes: ['phone', 'comments'], after })
    expect(norte!.warnings).toEqual([])
    expect(norte!.summary).toBe('Tiene los mismos valores que aquí antes de tu cambio. Quedará igual que aquí.')
  })

  it('a phone hidden there is still written (§6.1) and says it in words', () => {
    const hidden = preview()
    hidden.branches[0]!.fields.phone = { kind: 'redacted' }
    const [norte] = buildCustomerApplyRows(hidden, { changes: ['phone'], after })
    expect(norte!.selectable).toBe(true)
    expect(norte!.keys[0]).toMatchObject({ key: 'phone', toggleable: true, ownValue: false })
    expect(norte!.keys[0]!.text).toBe('No puedes ver el teléfono en Sucursal Norte: se reemplaza por el de aquí')
  })

  it('without access but allowed to write (no skipReason) the branch can still be chosen', () => {
    const blind = preview({
      branches: [{ tenantId: 'x', name: 'Sucursal X', access: 'NONE', customerId: null, customerName: 'Roberto', token: null, skipReason: null, fields: {} }],
    })
    const [row] = buildCustomerApplyRows(blind, { changes: ['comments'], after })
    expect(row).toMatchObject({ selectable: true, reason: null })
    expect(row!.keys[0]!.text).toBe('Se aplica; no puedes ver sus valores allí')
  })

  it('an address already there is said («Ya la tiene»)', () => {
    const address = { street: 'Cerro 88', neighborhood: 'Campestre' }
    const p = preview({
      source: { values: { 'addAddress:a1': address }, redacted: [] },
      branches: [{ tenantId: 'n', name: 'Sucursal Norte', access: 'EDIT', customerId: 'c-n', customerName: 'R', token: 't', skipReason: null, fields: { 'addAddress:a1': { kind: 'value', value: address, sameAsSource: true } } }],
    })
    const [row] = buildCustomerApplyRows(p, { changes: ['addAddress:a1'], after: {}, afterSave: true })
    expect(row!.keys[0]!.text).toBe('Ya la tiene: no se duplica')
    expect(row!.warnings).toEqual([])
  })
})

describe('targets (dialog and preference)', () => {
  const rows = buildCustomerApplyRows(preview(), {
    changes: ['phone', 'comments'],
    after: { phone: { phoneCountryCode: '52', phone: '5581234400' }, comments: 'x' },
  })
  it('the dialog sends the chosen branch with its token and the excluded keys', () => {
    expect(customerTargetsFor(rows, ['n', 'p'], { n: ['comments'] })).toEqual([{ tenantId: 'n', token: 'tok-n', excludeChanges: ['comments'] }])
  })
  it('ALL_EXCEPT_OWN keeps the own value; ALL writes everything', () => {
    expect(customerAutoTargets(rows, 'ALL_EXCEPT_OWN')).toEqual([{ tenantId: 'n', token: 'tok-n', excludeChanges: ['comments'] }])
    expect(customerAutoTargets(rows, 'ALL')).toEqual([{ tenantId: 'n', token: 'tok-n' }])
  })
  it('excluding every key leaves no target', () => {
    expect(customerTargetsFor(rows, ['n'], { n: ['phone', 'comments'] })).toEqual([])
  })
})

describe('«Tus cambios en Centro»', () => {
  it('antes → ahora, the phone hidden here says Oculto', () => {
    const rows = customerChangeRows(['phone', 'comments'], { values: { phone: { redacted: true }, comments: 'Pide factura' }, redacted: ['phone'] }, { comments: 'Pide factura; sábado' })
    expect(rows).toEqual([
      { key: 'phone', label: 'Teléfono', before: 'Oculto', after: 'Oculto' },
      { key: 'comments', label: 'Notas', before: 'Pide factura', after: 'Pide factura; sábado' },
    ])
  })
})

describe('customerApplyResultView (§6 results in words)', () => {
  it('APPLIED names the keys and the excluded; POSSIBLE_DUPLICATE_THERE in words', () => {
    const view = customerApplyResultView(
      { tenantId: 'n', status: 'APPLIED', applied: ['phone', 'comments'], excluded: ['globalPriceListId'], warnings: ['POSSIBLE_DUPLICATE_THERE'] },
      'Sucursal Norte',
    )
    expect(view).toMatchObject({ tone: 'success', badge: 'Aplicado', text: 'Teléfono y Notas. No se aplicó: Lista de precios.', action: 'none' })
    expect(view.notes).toEqual(['En Sucursal Norte ya hay otro cliente con ese teléfono o correo. Se guardó igual; revísalo allí.'])
  })
  it('UNCHANGED is never «applied»', () => {
    expect(customerApplyResultView({ tenantId: 'n', status: 'UNCHANGED' }, 'Sucursal Norte')).toMatchObject({ badge: 'Sin cambios', unchanged: true })
  })
  it('CONFLICT offers «Revisar de nuevo» with the current values; FAILED «Reintentar»', () => {
    expect(
      customerApplyResultView(
        { tenantId: 'n', status: 'SKIPPED', reason: 'CONFLICT', code: null, fields: { phone: { kind: 'value', value: { phoneCountryCode: '52', phone: '5512340000' }, sameAsSource: null } } },
        'Sucursal Norte',
      ),
    ).toMatchObject({ tone: 'warning', badge: 'Cambió mientras editabas', action: 'review' })
    expect(customerApplyResultView({ tenantId: 'n', status: 'FAILED' }, 'Sucursal Norte')).toMatchObject({ tone: 'danger', badge: 'Falló', action: 'retry' })
  })
  it('permission and branch refusals in words', () => {
    expect(customerApplyResultView({ tenantId: 'n', status: 'SKIPPED', reason: 'NO_PERMISSION', code: null, fields: null }, 'Sucursal Norte').text).toBe(
      'No tienes permiso para editar clientes en Sucursal Norte. Pídelo a quien administra tu negocio.',
    )
    expect(customerApplyResultView({ tenantId: 'n', status: 'SKIPPED', reason: 'NOT_LINKED', code: null, fields: null }, 'Sucursal Norte').text).toBe(
      'Este cliente ya no está vinculado en Sucursal Norte; no se cambió.',
    )
    expect(customerApplyResultView({ tenantId: 'n', status: 'SKIPPED', reason: 'VALIDATION', code: 'VALIDATION_ERROR', fields: null }, 'Sucursal Norte').text).toBe(
      'Sucursal Norte no aceptó el cambio: algún dato no es válido allí. No se cambió nada en Sucursal Norte.',
    )
  })
})
