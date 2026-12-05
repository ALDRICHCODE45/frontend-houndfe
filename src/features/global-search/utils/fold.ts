/**
 * Accent- and case-folding with a map back to the original string, so a match
 * found on the folded text highlights the exact original characters
 * («cotizacion» marks «cotización»).
 */

const MARKS = /\p{M}+/gu

function foldChar(char: string): string {
  return char.normalize('NFD').replace(MARKS, '').toLowerCase()
}

/** Lowercase without diacritics: «Cotización CRÉDITO» → «cotizacion credito». */
export function foldText(value: string): string {
  return value.normalize('NFD').replace(MARKS, '').toLowerCase()
}

export interface FoldedText {
  folded: string
  /** origin[i] = index in the original string of folded char i. */
  origin: number[]
  /** originEnd[i] = end index (exclusive) in the original of folded char i. */
  originEnd: number[]
}

export function foldWithMap(value: string): FoldedText {
  let folded = ''
  const origin: number[] = []
  const originEnd: number[] = []
  let index = 0
  for (const char of value) {
    const f = foldChar(char)
    for (let k = 0; k < f.length; k++) {
      origin.push(index)
      originEnd.push(index + char.length)
    }
    folded += f
    index += char.length
  }
  return { folded, origin, originEnd }
}
