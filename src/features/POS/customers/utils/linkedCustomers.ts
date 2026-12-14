/**
 * linked-customers T2 (S3, S5, S7; handoff 76 §3-§5): the words of linked customers — «En N
 * sucursales», why a duplicate matches, «Mismo cliente que en …», «Distinto de …», «Varía por
 * sucursal» and the per-branch copy results. Pure: every screen of the feature reads these.
 */
import { formatAddress } from '@/core/shared/utils/formatAddress'
import { formatPaymentMethod } from '@/features/POS/sales/utils/salePaymentMethod.utils'
import { FISCAL_REGIMES } from '../composables/useCustomerForm'
import {
  LINKED_CUSTOMER_FIELDS,
  type CustomerCopyResult,
  type CustomerPairDecision,
  type LinkedCustomerField,
  type MatchedBy,
} from '../interfaces/customer-links.types'
import { formatCustomerPhone } from './customerPhone.utils'

/** S1 / system.md «Single-branch users»: one membership = no cross-branch request, nothing new. */
export function worksInSeveralBranches(memberships: readonly unknown[] | null | undefined): boolean {
  return (memberships?.length ?? 0) > 1
}

/** `linkedBranchCount` counts the OTHER branches; the badge adds this one. Null = not linked. */
export function linkedBranchesLabel(linkedBranchCount: number | null | undefined): string | null {
  if (typeof linkedBranchCount !== 'number' || linkedBranchCount <= 0) return null
  return `En ${linkedBranchCount + 1} sucursales`
}

/** «Norte», «Norte y Sur», «Norte, Sur y Poniente». */
export function joinNames(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? ''
  return `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}`
}

/** «teléfono», «correo», «teléfono y correo». */
function matchedWords(matchedBy: readonly MatchedBy[]): string {
  const phone = matchedBy.includes('PHONE')
  const email = matchedBy.includes('EMAIL')
  if (phone && email) return 'teléfono y correo'
  return phone ? 'teléfono' : email ? 'correo' : ''
}

/** «Mismo teléfono que Roberto Pérez Gómez en Sucursal Norte» (board 01: say WHY it matches). */
export function matchReason(match: { matchedBy: readonly MatchedBy[]; customerName: string; branchName: string }): string {
  return `Mismo ${matchedWords(match.matchedBy)} que ${match.customerName} en ${match.branchName}`
}

/** «mismo correo» for the decision lines; empty when unknown. */
export function matchedByShort(matchedBy: readonly MatchedBy[]): string {
  const words = matchedWords(matchedBy)
  return words ? `mismo ${words}` : ''
}

const digitsOf = (value: string) => value.replace(/[\s\-().]/g, '')

/** §5.1: a phone is only compared with its country code; MX needs 10 digits, others 6–15. */
export function checkablePhone(countryCode: string | null | undefined, phone: string | null | undefined): boolean {
  const code = (countryCode ?? '').replace(/\D/g, '')
  const number = digitsOf(phone ?? '')
  if (!code || !/^\d+$/.test(number)) return false
  return code === '52' ? number.length === 10 : number.length >= 6 && number.length <= 15
}

export function checkableEmail(email: string | null | undefined): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test((email ?? '').trim())
}

/** «Mismo cliente que en Sucursal Centro» (board 03); null when not linked. */
export function sameCustomerLine(branchNames: readonly string[]): string | null {
  return branchNames.length ? `Mismo cliente que en ${joinNames(branchNames)}` : null
}

/** «Distinto de Roberto Pérez Ruiz (Sucursal Sur) · mismo correo» (S3: visible on both customers). */
export function decisionLine(decision: Pick<CustomerPairDecision, 'status' | 'other' | 'matchedBy'>): string {
  const who = `${decision.other.customerName} (${decision.other.name})`
  const why = matchedByShort(decision.matchedBy)
  if (decision.status === 'PENDING') {
    return [`Posible duplicado de ${who}`, why, 'por decidir'].filter(Boolean).join(' · ')
  }
  return [`Distinto de ${who}`, why].filter(Boolean).join(' · ')
}

export const LINKED_FIELD_LABELS: Record<LinkedCustomerField, string> = {
  firstName: 'Nombre',
  lastName: 'Apellido',
  phone: 'Teléfono',
  email: 'Correo',
  businessName: 'Razón social',
  rfc: 'RFC',
  fiscalRegime: 'Régimen fiscal',
  fiscalZipCode: 'Código postal fiscal',
  billingAddress: 'Dirección de facturación',
  comments: 'Notas',
  globalPriceListId: 'Lista de precios',
  preferredPaymentMethod: 'Forma de pago preferida',
}

