/** linked-customers T2: the words of linked customers (S3, S5, S7) and the single-branch rule (S1). */
import { describe, expect, it } from 'vitest'
import {
  checkableEmail,
  checkablePhone,
  copyResultView,
  decisionLine,
  differingSummary,
  differingValueText,
  joinNames,
  linkedBranchesLabel,
  matchReason,
  sameCustomerLine,
  worksInSeveralBranches,
} from '../linkedCustomers'

describe('single-branch rule (S1)', () => {
  it('only a user with more than one membership works across branches', () => {
    expect(worksInSeveralBranches(undefined)).toBe(false)
    expect(worksInSeveralBranches([])).toBe(false)
    expect(worksInSeveralBranches([{ id: 'c' }])).toBe(false)
    expect(worksInSeveralBranches([{ id: 'c' }, { id: 'n' }])).toBe(true)
  })
})

describe('«En N sucursales»', () => {
  it('counts this branch too, and says nothing for an unlinked customer', () => {
    expect(linkedBranchesLabel(0)).toBeNull()
    expect(linkedBranchesLabel(undefined)).toBeNull()
    expect(linkedBranchesLabel(1)).toBe('En 2 sucursales')
    expect(linkedBranchesLabel(2)).toBe('En 3 sucursales')
  })
})

describe('names', () => {
  it('joins with commas and «y»', () => {
    expect(joinNames([])).toBe('')
    expect(joinNames(['Norte'])).toBe('Norte')
    expect(joinNames(['Norte', 'Sur'])).toBe('Norte y Sur')
    expect(joinNames(['Norte', 'Sur', 'Poniente'])).toBe('Norte, Sur y Poniente')
  })
})

describe('why a match matches (board 01)', () => {
  it('says the field, the person and the branch', () => {
    const base = { customerName: 'Roberto Pérez Gómez', branchName: 'Sucursal Norte' }
    expect(matchReason({ ...base, matchedBy: ['PHONE'] })).toBe('Mismo teléfono que Roberto Pérez Gómez en Sucursal Norte')
    expect(matchReason({ ...base, matchedBy: ['EMAIL'] })).toBe('Mismo correo que Roberto Pérez Gómez en Sucursal Norte')
    expect(matchReason({ ...base, matchedBy: ['PHONE', 'EMAIL'] })).toBe('Mismo teléfono y correo que Roberto Pérez Gómez en Sucursal Norte')
  })
})

describe('what can be checked', () => {
  it('a phone needs its country code and a plausible number', () => {
    expect(checkablePhone('+52', '55 1234 5678')).toBe(true)
    expect(checkablePhone('+52', '55 1234 567')).toBe(false)
    expect(checkablePhone('', '5512345678')).toBe(false)
    expect(checkablePhone('+1', '415555')).toBe(true)
    expect(checkablePhone('+1', '4155')).toBe(false)
    expect(checkablePhone('+52', '55-12a4')).toBe(false)
  })
  it('an email must look like one', () => {
    expect(checkableEmail('roberto@mail.mx')).toBe(true)
    expect(checkableEmail(' roberto@mail.mx ')).toBe(true)
    expect(checkableEmail('roberto@')).toBe(false)
    expect(checkableEmail('')).toBe(false)
  })
})

