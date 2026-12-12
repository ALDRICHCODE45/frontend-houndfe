/**
 * linked-products T5 (S5, artboard 06 «Vincular productos existentes»; handoff 75 §6): the words and
 * the selection of «Vincular con otras sucursales».
 *
 * Selection model: `LinkChoices[rowId][tenantId] = candidate productId`. A row is selected when it
 * has at least one chosen candidate. Principles (§6, artboard 06): explain why it matches, never
 * link alone, never pick for the person in an ambiguous branch, and a name-only (POSSIBLE) match
 * never enters «Seleccionar todas las exactas».
 */
import type {
  DismissalResult,
  LinkConfidence,
  LinkGroupRequest,
  LinkGroupResult,
  LinkMatchReason,
  LinkSuggestion,
  LinkSuggestionCandidate,
  LinkVariantMatches,
  VariantMatchedBy,
} from '../interfaces/product-links.types'
import { LINK_GROUPS_PER_CALL } from '../api/product-links.api'
import { joinBranchNames } from './linkedCreate'

const REASON_LABELS: Record<LinkMatchReason, string> = {
  SKU: 'Mismo SKU',
  BARCODE: 'Mismo código de barras',
  BARCODE_TWIN: 'Mismo código (UPC/EAN)',
  NAME: 'Mismo nombre',
}

export function matchReasonLabel(reason: LinkMatchReason): string {
  return REASON_LABELS[reason]
}

export function confidenceLabel(confidence: LinkConfidence): string {
  return confidence === 'EXACT' ? 'Exacta' : 'Posible'
}

// ── Selection ────────────────────────────────────────────────────────────────

/** Chosen candidate per branch of one row. */
export type RowChoice = Record<string, string>
export type LinkChoices = Record<string, RowChoice>

export interface RowBranch {
  tenantId: string
  branchName: string
  /** More than one candidate here: the person picks one (never the front end). */
  ambiguous: boolean
  candidates: LinkSuggestionCandidate[]
}

/** The candidates of a row per branch, in the server's order. */
export function rowBranches(row: LinkSuggestion): RowBranch[] {
  const branches: RowBranch[] = []
  for (const candidate of row.candidates) {
    let branch = branches.find((entry) => entry.tenantId === candidate.tenantId)
    if (!branch) {
      branch = { tenantId: candidate.tenantId, branchName: candidate.branchName, ambiguous: false, candidates: [] }
      branches.push(branch)
    }
    branch.candidates.push(candidate)
  }
  for (const branch of branches) {
    branch.ambiguous = row.ambiguousBranches.includes(branch.tenantId) || branch.candidates.length > 1
  }
  return branches
}

const selectable = (candidate: LinkSuggestionCandidate) => candidate.dismissed === null

/** Exact, single, not dismissed candidates of a row. With `allowPossible`, name-only ones too. */
function defaultChoice(row: LinkSuggestion, allowPossible: boolean): RowChoice {
  const choice: RowChoice = {}
  for (const branch of rowBranches(row)) {
    if (branch.ambiguous) continue
    const [only] = branch.candidates
    if (!only || !selectable(only)) continue
    if (only.confidence === 'EXACT' || allowPossible) choice[branch.tenantId] = only.productId
  }
  return choice
}

const isEmpty = (choice: RowChoice | undefined) => !choice || Object.keys(choice).length === 0

/** Adds every row with an exact, unambiguous candidate (POSSIBLE never); keeps existing choices. */
export function selectAllExact(rows: readonly LinkSuggestion[], choices: LinkChoices): LinkChoices {
  const next: LinkChoices = { ...choices }
  for (const row of rows) {
    if (!isEmpty(next[row.product.productId])) continue
    const choice = defaultChoice(row, false)
    if (!isEmpty(choice)) next[row.product.productId] = choice
  }
  return next
}

/**
 * The row mark. Off → on takes the exact candidates; a row with only name matches takes those
 * (the person marked it). When only ambiguous branches remain, nothing is chosen and `attention`
 * names them so the row asks «Elige cuál…».
 */
