/** Prefix at the start of the field: «>» actions, «#» folios and tracking numbers. */
export type QueryPrefix = 'actions' | 'folios'

export interface ParsedQuery {
  prefix: QueryPrefix | null
  text: string
}

const PREFIXES: Record<string, QueryPrefix> = { '>': 'actions', '#': 'folios' }

export function parseQuery(raw: string): ParsedQuery {
  const start = raw.trimStart()
  const prefix = PREFIXES[start.charAt(0)]
  if (prefix) return { prefix, text: start.slice(1).trim() }
  return { prefix: null, text: raw.trim() }
}
