import { foldText, foldWithMap, type FoldedText } from './fold'

/**
 * Local matching for pages and actions (S2 (5)): every query word must match a
 * word of the title, the context line or a keyword — as a word prefix, a
 * substring or, for words of 4+ letters, with one typo (two from 7 letters).
 * Case and accents never matter. The result carries highlight segments on the
 * ORIGINAL text so the UI renders <mark> without v-html.
 */

export interface TextSegment {
  text: string
  match: boolean
}

export interface MatchFields {
  title: string
  context?: string
  keywords?: readonly string[]
}

export interface MatchResult {
  score: number
  title: TextSegment[]
  context: TextSegment[]
}

type Kind = 'prefix' | 'substring' | 'fuzzy'
type Range = [start: number, end: number]

interface Word {
  start: number
  text: string
}

interface Field {
  name: 'title' | 'context' | 'keywords'
  folded: string
  words: Word[]
}

const WORD = /[\p{L}\p{N}]+/gu

const SCORES: Record<Field['name'], Record<Kind, number>> = {
  title: { prefix: 100, substring: 60, fuzzy: 35 },
  keywords: { prefix: 50, substring: 30, fuzzy: 20 },
  context: { prefix: 45, substring: 25, fuzzy: 15 },
}

function wordsOf(folded: string): Word[] {
  return Array.from(folded.matchAll(WORD), (m) => ({ start: m.index ?? 0, text: m[0] }))
}

function maxTypos(length: number): number {
  if (length < 4) return 0
  if (length < 7) return 1
  return 2
}

/** Optimal-string-alignment distance: insert, delete, substitute, adjacent swap. */
export function editDistance(a: string, b: string): number {
  const rows = a.length + 1
  const cols = b.length + 1
  const d: number[][] = Array.from({ length: rows }, (_, i) =>
    Array.from({ length: cols }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)),
  )
  for (let i = 1; i < rows; i++) {
    for (let j = 1; j < cols; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      let best = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + cost)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        best = Math.min(best, d[i - 2]![j - 2]! + 1)
      }
      d[i]![j] = best
    }
  }
  return d[a.length]![b.length]!
}

function matchToken(token: string, field: Field): { kind: Kind; range: Range } | null {
  for (const word of field.words) {
    if (word.text.startsWith(token)) return { kind: 'prefix', range: [word.start, word.start + token.length] }
  }
  const at = field.folded.indexOf(token)
  if (at >= 0) return { kind: 'substring', range: [at, at + token.length] }

  const allowed = maxTypos(token.length)
  if (allowed === 0) return null
  let best: { distance: number; range: Range } | null = null
  for (const word of field.words) {
    for (let length = token.length - 1; length <= token.length + 1; length++) {
      if (length < 1 || length > word.text.length) continue
      const distance = editDistance(token, word.text.slice(0, length))
      if (distance <= allowed && (!best || distance < best.distance)) {
        best = { distance, range: [word.start, word.start + length] }
      }
    }
  }
  return best ? { kind: 'fuzzy', range: best.range } : null
}

function segments(original: string, map: FoldedText, ranges: Range[]): TextSegment[] {
  if (ranges.length === 0) return original ? [{ text: original, match: false }] : []
  const spans = ranges
    .map(([s, e]): Range => [map.origin[s] ?? original.length, map.originEnd[e - 1] ?? original.length])
    .sort((a, b) => a[0] - b[0])
  const merged: Range[] = []
  for (const span of spans) {
    const last = merged[merged.length - 1]
    if (last && span[0] <= last[1]) last[1] = Math.max(last[1], span[1])
    else merged.push([...span])
  }
  const out: TextSegment[] = []
  let cursor = 0
  for (const [s, e] of merged) {
    if (s > cursor) out.push({ text: original.slice(cursor, s), match: false })
    out.push({ text: original.slice(s, e), match: true })
    cursor = e
  }
  if (cursor < original.length) out.push({ text: original.slice(cursor), match: false })
  return out
}

/** Plain (unmarked) segments for an empty query. */
export function plainSegments(text: string): TextSegment[] {
  return text ? [{ text, match: false }] : []
}

export function matchEntry(query: string, fields: MatchFields): MatchResult | null {
  const context = fields.context ?? ''
  const tokens = foldText(query).split(/\s+/).filter(Boolean)
  if (tokens.length === 0) {
    return { score: 0, title: plainSegments(fields.title), context: plainSegments(context) }
  }

  const titleMap = foldWithMap(fields.title)
  const contextMap = foldWithMap(context)
  const keywords = foldText((fields.keywords ?? []).join(' '))
  const all: Field[] = [
    { name: 'title', folded: titleMap.folded, words: wordsOf(titleMap.folded) },
    { name: 'keywords', folded: keywords, words: wordsOf(keywords) },
    { name: 'context', folded: contextMap.folded, words: wordsOf(contextMap.folded) },
  ]

  let score = 0
  const titleRanges: Range[] = []
  const contextRanges: Range[] = []
  for (const token of tokens) {
    let best: { field: Field['name']; points: number; range: Range } | null = null
    for (const field of all) {
      const hit = matchToken(token, field)
      if (!hit) continue
      const points = SCORES[field.name][hit.kind] + (field.name === 'title' && hit.range[0] === 0 ? 20 : 0)
      if (!best || points > best.points) best = { field: field.name, points, range: hit.range }
    }
    if (!best) return null
    score += best.points
    if (best.field === 'title') titleRanges.push(best.range)
    if (best.field === 'context') contextRanges.push(best.range)
  }

  return {
    score,
    title: segments(fields.title, titleMap, titleRanges),
    context: segments(context, contextMap, contextRanges),
  }
}
