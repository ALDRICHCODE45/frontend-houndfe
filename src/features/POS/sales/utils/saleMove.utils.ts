/**
 * ODD move-sale T2 — the words and the pure rules of the «Mover venta a otra sucursal» panel
 * (doc 79 §2, §3, §6, §11; boards design/move-sale/02-b, 04, 05, 07). Copy is neutral Mexican
 * Spanish with «tú»; a code is never shown, the server sentence only names a product.
 */
import { formatCentsMXN } from './currency.utils'
import { formatPaymentMethod } from './salePaymentMethod.utils'
import type {
  SaleMoveBlocker,
  SaleMoveCustomerChoice,
  SaleMoveLine,
  SaleMoveLineChoice,
  SaleMoveLineTarget,
  SaleMovePreview,
  SaleMoveTargetProduct,
} from '../interfaces/sale-move.types'

export const MOVE_REASON_MIN = 3
export const MOVE_REASON_MAX = 500
/** Doc 79 §3: a preview token lives 15 minutes. */
export const MOVE_PREVIEW_TTL_MS = 15 * 60_000

const MINUS = '−'

export interface ReasonState {
  length: number
  valid: boolean
  counter: string
}

/** §4: the reason is trimmed and must stay between 3 and 500 characters. */
export function reasonState(value: string): ReasonState {
  const length = value.trim().length
  return { length, valid: length >= MOVE_REASON_MIN && length <= MOVE_REASON_MAX, counter: `${length} / ${MOVE_REASON_MAX}` }
}

/** «Sucursal Norte» → «Norte», for sentences that name both branches. */
export function branchShortName(name: string | null | undefined): string {
  const trimmed = (name ?? '').trim()
  if (!trimmed) return 'la otra sucursal'
  return trimmed.replace(/^sucursal\s+/i, '') || trimmed
}

const fullName = (name: string | null | undefined) => (name ?? '').trim() || 'la otra sucursal'

/** Counts with the typographic minus (−1), like every amount taken off. */
export function signedCount(value: number): string {
  return value < 0 ? `${MINUS}${Math.abs(value)}` : String(value)
}

export interface StockLine {
  text: string
  label: string
  warning: string | null
}

/** S6: stock in the destination now and after; negative is allowed with a warning in words. */
export function stockLine(target: Extract<SaleMoveLineTarget, { status: 'LINKED' }>, targetName: string | null): StockLine {
  const short = branchShortName(targetName)
  if (target.stockOnHand === null || target.stockAfter === null) {
    return { text: 'Sin stock que mostrar', label: `No lleva stock en ${short} o no puedes verlo`, warning: null }
  }
  const before = signedCount(target.stockOnHand)
  const after = signedCount(target.stockAfter)
  return {
    text: `Stock ${before} → ${after}`,
    label: `Stock en ${short}: ${before}, quedará en ${after}`,
    warning: target.negativeWarning
      ? `${short} tiene ${before}: quedará en ${after}. Se permite y queda el aviso en el kardex.`
      : null,
  }
}

/** §11: in cash only what stayed in the drawer moves (paid minus change). */
export function cashMovedCents(preview: Pick<SaleMovePreview, 'payments' | 'totals'>): number {
  const cash = preview.payments.filter((payment) => payment.method === 'CASH').reduce((sum, payment) => sum + payment.amountCents, 0)
  if (cash === 0) return 0
  return Math.max(0, cash - Math.max(0, preview.totals.changeDueCents))
}

export interface CashSplit {
  tenderedCents: number
  changeCents: number
  movedCents: number
}

/**
 * L7-L1 (doc 79 §11): per cash payment, what was tendered, the change it gave back and what stayed
 * in the drawer (and therefore moves). The change comes back from the cash payments in order, like
 * the server (`move-command.ts`). Keyed by payment id; non-cash payments are absent.
 */