describe('linked lines on the customer page (board 03)', () => {
  it('«Mismo cliente que en …» names every other branch', () => {
    expect(sameCustomerLine([])).toBeNull()
    expect(sameCustomerLine(['Sucursal Centro'])).toBe('Mismo cliente que en Sucursal Centro')
    expect(sameCustomerLine(['Sucursal Centro', 'Sucursal Sur'])).toBe('Mismo cliente que en Sucursal Centro y Sucursal Sur')
  })

  it('«Distinto de …» says who, where and why', () => {
    const decision = {
      id: 'd', status: 'DISTINCT' as const, byName: null, at: null,
      other: { tenantId: 's', name: 'Sucursal Sur', customerId: null, customerName: 'Roberto Pérez Ruiz' },
    }
    expect(decisionLine({ ...decision, matchedBy: ['EMAIL'] })).toBe('Distinto de Roberto Pérez Ruiz (Sucursal Sur) · mismo correo')
    expect(decisionLine({ ...decision, matchedBy: ['PHONE', 'EMAIL'] })).toBe('Distinto de Roberto Pérez Ruiz (Sucursal Sur) · mismo teléfono y correo')
    expect(decisionLine({ ...decision, matchedBy: [] })).toBe('Distinto de Roberto Pérez Ruiz (Sucursal Sur)')
    expect(decisionLine({ ...decision, status: 'PENDING', matchedBy: ['PHONE'] })).toBe(
      'Posible duplicado de Roberto Pérez Ruiz (Sucursal Sur) · mismo teléfono · por decidir',
    )
  })

  it('«Varía» names the fields in words, in contract order', () => {
    expect(differingSummary(['email', 'firstName', 'billingAddress'])).toBe('Nombre, Correo y Dirección de facturación')
  })

  it('a differing value reads as the person would type it', () => {
    expect(differingValueText('email', 'r@otro.mx')).toBe('r@otro.mx')
    expect(differingValueText('email', null)).toBe('Vacío')
    expect(differingValueText('phone', { phoneCountryCode: '52', phone: '5512345678' })).toBe('+52 55 1234 5678')
    expect(differingValueText('billingAddress', { billingStreet: 'Av. Juárez', billingExteriorNumber: '10', billingCity: 'Monterrey' })).toContain('Av. Juárez')
    expect(differingValueText('fiscalRegime', '612')).toContain('612')
    expect(differingValueText('globalPriceListId', 'pl-1', { priceListName: () => 'Mayoreo' })).toBe('Mayoreo')
    expect(differingValueText('preferredPaymentMethod', 'CASH')).toBe('Efectivo')
  })
})

describe('«Copiar a sucursales…» results in words (board 04)', () => {
  it('reads each status with its own tone and reason', () => {
    expect(copyResultView({ tenantId: 'n', status: 'CREATED', customerId: 'c' }, 'Sucursal Norte')).toMatchObject({ badge: 'Creado', tone: 'success', retry: false })
    expect(copyResultView({ tenantId: 'n', status: 'LINKED', customerId: null }, 'Sucursal Norte')).toMatchObject({ badge: 'Vinculado', tone: 'success' })
    const skipped = (reason: Parameters<typeof copyResultView>[0] extends infer R ? R extends { reason: infer X } ? X : never : never, code: string | null = null) =>
      copyResultView({ tenantId: 'n', status: 'SKIPPED', reason, customerId: null, candidates: [], code, message: null }, 'Sucursal Norte')
    expect(skipped('ALREADY_LINKED')).toMatchObject({ badge: 'Ya estaba', tone: 'success', text: 'Ya estaba vinculado en Sucursal Norte; no se duplicó.' })
    expect(skipped('POSSIBLE_DUPLICATE')).toMatchObject({ badge: 'Ya existe', tone: 'warning' })
    expect(skipped('AMBIGUOUS_DUPLICATE')).toMatchObject({ badge: 'Ya existe', tone: 'warning' })
    expect(skipped('NO_PERMISSION')).toMatchObject({ badge: 'Sin permiso', tone: 'neutral', text: 'Te falta el permiso «Crear clientes» en Sucursal Norte.' })
    expect(skipped('NOT_A_MEMBER').text).toBe('Ya no perteneces a Sucursal Norte.')
    expect(skipped('TENANT_INACTIVE').text).toBe('Sucursal Norte está inactiva; no se creó.')
    expect(skipped('VALIDATION', 'GROUP_CONFLICT').text).toBe('No se pudo vincular: Sucursal Norte ya tiene otro cliente en ese grupo.')
    expect(skipped('VALIDATION').text).toBe('Sucursal Norte no aceptó los datos de este cliente.')
    expect(copyResultView({ tenantId: 'n', status: 'FAILED' }, 'Sucursal Norte')).toMatchObject({
      badge: 'Falló', tone: 'danger', retry: true, text: 'No se creó nada en Sucursal Norte. Reintentar es seguro: no duplica.',
    })
  })
})