/** «Nombre, Correo y Dirección de facturación», in contract order. */
export function differingSummary(keys: readonly string[]): string {
  return joinNames(LINKED_CUSTOMER_FIELDS.filter((key) => keys.includes(key)).map((key) => LINKED_FIELD_LABELS[key]))
}

export interface LinkedValueContext {
  priceListName?: (id: string) => string | null
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null

/** A §6.1 value (snapshot shape) in words; «Vacío» when there is none. */
export function differingValueText(key: LinkedCustomerField, value: unknown, context: LinkedValueContext = {}): string {
  const EMPTY = 'Vacío'
  if (value === null || value === undefined || value === '') return EMPTY
  if (key === 'phone') {
    if (!isRecord(value)) return EMPTY
    const text = formatCustomerPhone(value.phoneCountryCode as string | null, value.phone as string | null)
    return text === '—' ? EMPTY : text
  }
  if (key === 'billingAddress') {
    if (!isRecord(value)) return EMPTY
    const text = formatAddress({
      street: value.billingStreet as string | null,
      exteriorNumber: value.billingExteriorNumber as string | null,
      interiorNumber: value.billingInteriorNumber as string | null,
      neighborhood: value.billingNeighborhood as string | null,
      municipality: value.billingMunicipality as string | null,
      city: value.billingCity as string | null,
      state: value.billingState as string | null,
      zipCode: value.billingZipCode as string | null,
    })
    return text || EMPTY
  }
  if (typeof value !== 'string') return EMPTY
  if (key === 'fiscalRegime') return FISCAL_REGIMES.find((regime) => regime.value === value)?.label ?? value
  if (key === 'globalPriceListId') return context.priceListName?.(value) ?? 'Otra lista de precios'
  if (key === 'preferredPaymentMethod') return formatPaymentMethod(value)
  return value
}

export type LinkedTone = 'success' | 'warning' | 'danger' | 'neutral'

export interface CopyResultView {
  badge: string
  tone: LinkedTone
  text: string
  /** «Reintentar» (idempotent, §4.1). */
  retry: boolean
}

/** One branch of «Copiar a sucursales…» in words (board 04 «Resultado de la copia»). */
export function copyResultView(result: CustomerCopyResult, branchName: string): CopyResultView {
  if (result.status === 'CREATED') {
    return { badge: 'Creado', tone: 'success', text: `Se creó en ${branchName}, vinculado con este.`, retry: false }
  }
  if (result.status === 'LINKED') {
    return { badge: 'Vinculado', tone: 'success', text: `Ya existía en ${branchName}: se vinculó, no se duplicó.`, retry: false }
  }
  if (result.status === 'FAILED') {
    return { badge: 'Falló', tone: 'danger', text: `No se creó nada en ${branchName}. Reintentar es seguro: no duplica.`, retry: true }
  }
  switch (result.reason) {
    case 'ALREADY_LINKED':
      return { badge: 'Ya estaba', tone: 'success', text: `Ya estaba vinculado en ${branchName}; no se duplicó.`, retry: false }
    case 'POSSIBLE_DUPLICATE':
    case 'AMBIGUOUS_DUPLICATE':
      return {
        badge: 'Ya existe',
        tone: 'warning',
        text: `En ${branchName} ya hay un cliente con el mismo teléfono o correo. No se creó: dinos si es el mismo.`,
        retry: false,
      }
    case 'NO_PERMISSION':
      return { badge: 'Sin permiso', tone: 'neutral', text: `Te falta el permiso «Crear clientes» en ${branchName}.`, retry: false }
    case 'NOT_A_MEMBER':
      return { badge: 'Sin acceso', tone: 'neutral', text: `Ya no perteneces a ${branchName}.`, retry: false }
    case 'TENANT_INACTIVE':
      return { badge: 'Sucursal inactiva', tone: 'neutral', text: `${branchName} está inactiva; no se creó.`, retry: false }
    default:
      return {
        badge: 'Omitido',
        tone: 'warning',
        text:
          result.code === 'GROUP_CONFLICT'
            ? `No se pudo vincular: ${branchName} ya tiene otro cliente en ese grupo.`
            : `${branchName} no aceptó los datos de este cliente.`,
        retry: false,
      }
  }
}