export function cashPaymentSplits(preview: Pick<SaleMovePreview, 'payments' | 'totals'>): Map<string, CashSplit> {
  let change = Math.max(0, preview.totals.changeDueCents)
  const splits = new Map<string, CashSplit>()
  for (const payment of preview.payments) {
    if (payment.method !== 'CASH') continue
    const back = Math.min(change, payment.amountCents)
    change -= back
    splits.set(payment.paymentId, { tenderedCents: payment.amountCents, changeCents: back, movedCents: payment.amountCents - back })
  }
  return splits
}

/** «Recibido $500.00 · cambio $200.00 · se mueve $300.00»; null without change (the amount is what moves). */
export function cashSplitText(split: CashSplit): string | null {
  if (split.changeCents <= 0) return null
  return `Recibido ${formatCentsMXN(split.tenderedCents)} · cambio ${formatCentsMXN(split.changeCents)} · se mueve ${formatCentsMXN(split.movedCents)}`
}

/**
 * T4 B1 (doc 79 §6, phase 3): a closed (or counting) origin cut is never reopened — the money leaves it
 * as a correction after the cut and the cut's snapshot stays as it was.
 */
export function originClosedText(originName: string | null): string {
  return `El corte de ${branchShortName(originName)} ya se cerró: la salida quedará como corrección después del corte; el corte original no cambia.`
}

/**
 * T4 B1 (doc 79 §3 `warnings`): some till holding the sale's money is counting or closed (the origin
 * till, or another one when the money sits in two). Never a block.
 */
export function hasPostCloseCorrection(preview: Pick<SaleMovePreview, 'warnings' | 'originTill'>): boolean {
  return preview.warnings.includes('POST_CLOSE_CORRECTION') || preview.originTill?.status === 'CLOSED'
}

/**
 * L7-L2: the summary «Dinero» line. It only claims what the preview says leaves the origin till
 * (per method, cash net of the change) and says in words that a payment not recorded in that till
 * moves no till money; never the tendered sum or the sale total.
 */
export function moneySummary(
  preview: SaleMovePreview,
  context: { originName: string | null; tillName: string | null },
): string {
  const origin = branchShortName(context.originName)
  const target = branchShortName(preview.targetName)
  const till = context.tillName ? `tu ${context.tillName} de ${target}` : `tu caja de ${target}`
  if (!preview.originTill) {
    return `Esta venta no dejó movimientos en ninguna caja de ${origin}: los pagos quedan registrados en ${till} sin mover dinero de caja.`
  }
  const splits = cashPaymentSplits(preview)
  const byMethod = new Map<string, number>()
  for (const payment of preview.payments) {
    const amount = splits.get(payment.paymentId)?.movedCents ?? payment.amountCents
    if (amount <= 0) continue
    const label = formatPaymentMethod(payment.method)
    byMethod.set(label, (byMethod.get(label) ?? 0) + amount)
  }
  const parts = [...byMethod].map(([label, cents]) => `${label} ${formatCentsMXN(cents)}`).join(', ')
  const left = `Lo que esta venta dejó en ${preview.originTill.registerName} de ${origin}${parts ? ` (${parts})` : ''}`
  // T4 B1: a closed origin cut is a correction after the cut, never a block.
  if (preview.originTill.status === 'CLOSED')
    return `${left} sale como corrección después del corte y entra al registro de ${till}. ${originClosedText(context.originName)}`
  const sentence = `${left} sale de su registro y entra al de ${till}. Un pago que no quedó registrado en esa caja no mueve dinero de caja.`
  // The money also sits in another till that is already counting or closed (§3 warnings).
  return hasPostCloseCorrection(preview) ? `${sentence} ${originClosedText(context.originName)}` : sentence
}

export interface CashNotice {
  tone: 'warning' | 'neutral'
  text: string
}

/**
 * Doc 79 §6 (L5 change): moving cash changes the EXPECTED cash of both tills, so the person must
 * make sure the physical cash is where the record says. A closed origin cut is never reopened.
 */