export function toggleRow(choices: LinkChoices, row: LinkSuggestion): { choices: LinkChoices; attention: string[] } {
  const id = row.product.productId
  if (!isEmpty(choices[id])) {
    const next = { ...choices }
    delete next[id]
    return { choices: next, attention: [] }
  }
  let choice = defaultChoice(row, false)
  const hasExact = row.candidates.some((candidate) => candidate.confidence === 'EXACT' && selectable(candidate))
  if (isEmpty(choice) && !hasExact) choice = defaultChoice(row, true)
  if (isEmpty(choice)) {
    const attention = rowBranches(row)
      .filter((branch) => branch.ambiguous && branch.candidates.some(selectable))
      .map((branch) => branch.tenantId)
    return { choices, attention }
  }
  return { choices: { ...choices, [id]: choice }, attention: [] }
}

/** A candidate's mark: one per branch (replaces another of the same branch); again = leave it out. */
export function pickCandidate(choices: LinkChoices, row: LinkSuggestion, tenantId: string, productId: string): LinkChoices {
  const id = row.product.productId
  const current = { ...(choices[id] ?? {}) }
  if (current[tenantId] === productId) delete current[tenantId]
  else current[tenantId] = productId
  const next = { ...choices }
  if (isEmpty(current)) delete next[id]
  else next[id] = current
  return next
}

/** Ambiguous branches of a selected row still without a choice (they stay out unless picked). */
export function rowMissingChoices(row: LinkSuggestion, choice: RowChoice | undefined): string[] {
  return rowBranches(row)
    .filter((branch) => branch.ambiguous && !choice?.[branch.tenantId] && branch.candidates.some(selectable))
    .map((branch) => branch.tenantId)
}

/** One group per selected row: this branch's product first, then each chosen candidate. */
export function buildLinkGroups(
  selected: ReadonlyArray<{ row: LinkSuggestion; choice: RowChoice }>,
  currentTenantId: string,
): LinkGroupRequest[] {
  return selected.flatMap(({ row, choice }) => {
    const others = rowBranches(row).flatMap((branch) => {
      const productId = choice[branch.tenantId]
      return productId && branch.candidates.some((candidate) => candidate.productId === productId)
        ? [{ tenantId: branch.tenantId, productId }]
        : []
    })
    if (others.length === 0) return []
    return [{ members: [{ tenantId: currentTenantId, productId: row.product.productId }, ...others] }]
  })
}

/** §6.2: at most 200 groups per call. */
export function chunkGroups<T>(groups: readonly T[], size = LINK_GROUPS_PER_CALL): T[][] {
  const parts: T[][] = []
  for (let index = 0; index < groups.length; index += size) parts.push(groups.slice(index, index + size))
  return parts
}

// ── Results in words ─────────────────────────────────────────────────────────

export type LinkTone = 'success' | 'warning' | 'danger' | 'neutral'

export interface LinkResultView {
  tone: LinkTone
  badge: string
  text: string
  /** FAILED only: «Reintentar» this group. */
  retry: boolean
}

export interface LinkResultContext {
  /** «Centro y Norte»: the branches of the group. */
  names: string
  /** Branches of the group where the user cannot edit products (from GET /product-links/branches). */
  noEditIn: readonly string[]
}

const NOT_LINKED = 'No se vinculó.'

export function linkResultView(result: LinkGroupResult, context: LinkResultContext): LinkResultView {
  const view = (tone: LinkTone, badge: string, text: string, retry = false): LinkResultView => ({ tone, badge, text, retry })
  switch (result.status) {
    case 'WOULD_LINK':
      if (result.merged) return view('success', 'Se vinculará', `Se unirán dos grupos en uno: ${context.names}.`)
      if (result.groupId) return view('success', 'Se vinculará', `Se unirá a un grupo existente con ${context.names}.`)
      return view('success', 'Se vinculará', `Se vincularán ${context.names}.`)
    case 'LINKED':
      if (result.merged) return view('success', 'Vinculado', `Se unieron dos grupos en uno: ${context.names}.`)
      return view('success', 'Vinculado', `Quedaron vinculados ${context.names}.`)
    case 'FAILED':
      return view('danger', 'Falló', 'No se pudo vincular. No cambió nada; reintentar es seguro.', true)
    case 'SKIPPED':
      break
  }
  switch (result.reason) {
    case 'NOT_A_MEMBER':
      return view('neutral', 'Omitido', `No perteneces a alguna de estas sucursales. ${NOT_LINKED}`)
    case 'TENANT_INACTIVE':
      return view('neutral', 'Omitido', `Alguna de estas sucursales está inactiva. ${NOT_LINKED}`)
    case 'NO_PERMISSION': {
      const where = context.noEditIn.length > 0 ? joinBranchNames(context.noEditIn) : 'alguna de estas sucursales'
      return view('neutral', 'Sin permiso', `Te falta el permiso «Editar productos» en ${where}. ${NOT_LINKED}`)
    }
    case 'NOT_FOUND':
      return view('warning', 'Ya no existe', `Alguno de estos productos ya no existe o está archivado. ${NOT_LINKED}`)
    case 'BRANCH_TWICE':
      return view('warning', 'Omitido', `Elegiste dos productos de la misma sucursal. ${NOT_LINKED}`)
    case 'TOO_FEW_MEMBERS':
      return view('warning', 'Omitido', `Falta un producto de otra sucursal. ${NOT_LINKED}`)
    case 'GROUP_CONFLICT':
      return view(
        'warning',
        'Grupos distintos',
        `Ya están vinculados con productos distintos de una misma sucursal: unirlos dejaría dos productos de esa sucursal juntos. ${NOT_LINKED}`,
      )
    case 'ALREADY_LINKED':
      return view('neutral', 'Ya vinculados', 'Ya estaban vinculados entre sí. No cambia nada.')
  }
}

