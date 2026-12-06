/**
 * PRODUCTOS-20 (handoff 50 §6): creating or renaming a brand/category equal to an existing one —
 * ignoring case, accents and repeated spaces — is refused with 409 ENTITY_ALREADY_EXISTS and a
 * message that names the EXISTING record («Brand "Kong" already exists» when creating «KONG»).
 */
export type CatalogEntryKind = 'brand' | 'category'

const SUBJECT: Record<CatalogEntryKind, { pattern: RegExp; noun: string }> = {
  brand: { pattern: /^brand "(.+)" already exists\.?$/i, noun: 'la marca' },
  category: { pattern: /^category "(.+)" already exists\.?$/i, noun: 'la categoría' },
}

export function existingCatalogNameError(error: unknown, kind: CatalogEntryKind): { name: string; message: string } | null {
  const data = (error as { response?: { data?: { error?: unknown; message?: unknown } } } | null)?.response?.data
  if (data?.error !== 'ENTITY_ALREADY_EXISTS' || typeof data.message !== 'string') return null
  const match = SUBJECT[kind].pattern.exec(data.message.trim())
  if (!match) return null
  return { name: match[1]!, message: `Ya existe ${SUBJECT[kind].noun} «${match[1]}».` }
}

/** The server's comparison: case, accents and repeated spaces do not count. */
const normalize = (value: string) =>
  value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().replace(/\s+/g, ' ').toLowerCase()

export function findCatalogEntryByName<T extends { id: string; name: string }>(entries: readonly T[], name: string): T | null {
  const wanted = normalize(name)
  return entries.find((entry) => normalize(entry.name) === wanted) ?? null
}
