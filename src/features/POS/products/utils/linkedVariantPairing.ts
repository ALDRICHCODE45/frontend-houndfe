/**
 * linked-products T5 (S5; handoff 75 §6.3): the model of «Emparejar variantes» for one linked
 * branch and the body of PUT /products/:id/linked/variants.
 *
 * Two sources: the product detail (this branch's variants from GET /products/:id, the other
 * branch's from GET /products/:id/linked `stock.variants`, paired by `variantLinkKey`) and a link
 * result (`variantMatches`, which names both sides). The names there are optional on /linked; when
 * missing, a paired one reads as its pair here and an unpaired one gets a neutral number.
 */
import type { LinkedBranchProduct, LinkVariantMatches, VariantPairLink } from '../interfaces/product-links.types'

export interface PairingVariant {
  variantId: string
  name: string
  /** Second line to tell variants apart: «SKU AR-S · Código 0727711 · 3 en stock». */
  detail: string | null
}

/** Here variant id → there variant id (null = «Sin pareja»). */
export type PairingDraft = Record<string, string | null>

export interface PairingModel {
  here: PairingVariant[]
  there: PairingVariant[]
  initial: PairingDraft
}

export interface PairingHereVariant {
  id: string
  name: string
  sku?: string | null
  barcode?: string | null
  variantLinkKey?: string | null
}

function codes(sku: string | null | undefined, barcode: string | null | undefined): string[] {
  const parts: string[] = []
  if (sku) parts.push(`SKU ${sku}`)
  if (barcode) parts.push(`Código ${barcode}`)
  return parts
}

const joinDetail = (parts: string[]) => (parts.length > 0 ? parts.join(' · ') : null)

export function pairingFromLinked(hereVariants: readonly PairingHereVariant[], branch: LinkedBranchProduct): PairingModel {
  const hereByKey = new Map(hereVariants.filter((variant) => variant.variantLinkKey).map((variant) => [variant.variantLinkKey!, variant]))
  const thereVariants = branch.stock?.variants ?? []
  let unnamed = 0
  const there = thereVariants.map((variant) => {
    const pair = variant.variantLinkKey ? hereByKey.get(variant.variantLinkKey) : undefined
    const name = variant.name ?? (pair ? `Igual que «${pair.name}» de aquí` : `Variante sin nombre ${++unnamed}`)
    const stock = variant.stockOnHand === 0 && variant.availableToSell === 0 ? 'Sin stock' : `${variant.stockOnHandDisplay} en stock`
    return { variantId: variant.variantId, name, detail: joinDetail([...codes(variant.sku, variant.barcode), stock]) }
  })
  const thereByKey = new Map(thereVariants.filter((variant) => variant.variantLinkKey).map((variant) => [variant.variantLinkKey!, variant.variantId]))
  return {
    here: hereVariants.map((variant) => ({ variantId: variant.id, name: variant.name, detail: joinDetail(codes(variant.sku, variant.barcode)) })),
    there,
    initial: Object.fromEntries(
      hereVariants.map((variant) => [variant.id, (variant.variantLinkKey && thereByKey.get(variant.variantLinkKey)) || null]),
    ),
  }
}

export function pairingFromLinkResult(matches: LinkVariantMatches, currentTenantId: string, tenantId: string): PairingModel {
  const here: PairingVariant[] = []
  const there: PairingVariant[] = []
  const initial: PairingDraft = {}
  for (const match of matches.matched) {
    const mine = match.variants.find((ref) => ref.tenantId === currentTenantId)
    const theirs = match.variants.find((ref) => ref.tenantId === tenantId)
    if (mine) {
      here.push({ variantId: mine.variantId, name: mine.name, detail: null })
      initial[mine.variantId] = theirs?.variantId ?? null
    }
    if (theirs) there.push({ variantId: theirs.variantId, name: theirs.name, detail: null })
  }
  for (const ref of matches.unmatched) {
    if (ref.tenantId === currentTenantId) {
      here.push({ variantId: ref.variantId, name: ref.name, detail: null })
      initial[ref.variantId] = null
    } else if (ref.tenantId === tenantId) {
      there.push({ variantId: ref.variantId, name: ref.name, detail: null })
    }
  }
  return { here, there, initial }
}

/** Pairs `hereId` with `thereId`; another variant here that had `thereId` loses it (§6.3 «la mueve»). */
export function assignPair(draft: PairingDraft, hereId: string, thereId: string | null): PairingDraft {
  const next: PairingDraft = { ...draft }
  if (thereId) {
    for (const [key, value] of Object.entries(next)) if (key !== hereId && value === thereId) next[key] = null
  }
  next[hereId] = thereId
  return next
}

/** Only what changed: the unpairs first (so a moved variant is free), then the pairs. */
export function pairingChanges(initial: PairingDraft, draft: PairingDraft, tenantId: string): VariantPairLink[] {
  const changed = Object.keys(draft).filter((variantId) => (draft[variantId] ?? null) !== (initial[variantId] ?? null))
  const unpairs = changed.filter((variantId) => draft[variantId] == null)
  const pairs = changed.filter((variantId) => draft[variantId] != null)
  return [
    ...unpairs.map((variantId) => ({ variantId, tenantId, targetVariantId: null })),
    ...pairs.map((variantId) => ({ variantId, tenantId, targetVariantId: draft[variantId]! })),
  ]
}