const MATCHED_BY_WORDS: Record<VariantMatchedBy, string> = {
  BARCODE: 'por código de barras',
  SKU: 'por SKU',
  COMBINATION: 'por opciones',
}

export interface VariantMatchesView {
  /** «3 variantes con pareja: 2 por código de barras y 1 por opciones.»; null without variants. */
  matched: string | null
  /** Per branch (this one first): «Sin pareja en Norte: Verde / L y Gris / M.» */
  unmatched: Array<{ tenantId: string; text: string }>
}

export function variantMatchesView(
  matches: LinkVariantMatches,
  currentTenantId: string,
  branchName: (tenantId: string) => string,
): VariantMatchesView {
  let matched: string | null = null
  const count = matches.matched.length
  if (count > 0) {
    const order: VariantMatchedBy[] = ['BARCODE', 'SKU', 'COMBINATION']
    const counts = order
      .map((by) => [by, matches.matched.filter((match) => match.matchedBy === by).length] as const)
      .filter(([, n]) => n > 0)
    const head = count === 1 ? '1 variante con pareja' : `${count} variantes con pareja`
    const parts = counts.length === 1 ? [MATCHED_BY_WORDS[counts[0]![0]]] : counts.map(([by, n]) => `${n} ${MATCHED_BY_WORDS[by]}`)
    matched = `${head}: ${joinBranchNames(parts)}.`
  }
  const tenants = [...new Set(matches.unmatched.map((ref) => ref.tenantId))].sort((a, b) =>
    a === currentTenantId ? -1 : b === currentTenantId ? 1 : 0,
  )
  const unmatched = tenants.map((tenantId) => ({
    tenantId,
    text: `Sin pareja en ${branchName(tenantId)}: ${joinBranchNames(matches.unmatched.filter((ref) => ref.tenantId === tenantId).map((ref) => ref.name))}.`,
  }))
  return { matched, unmatched }
}

/** «No son el mismo»: `ok` = saved (or already saved) and can be undone. */
export function dismissalResultView(result: DismissalResult, branchName: string): { ok: boolean; text: string } {
  const notSaved = 'No se guardó.'
  switch (result.status) {
    case 'DISMISSED':
      return { ok: true, text: 'Listo: no volveremos a sugerirlos juntos.' }
    case 'ALREADY_DISMISSED':
      return { ok: true, text: 'Ya estaba marcado como «No son el mismo».' }
    case 'SKIPPED':
      break
  }
  switch (result.reason) {
    case 'NOT_A_MEMBER':
      return { ok: false, text: `No perteneces a ${branchName} o está inactiva. ${notSaved}` }
    case 'NO_PERMISSION':
      return { ok: false, text: `Te falta el permiso «Ver productos» en ${branchName}. ${notSaved}` }
    case 'NOT_FOUND':
      return { ok: false, text: `Uno de los dos productos ya no existe. ${notSaved}` }
    case 'SAME_BRANCH':
      return { ok: false, text: `Los dos productos son de la misma sucursal. ${notSaved}` }
    case 'NOT_SESSION_BRANCH':
      return { ok: false, text: `Solo puedes descartarlo desde la sucursal de uno de los dos productos. ${notSaved}` }
  }
}
