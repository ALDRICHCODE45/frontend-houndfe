/**
 * ODD move-sale T3 (doc 79 §4, §11; boards 04 states 11–17 and 07 states 4–5): the move request,
 * the fingerprint its Idempotency-Key follows, and every refusal in words. Copy is neutral Mexican
 * Spanish with «tú»; a code is never shown. Nothing here sends anything.
 */
import { SaleMoveBlockedError, SaleMoveRequestError } from '../api/saleMove.api'
import type { SaleMoveChangedPart, SaleMovePreview, SaleMoveRequest } from '../interfaces/sale-move.types'
import { branchShortName, moveBlockerCopy, originClosedText, type MoveChoices } from './saleMove.utils'
import { formatPaymentMethod } from './salePaymentMethod.utils'

/**
 * The body of `POST /sales/:id/move`: only what the server asks for (§11). LINKED lines and cash
 * payments carry no resolution; a sale without customer sends none.
 */
export function buildMoveRequest(
  preview: SaleMovePreview,
  choices: MoveChoices,
  reason: string,
  targetTenantId: string,
): SaleMoveRequest {
  const productResolutions: SaleMoveRequest['productResolutions'] = []
  for (const line of preview.lines) {
    if (line.target.status !== 'NOT_LINKED') continue
    const choice = choices.lines[line.lineId]
    if (!choice) continue
    productResolutions.push(
      choice.mode === 'LINK_EXISTING' && choice.targetProductId
        ? { lineId: line.lineId, mode: 'LINK_EXISTING', targetProductId: choice.targetProductId }
        : { lineId: line.lineId, mode: choice.mode },
    )
  }

  let customerResolution: SaleMoveRequest['customerResolution']
  const customer = choices.customer
  if (preview.customer.status !== 'NONE' && customer) {
    if (customer.mode === 'LINK_EXISTING') {
      customerResolution = {
        mode: 'LINK_EXISTING',
        ...(customer.targetCustomerId ? { targetCustomerId: customer.targetCustomerId } : {}),
        ...(customer.matchToken ? { matchToken: customer.matchToken } : {}),
      }
    } else customerResolution = { mode: customer.mode }
  }

  const paymentMethodResolutions: SaleMoveRequest['paymentMethodResolutions'] = []
  for (const payment of preview.payments) {
    if (!payment.targetMethodOptions) continue
    const method = choices.methods[payment.paymentId]
    if (method) paymentMethodResolutions.push({ paymentId: payment.paymentId, targetPaymentMethodId: method })
  }

  return {
    targetTenantId,
    targetCashSessionId: choices.tillId ?? '',
    reason: reason.trim(),
    token: preview.token,
    productResolutions,
    ...(customerResolution ? { customerResolution } : {}),
    paymentMethodResolutions,
  }
}

/**
 * What the Idempotency-Key follows: the body without the token (the server leaves it out of the
 * replay match too, doc 79 §11). Same decisions → same key; any decision changed → a new key.
 */
export function moveFingerprint(body: SaleMoveRequest): string {
  const { token: _token, ...rest } = body
  return JSON.stringify(rest)
}