export function cashNotice(
  preview: SaleMovePreview,
  context: { originName: string | null; tillName: string | null },
): CashNotice | null {
  const moved = cashMovedCents(preview)
  if (!preview.originTill) {
    return { tone: 'neutral', text: 'Esta venta no dejó movimientos en ninguna caja: no se mueve dinero de caja.' }
  }
  if (moved === 0) return hasPostCloseCorrection(preview) ? { tone: 'warning', text: originClosedText(context.originName) } : null
  const amount = formatCentsMXN(moved)
  const origin = branchShortName(context.originName)
  const target = branchShortName(preview.targetName)
  const till = context.tillName ? `tu ${context.tillName} de ${target}` : `tu caja de ${target}`
  if (preview.originTill.status === 'CLOSED') {
    const tillCap = till.charAt(0).toUpperCase() + till.slice(1)
    return {
      tone: 'warning',
      text: `${originClosedText(context.originName)} ${tillCap} esperará ${amount} más: asegúrate de que el efectivo esté ahí.`,
    }
  }
  const open = `${origin} esperará ${amount} menos en su caja y ${till} ${amount} más: asegúrate de que el efectivo esté ahí.`
  return { tone: 'warning', text: hasPostCloseCorrection(preview) ? `${open} ${originClosedText(context.originName)}` : open }
}

export interface BlockerCopy {
  title: string
  why: string
  next: string
}

type BlockerContext = {
  originName: string | null
  targetName: string | null
  /** T4 B1: the origin branch's `saleMoveClosedTillCorrectionMaxDays`, when the person can read it. */
  closedTillMaxDays?: number | null
}

/**
 * T4 B1 (doc 79 §2, §7.2): the days a closed cut can still be corrected — the branch setting when the
 * person can read it, else the number in the server's sentence, else unknown (null).
 */
export function closedTillLimitDays(blocker: SaleMoveBlocker, setting: number | null | undefined): number | null {
  if (typeof setting === 'number' && Number.isInteger(setting) && setting >= 0) return setting
  const match = /más de (\d+) d[ií]as?/i.exec(blocker.message ?? '')
  return match ? Number(match[1]) : null
}

const daysWord = (days: number) => (days === 1 ? '1 día' : `${days} días`)

function closedTillTooOldCopy(ctx: BlockerContext, blocker: SaleMoveBlocker): BlockerCopy {
  const days = closedTillLimitDays(blocker, ctx.closedTillMaxDays)
  const branch = fullName(ctx.originName)
  const next = `Quien administra ${branch} puede cambiar ese límite en Sistema › Punto de venta, o cancela esta venta aquí y regístrala en la sucursal correcta.`
  if (days === 0)
    return {
      title: 'El corte ya se cerró y esta sucursal no permite corregir cortes cerrados: no se puede mover',
      why: `${branch} no permite corregir un corte después de cerrarlo.`,
      next,
    }
  if (days === null)
    return {
      title: 'El corte se cerró hace más días de los que permite la sucursal: no se puede mover',
      why: `${branch} limita cuántos días después del corte se puede corregir moviendo una venta.`,
      next,
    }
  return {
    title: `El corte se cerró hace más de ${daysWord(days)}: no se puede mover`,
    why: `${branch} permite corregir un corte cerrado hasta ${daysWord(days)} después; esta venta quedó en un corte más viejo.`,
    next,
  }
}

const CANCEL_AND_REDO = 'Cancela esta venta aquí y regístrala de nuevo en la sucursal correcta.'

