import type { BranchTransfer, DraftInput } from '../interfaces/transfer.types'

// Handoff 71 §3.1 draft as typed on screen. Quantities stay text so a decimal still reaches validation (kg decimals
// arrive later with bulk products).
export interface DraftRow {
  key: string
  /** The transfer line it came from (to mark TRANSFER_INSUFFICIENT_STOCK); null for a line added on screen. */
  lineId: string | null
  productId: string
  variantId: string | null
  name: string
  variantName: string | null
  /** null = unknown (a saved line keeps the variant it has). */
  hasVariants: boolean | null
  quantity: string
}
export interface DraftBuffer { destTenantId: string | null; notes: string; lines: DraftRow[] }
export interface DraftIssue { path: string; message: string }

let sequence = 0
const nextKey = () => `draft-${++sequence}`

export function draftFromTransfer(transfer: BranchTransfer | null): DraftBuffer {
  if (!transfer) return { destTenantId: null, notes: '', lines: [] }
  return {
    destTenantId: transfer.destination.tenantId,
    notes: transfer.notes ?? '',
    lines: [...transfer.lines].sort((a, b) => a.position - b.position).map(line => ({
      key: nextKey(), lineId: line.id, productId: line.sourceProductId, variantId: line.sourceVariantId, name: line.productName,
      variantName: line.variantName, hasVariants: line.sourceVariantId ? true : null, quantity: String(line.quantity),
    })),
  }
}

/** A product picked from the branch catalog, starting at 1. */
export function withProduct(product: { id: string; name: string; hasVariants: boolean }): DraftRow {
  return { key: nextKey(), lineId: null, productId: product.id, variantId: null, name: product.name, variantName: null, hasVariants: product.hasVariants, quantity: '1' }
}

export const integerOf = (text: string): number | null => /^\s*\d+\s*$/.test(text) ? Number(text) : null
const rowName = (row: DraftRow) => [row.name || 'El producto', row.variantName].filter(Boolean).join(' · ')

export function draftIssues(buffer: DraftBuffer): DraftIssue[] {
  const issues: DraftIssue[] = []
  if (!buffer.destTenantId) issues.push({ path: '/destTenantId', message: 'Elige la sucursal a la que envías.' })
  if (!buffer.lines.length) issues.push({ path: '/lines', message: 'Agrega al menos un producto.' })
  if (buffer.lines.length > 200) issues.push({ path: '/lines', message: 'Un traspaso lleva hasta 200 productos. Divide el envío en dos traspasos.' })
  if ([...buffer.notes].length > 2000) issues.push({ path: '/notes', message: 'La nota lleva hasta 2000 caracteres.' })
  const seen = new Set<string>()
  buffer.lines.forEach((row, index) => {
    const identity = `${row.productId}:${row.variantId ?? ''}`
    if (seen.has(identity) && (row.variantId || !row.hasVariants)) issues.push({ path: `/lines/${index}`, message: `${rowName(row)} ya está en el traspaso. Suma la cantidad en un solo renglón.` })
    seen.add(identity)
    if (row.hasVariants && !row.variantId) issues.push({ path: `/lines/${index}/variantId`, message: `Elige la variante de ${row.name}.` })
    const text = row.quantity.trim()
    if (/^\d*[.,]\d+$/.test(text)) issues.push({ path: `/lines/${index}/quantity`, message: 'Por ahora solo se envían cantidades enteras.' })
    else if (integerOf(text) === null || integerOf(text)! <= 0) issues.push({ path: `/lines/${index}/quantity`, message: 'Escribe una cantidad mayor que cero.' })
  })
  return issues
}

export function serializeDraft(buffer: DraftBuffer): DraftInput {
  const notes = buffer.notes.trim()
  return {
    destTenantId: buffer.destTenantId ?? '',
    ...(notes ? { notes } : {}),
    lines: buffer.lines.map(row => ({ productId: row.productId, variantId: row.variantId, quantity: integerOf(row.quantity) ?? 0 })),
  }
}

export const totalPieces = (buffer: DraftBuffer) => buffer.lines.reduce((sum, row) => sum + (integerOf(row.quantity) ?? 0), 0)