/** A fresh Idempotency-Key (≤ 200 characters, §11). */
export function newMoveKey(): string {
  const random = globalThis.crypto?.randomUUID?.()
  return `sale-move-${random ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`}`
}

/** What the person can do after a failure. */
export type MoveFailureAction =
  /** «Revisar de nuevo»: a new preview (keeps reason and choices). */
  | 'recheck'
  /** The preview is re-read at once (only the tills changed); then «Mover» again. */
  | 'refresh'
  /** Go to the section that needs a decision; then «Mover» again. */
  | 'focus'
  /** «Mover» again by hand (a new attempt). */
  | 'retry'
  /** «Comprobar si se movió»: only reads the sale, never resends. */
  | 'confirm'
  /** Nothing to do here. */
  | 'none'

export interface MoveFailure {
  code: string
  title: string
  text: string
  action: MoveFailureAction
  /** Section to go to (`line-<id>`, `customer`, `pay-<id>`, `till`, `reason`, `products`). */
  focus: string | null
  /** 409 CONFLICT: the sections to mark «Cambió». */
  changed: SaleMoveChangedPart[]
  /** The server answered no: the next attempt goes out with a new Idempotency-Key. */
  refused: boolean
  /** The move cannot happen from this panel any more. */
  blocksMove: boolean
}

export interface MoveFailureContext {
  originName: string | null
  targetName: string | null
  preview: SaleMovePreview | null
  tillId?: string | null
}

const NOTHING = 'No se movió nada.'
const KEPT = 'Tu motivo y tus elecciones siguen aquí.'

const CHANGED_WORDS: Record<SaleMoveChangedPart, string> = {
  SALE: 'la venta',
  STOCK: 'el stock',
  LINKS: 'los vínculos de productos',
  CUSTOMER: 'el cliente',
  TILLS: 'las cajas',
  METHODS: 'los métodos de pago',
}

/** «a», «a y b», «a, b y c». */
function joinWords(words: string[]): string {
  if (words.length <= 1) return words[0] ?? ''
  return `${words.slice(0, -1).join(', ')} y ${words[words.length - 1]}`
}

function failure(partial: Partial<MoveFailure> & Pick<MoveFailure, 'code' | 'title' | 'text' | 'action'>): MoveFailure {
  return { focus: null, changed: [], refused: true, blocksMove: false, ...partial }
}

const INVALID_FIELD: Record<string, { title: string; focus: string }> = {
  productResolutions: { title: 'No se pudo usar lo que elegiste para un producto', focus: 'products' },
  customerResolution: { title: 'No se pudo usar lo que elegiste para el cliente', focus: 'customer' },
  paymentMethodResolutions: { title: 'No se pudo usar el método que elegiste para un pago', focus: 'money' },
}

function invalidReason(reason: string | null, target: string): string {
  switch (reason) {
    case 'NO_PERMISSION':
      return `No tienes el permiso que pide esa elección en ${target}.`
    case 'SKU_TAKEN':
      return `${target} ya tiene un producto con ese SKU: vincúlalo en lugar de copiarlo.`
    case 'GROUP_CONFLICT':
      return 'Ese producto ya está vinculado con otros productos: elige otro o cópialo.'
    case 'ALREADY_LINKED':
      return 'Ya está vinculado con otro: revisa de nuevo para ver el vínculo de ahora.'
    case 'TARGET_ARCHIVED':
      return `El que elegiste está archivado en ${target}: elige otro.`
    case 'TARGET_LOTS':
      return `El que elegiste se maneja con lotes en ${target}: elige otro.`
    case 'TARGET_BULK':
      return `El que elegiste se vende a granel en ${target}: elige otro.`
    case 'VARIANT_NOT_LINKED':
      return `Su variante no está emparejada en ${target}: empareja las variantes o cópialo.`
    case 'MATCH_TOKEN_EXPIRED':
      return 'La coincidencia del cliente venció: revisa de nuevo y elígelo otra vez.'
    default:
      return 'Esa elección ya no es válida: elige otra.'
  }
}

function missingText(missing: SaleMoveRequestError['missing'], preview: SaleMovePreview | null, target: string): string {
  const words: string[] = []
  for (const lineId of missing?.lines ?? []) {
    const name = preview?.lines.find((line) => line.lineId === lineId)?.name
    words.push(name ? `«${name}»` : 'un producto')
  }
  if (missing?.customer) words.push('el cliente')
  for (const paymentId of missing?.payments ?? []) {
    const payment = preview?.payments.find((item) => item.paymentId === paymentId)
    words.push(payment ? `el método de ${target} para ${formatPaymentMethod(payment.method)}` : 'el método de un pago')
  }
  return words.length > 0 ? `Falta decidir: ${joinWords(words)}.` : 'Falta una decisión.'
}

function missingFocus(missing: SaleMoveRequestError['missing']): string | null {
  if (missing?.lines[0]) return `line-${missing.lines[0]}`
  if (missing?.customer) return 'customer'
  if (missing?.payments[0]) return `pay-${missing.payments[0]}`
  return null
}

/** No HTTP answer, a server error or an unreadable 201: the sale must be read before saying anything. */
export function needsSaleCheck(error: unknown): boolean {
  if (!(error instanceof SaleMoveRequestError)) return !(error instanceof SaleMoveBlockedError)
  return error.status === null || error.status >= 500 || error.status === 201
}

/** One refusal of the move, in words, with what the person can do (boards 04 and 07). */
export function moveFailureOf(error: unknown, ctx: MoveFailureContext): MoveFailure {
  const target = ctx.targetName ?? 'la otra sucursal'
  const targetShort = branchShortName(ctx.targetName)
  const originShort = branchShortName(ctx.originName)

  if (error instanceof SaleMoveBlockedError) {
    const reasons = error.blockers.map((blocker) => moveBlockerCopy(blocker, 'target', { originName: ctx.originName, targetName: ctx.targetName }).title)
    return failure({
      code: 'MOVE_BLOCKED',
      title: `Ya no se puede mover a ${target}`,
      text: `${reasons.length > 0 ? `${joinWords(reasons)}.` : 'Algo cambió y ya no se puede mover.'} ${NOTHING} Revisa de nuevo para ver los motivos.`,
      action: 'recheck',
    })
  }

  const request = error instanceof SaleMoveRequestError ? error : new SaleMoveRequestError(null, null)
  switch (request.code) {
    case 'CONFLICT': {
      const parts = request.changed.map((part) => CHANGED_WORDS[part])
      return failure({
        code: 'CONFLICT',
        title: 'La venta cambió mientras revisabas: revisa de nuevo',
        text: `${parts.length > 0 ? `Cambió ${joinWords(parts)}.` : 'Algo de lo que viste ya no es igual.'} ${NOTHING} ${KEPT}`,
        action: 'recheck',
        changed: request.changed,
      })
    }
    case 'MOVE_TOKEN_EXPIRED':
      return failure({
        code: request.code,
        title: 'Esta vista previa ya venció',
        text: `Pasaron más de 15 minutos. Revisa de nuevo para ver el stock y las cajas de ahora. ${NOTHING} ${KEPT}`,
        action: 'recheck',
      })
    case 'MOVE_TOKEN_INVALID':
      return failure({
        code: request.code,
        title: 'Esta vista previa ya no sirve para mover',
        text: `Revisa de nuevo antes de mover. ${NOTHING} ${KEPT}`,
        action: 'recheck',
      })
    case 'RESOLUTION_REQUIRED':
      return failure({
        code: request.code,
        title: 'Falta una decisión',
        text: `${missingText(request.missing, ctx.preview, targetShort)} ${NOTHING}`,
        action: 'focus',
        focus: missingFocus(request.missing),
      })
    case 'RESOLUTION_INVALID': {
      const field = INVALID_FIELD[request.field ?? ''] ?? { title: 'No se pudo usar una de tus elecciones', focus: null }
      return failure({
        code: request.code,
        title: field.title,
        text: `${invalidReason(request.reason, target)} ${NOTHING}`,
        action: request.reason === 'MATCH_TOKEN_EXPIRED' || request.reason === 'ALREADY_LINKED' ? 'recheck' : 'focus',
        focus: field.focus,
      })
    }
    case 'TARGET_TILL_CLOSED': {
      const tills = ctx.preview?.targetTills ?? []
      const till = tills.find((item) => item.cashSessionId === ctx.tillId) ?? (tills.length === 1 ? tills[0] : undefined)
      return failure({
        code: request.code,
        title: `${till ? till.registerName : 'Tu caja'} de ${targetShort} se cerró mientras revisabas`,
        text: `${NOTHING} Elige otra caja abierta de ${targetShort} o pide que abran una, y vuelve a presionar «Mover a ${target}».`,
        action: 'refresh',
        focus: 'till',
      })
    }
    case 'ORIGIN_TILL_CLOSED_NOT_YET_SUPPORTED':
      return failure({
        code: request.code,
        title: `El corte de ${originShort} ya se cerró`,
        text: `${originClosedText({ originTill: null }, ctx.originName)} ${NOTHING}`,
        action: 'none',
        blocksMove: true,
      })
    case 'CONCURRENT_UPDATE_CONFLICT':
      return failure({
        code: request.code,
        title: 'No se pudo mover porque otra operación usaba estos datos',
        text: `No cambió nada en ${originShort} ni en ${targetShort}. Puedes intentarlo de nuevo ahora; se envía como un intento nuevo.`,
        action: 'retry',
      })
    case 'ALREADY_MOVED':
      return failure({
        code: request.code,
        title: 'Esta venta ya se movió',
        text: 'Alguien la movió mientras revisabas (o desde otra pestaña). Cierra este panel para ver la venta como quedó.',
        action: 'none',
        blocksMove: true,
      })
    case 'SALE_NOT_FOUND':
      return failure({
        code: request.code,
        title: 'Esta venta ya no está en esta sucursal',
        text: `${NOTHING} Cierra este panel y vuelve a abrir la venta.`,
        action: 'none',
        blocksMove: true,
      })
    case 'INVALID_ARGUMENT':
      return failure({
        code: request.code,
        title: 'Revisa el motivo',
        text: `El motivo debe tener entre 3 y 500 caracteres. ${NOTHING}`,
        action: 'focus',
        focus: 'reason',
      })
  }
  if (request.code?.startsWith('IDEMPOTENCY_')) {
    return failure({
      code: request.code,
      title: 'No se pudo mover la venta',
      text: `Algo falló al enviar. ${NOTHING} Intenta de nuevo; se envía como un intento nuevo.`,
      action: 'retry',
    })
  }
  if (request.status === 403) {
    return failure({
      code: request.code ?? 'FORBIDDEN',
      title: 'No tienes permiso para mover esta venta',
      text: `Mover pide el permiso «Mover ventas a otra sucursal» en ${originShort} y en ${targetShort}. ${NOTHING}`,
      action: 'none',
      blocksMove: true,
    })
  }
  return failure({
    code: request.code ?? 'UNKNOWN',
    title: 'No se pudo mover la venta',
    text: `${NOTHING} Intenta de nuevo en un momento.`,
    action: 'retry',
  })
}

/** Confirmed through the sale: the server did not move it (the key stays, it was never used). */
export function notMovedFailure(ctx: MoveFailureContext): MoveFailure {
  return failure({
    code: 'NOT_MOVED',
    title: 'No se movió la venta',
    text: `Se perdió la respuesta al mover y revisamos: la venta sigue en ${branchShortName(ctx.originName)}. ${KEPT} Puedes intentarlo de nuevo.`,
    action: 'retry',
    refused: false,
  })
}

/** The sale could not be read either: nothing is said until it is (never resent). */
export function unknownMoveFailure(): MoveFailure {
  return failure({
    code: 'UNKNOWN_OUTCOME',
    title: 'No sabemos si la venta se movió',
    text: 'Se perdió la conexión al mover y no pudimos revisar la venta. Revisa tu conexión y presiona «Comprobar si se movió»; no se vuelve a enviar nada.',
    action: 'confirm',
    refused: false,
  })
}