const SALE_COPY: Record<string, (ctx: BlockerContext, blocker: SaleMoveBlocker) => BlockerCopy> = {
  CLOSED_TILL_TOO_OLD: closedTillTooOldCopy,
  NOT_CONFIRMED: () => ({
    title: 'Es un borrador',
    why: 'Solo se mueven ventas cobradas.',
    next: 'Cobra el borrador o ábrelo en la sucursal correcta.',
  }),
  CANCELED: () => ({
    title: 'Está cancelada',
    why: 'Ya devolvió su stock y su dinero; no queda nada que mover.',
    next: 'Si la venta sí ocurrió, regístrala en la sucursal correcta.',
  }),
  ALREADY_MOVED: () => ({
    title: 'Ya se movió a otra sucursal',
    why: 'Ahora es una venta nueva en la otra sucursal.',
    next: 'Para moverla otra vez, hazlo desde la venta nueva.',
  }),
  INVOICED: () => ({
    title: 'Tiene factura',
    why: 'Una venta facturada no se mueve: la factura dice esta sucursal.',
    next: 'Quien factura cancela la factura; después puedes moverla.',
  }),
  HAS_REFUNDS: () => ({
    title: 'Tiene una devolución o reembolso',
    why: 'Moverla la separaría de su devolución, que se quedó en esta sucursal.',
    next: CANCEL_AND_REDO,
  }),
  NOT_FULLY_PAID: () => ({
    title: 'Tiene saldo pendiente',
    why: 'Solo se mueven ventas pagadas completas.',
    next: 'Registra el pago que falta y vuelve a intentar.',
  }),
  HAS_LATER_PAYMENTS: () => ({
    title: 'Tiene abonos posteriores',
    why: 'Se cobraron abonos después de la venta; moverla descuadraría esos cortes.',
    next: CANCEL_AND_REDO,
  }),
  STORE_CREDIT_PAID: () => ({
    title: 'Se pagó con saldo a favor',
    why: 'Moverla cambiaría lo que una sucursal le debe a la otra.',
    next: 'Cancela esta venta (el saldo vuelve a su sucursal) y regístrala en la sucursal correcta.',
  }),
  IN_FULFILLMENT: () => ({
    title: 'Es un pedido con entrega',
    why: 'Envíos, entrega a domicilio, rutas, «recoger en tienda» y apartados no se mueven en esta versión.',
    next: 'Si el pedido aún no sale, cancélalo y créalo en la sucursal correcta.',
  }),
  HAS_LOTS: () => ({
    title: 'Lleva productos con lote',
    why: 'Los lotes de esta sucursal no existen en otra.',
    next: CANCEL_AND_REDO,
  }),
  HAS_BULK: () => ({
    title: 'Lleva productos a granel',
    why: 'Los productos que se venden por peso no se mueven en esta versión.',
    next: CANCEL_AND_REDO,
  }),
  HAS_BACKORDERS: () => ({
    title: 'Usó pedidos por reposición',
    why: 'Parte de la venta espera mercancía pedida para esta sucursal.',
    next: 'Espera a que se entregue o cancela la reposición.',
  }),
  PENDING_REQUESTS: () => ({
    title: 'Tiene solicitudes del bot sin resolver',
    why: 'Hay un comprobante o una solicitud esperando revisión.',
    next: 'Resuélvela y vuelve a intentar.',
  }),
  NO_PERMISSION: (ctx) => ({
    title: `No tienes permiso para mover ventas en ${fullName(ctx.originName)}`,
    why: 'Mover pide el permiso «Mover ventas a otra sucursal» en las dos sucursales.',
    next: `Pídelo a quien administra los permisos de ${fullName(ctx.originName)}.`,
  }),
}

const TARGET_COPY: Record<string, (ctx: BlockerContext, message: string | null) => BlockerCopy> = {
  NO_OPEN_TILL_AT_TARGET: (ctx) => ({
    title: `No tienes una caja abierta en ${fullName(ctx.targetName)}`,
    why: `El dinero de la venta entra a una caja abierta tuya en ${branchShortName(ctx.targetName)}.`,
    next: `Abre tu caja en ${fullName(ctx.targetName)} para mover esta venta; luego presiona «Revisar de nuevo».`,
  }),
  NO_PERMISSION: (ctx) => ({
    title: `No tienes permiso para mover ventas en ${fullName(ctx.targetName)}`,
    why: 'Mover pide el permiso «Mover ventas a otra sucursal» en las dos sucursales.',
    next: `Pídelo a quien administra los permisos de ${fullName(ctx.targetName)}.`,
  }),
  NOT_A_MEMBER: (ctx) => ({
    title: `No eres miembro de ${fullName(ctx.targetName)}`,
    why: 'Solo puedes mover ventas a sucursales donde eres miembro.',
    next: 'Pide que te agreguen, o que la mueva alguien que sea miembro de las dos.',
  }),
  TARGET_INACTIVE: (ctx) => ({
    title: `${fullName(ctx.targetName)} está desactivada`,
    why: 'Una sucursal desactivada no recibe ventas.',
    next: 'Elige otra sucursal o pide que la reactiven.',
  }),
  SAME_BRANCH: () => ({
    title: 'Es la sucursal donde ya está la venta',
    why: 'Mover solo tiene sentido hacia otra sucursal.',
    next: 'Elige otra sucursal.',
  }),
  TARGET_PRODUCT_INACTIVE: (ctx, message) => ({
    title: `Un producto está archivado en ${fullName(ctx.targetName)}`,
    why: message ?? 'Su producto vinculado de allá está archivado.',
    next: `Restáuralo en ${fullName(ctx.targetName)}; luego presiona «Revisar de nuevo».`,
  }),
  TARGET_PRODUCT_HAS_LOTS: (ctx, message) => ({
    title: `Un producto lleva lotes en ${fullName(ctx.targetName)}`,
    why: message ?? 'Su producto vinculado de allá se maneja con lotes.',
    next: CANCEL_AND_REDO,
  }),
  TARGET_PRODUCT_BULK: (ctx, message) => ({
    title: `Un producto se vende a granel en ${fullName(ctx.targetName)}`,
    why: message ?? 'Su producto vinculado de allá se vende por peso.',
    next: CANCEL_AND_REDO,
  }),
}

/**
 * One blocker in words (board 05): title, why and what to do. `scope` decides the branch a shared
 * code (NO_PERMISSION) talks about: the sale's blockers are about this branch, a target's (or a
 * blocked preview's) about the destination.
 */
export function moveBlockerCopy(blocker: SaleMoveBlocker, scope: 'sale' | 'target', ctx: BlockerContext): BlockerCopy {
  const target = TARGET_COPY[blocker.code]
  const sale = SALE_COPY[blocker.code]
  if (scope === 'target' && target) return target(ctx, blocker.message)
  if (sale) return sale(ctx, blocker)
  if (target) return target(ctx, blocker.message)
  return {
    title: 'No se puede mover por ahora',
    why: 'Algo de esta venta impide moverla.',
    next: 'Pide a quien administra esta sucursal que lo revise contigo.',
  }
}

/** The one-sentence reason on a disabled destination card (board 02-b / 05). */
export function targetBlockerReason(blockers: readonly SaleMoveBlocker[], targetName: string | null): string {
  const first = blockers[0]
  if (!first) return ''
  switch (first.code) {
    case 'NO_OPEN_TILL_AT_TARGET':
      return `Abre tu caja en ${fullName(targetName)} para mover esta venta.`
    case 'NO_PERMISSION':
      return `No tienes permiso para mover ventas aquí. Pídelo a quien administra los permisos de ${fullName(targetName)}.`
    case 'NOT_A_MEMBER':
      return 'No eres miembro de esta sucursal.'
    case 'TARGET_INACTIVE':
      return 'Está desactivada: no recibe ventas.'
    case 'SAME_BRANCH':
      return 'Es la sucursal donde ya está la venta.'
    default:
      return 'No puedes mover ventas aquí por ahora.'
  }
}

/**
 * T4 (L10 M1): a sale line sold as a variant. The preview names the variant of a variant line
 * (`variantName`) and never of a plain one, like the server's own split of candidates (§3, §3.1).
 */
export function isVariantLine(line: Pick<SaleMoveLine, 'variantName'>): boolean {
  return typeof line.variantName === 'string' && line.variantName.trim() !== ''
}

/**
 * T4 (L10 M1, doc 79 §3.1): the destination rows a line can use — plain products for a plain line,
 * variants for a variant line — so the row shown is exactly what the move uses.
 */
export function targetRowFitsLine(row: Pick<SaleMoveTargetProduct, 'variantId'>, variantLine: boolean): boolean {
  return variantLine ? row.variantId !== null : row.variantId === null
}

export interface MoveChoices {
  lines: Record<string, SaleMoveLineChoice>
  customer: SaleMoveCustomerChoice | null
  methods: Record<string, string>
  tillId: string | null
}

export const emptyMoveChoices = (): MoveChoices => ({ lines: {}, customer: null, methods: {}, tillId: null })

/**
 * Fits the person's choices to a (new) preview: what is still valid stays (S7, board 04 «tus
 * elecciones siguen aquí»), the rest is dropped. Pre-resolved only what the system may decide:
 * the suggested method of each card/transfer payment and the only open till. A product or a
 * customer is never chosen for the person.
 */
export function reconcileMoveChoices(preview: SaleMovePreview, previous: MoveChoices): MoveChoices {
  const lines: Record<string, SaleMoveLineChoice> = {}
  for (const line of preview.lines) {
    if (line.target.status !== 'NOT_LINKED') continue
    const choice = previous.lines[line.lineId]
    if (!choice || !line.target.options.includes(choice.mode)) continue
    if (choice.mode === 'LINK_EXISTING') {
      const variantId = choice.targetVariantId ?? null
      // T4 (M1): a variant candidate is the product AND its variant.
      const stillThere = line.target.candidates.some(
        (candidate) => candidate.productId === choice.targetProductId && (candidate.variantId ?? null) === variantId,
      )
      const variant = variantId ? { targetVariantId: variantId } : {}
      // T3 item 8 (§3): a product found with «Buscar uno de …» is any readable product there; the
      // server validates it at the move (RESOLUTION_INVALID with the reason).
      if (!stillThere && choice.targetProductId && choice.targetName)
        lines[line.lineId] = { mode: 'LINK_EXISTING', targetProductId: choice.targetProductId, ...variant, targetName: choice.targetName }
      else if (stillThere) lines[line.lineId] = { mode: 'LINK_EXISTING', targetProductId: choice.targetProductId, ...variant }
      else lines[line.lineId] = { mode: 'LINK_EXISTING', targetProductId: null }
    } else {
      lines[line.lineId] = { mode: choice.mode, targetProductId: null }
    }
  }

  let customer: SaleMoveCustomerChoice | null = null
  const previousCustomer = previous.customer
  if (preview.customer.status === 'LINKED') {
    customer =
      previousCustomer?.mode === 'NO_CUSTOMER' && preview.customer.options.includes('NO_CUSTOMER')
        ? previousCustomer
        : { mode: 'LINKED', targetCustomerId: preview.customer.targetCustomerId, matchToken: null }
  } else if (preview.customer.status === 'NOT_LINKED' && previousCustomer && preview.customer.options.includes(previousCustomer.mode)) {
    if (previousCustomer.mode === 'LINK_EXISTING') {
      const candidate = preview.customer.candidates.find(
        (item) => item.customerId !== null && item.customerId === previousCustomer.targetCustomerId && item.linkable,
      )
      customer = candidate ? { mode: 'LINK_EXISTING', targetCustomerId: candidate.customerId, matchToken: candidate.matchToken } : null
    } else if (previousCustomer.mode !== 'LINKED') {
      customer = { mode: previousCustomer.mode, targetCustomerId: null, matchToken: null }
    }
  }

  const methods: Record<string, string> = {}
  for (const payment of preview.payments) {
    const options = payment.targetMethodOptions
    if (!options || options.length === 0) continue
    const kept = previous.methods[payment.paymentId]
    if (kept && options.some((option) => option.paymentMethodId === kept)) methods[payment.paymentId] = kept
    else {
      const suggested = options.find((option) => option.suggested) ?? (options.length === 1 ? options[0] : undefined)
      if (suggested) methods[payment.paymentId] = suggested.paymentMethodId
    }
  }

  const tills = preview.targetTills
  const tillId = tills.some((till) => till.cashSessionId === previous.tillId)
    ? previous.tillId
    : tills.length === 1
      ? tills[0]!.cashSessionId
      : null

  return { lines, customer, methods, tillId }
}

export interface MovePendingItem {
  key: string
  label: string
  /** Element id suffix the footer «Resolver» goes to. */
  anchor: string
  /** True when the person cannot fix it inside the panel (needs something done elsewhere). */
  blocking: boolean
}

/** What is still missing before the move, in the panel's order (footer «N por resolver»). */
export function movePending(preview: SaleMovePreview, choices: MoveChoices, reason: ReasonState, _originName: string | null = null): MovePendingItem[] {
  const items: MovePendingItem[] = []
  const target = branchShortName(preview.targetName)
  if (!reason.valid) items.push({ key: 'reason', label: 'Falta el motivo', anchor: 'reason', blocking: false })
  for (const line of preview.lines) {
    if (line.target.status !== 'NOT_LINKED') continue
    const choice = choices.lines[line.lineId]
    if (!choice) items.push({ key: `line-${line.lineId}`, label: `Falta elegir qué hacer con «${line.name}»`, anchor: `line-${line.lineId}`, blocking: false })
    else if (choice.mode === 'LINK_EXISTING' && !choice.targetProductId)
      items.push({ key: `line-${line.lineId}`, label: `Falta elegir el producto de ${target} para «${line.name}»`, anchor: `line-${line.lineId}`, blocking: false })
  }
  if (preview.customer.status === 'NOT_LINKED') {
    const choice = choices.customer
    if (!choice) items.push({ key: 'customer', label: 'Falta elegir qué hacer con el cliente', anchor: 'customer', blocking: false })
    else if (choice.mode === 'LINK_EXISTING' && !choice.targetCustomerId)
      items.push({ key: 'customer', label: `Falta elegir el cliente de ${target}`, anchor: 'customer', blocking: false })
  }
  for (const payment of preview.payments) {
    if (!payment.targetMethodOptions) continue
    const label = formatPaymentMethod(payment.method)
    if (payment.targetMethodOptions.length === 0)
      items.push({ key: `pay-${payment.paymentId}`, label: `${target} no tiene un método para ${label}`, anchor: `pay-${payment.paymentId}`, blocking: true })
    else if (!choices.methods[payment.paymentId])
      items.push({ key: `pay-${payment.paymentId}`, label: `Falta elegir el método de ${target} para ${label}`, anchor: `pay-${payment.paymentId}`, blocking: false })
  }
  if (preview.targetTills.length === 0)
    items.push({ key: 'till', label: `Abre tu caja en ${fullName(preview.targetName)} para mover esta venta`, anchor: 'till', blocking: true })
  else if (!choices.tillId)
    items.push({ key: 'till', label: `Falta elegir tu caja de ${target}`, anchor: 'till', blocking: false })
  return items
}

/**
 * When the preview stops being valid (§3 `expiresAt`). Falls back to 15 minutes from when it
 * arrived if the date is missing or the device clock is clearly off (already past or > 15 min).
 */
export function previewDeadline(expiresAt: string | null, receivedAt: number): number {
  const parsed = expiresAt ? Date.parse(expiresAt) : Number.NaN
  const left = parsed - receivedAt
  if (!Number.isFinite(parsed) || left <= 0 || left > MOVE_PREVIEW_TTL_MS + 60_000) return receivedAt + MOVE_PREVIEW_TTL_MS
  return parsed
}
