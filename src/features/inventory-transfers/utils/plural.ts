// One pluralization helper for every count in the transfers copy (neutral Mexican Spanish). 1 is singular; 0 and
// many are plural («0 piezas»).
export const plural = (count: number, singular: string, pluralForm: string) => count === 1 ? singular : pluralForm
export const countText = (count: number, singular: string, pluralForm: string) => `${count} ${plural(count, singular, pluralForm)}`

export const piecesText = (count: number) => countText(count, 'pieza', 'piezas')
export const productsText = (count: number) => countText(count, 'producto', 'productos')
export const transfersText = (count: number) => countText(count, 'traspaso', 'traspasos')
export const daysText = (count: number) => countText(count, 'día', 'días')
export const lotsText = (count: number) => countText(count, 'lote', 'lotes')

/** «Falta 1 pieza» / «Faltan 2 piezas». */
export const missingText = (count: number) => `${plural(count, 'Falta', 'Faltan')} ${piecesText(count)}`
/** What happened at receive: «Faltó 1 pieza» / «Faltaron 2 piezas», «Sobró 1 pieza» / «Sobraron 2 piezas». */
export function arrivedText(count: number, kind: 'missing' | 'extra'): string {
  return kind === 'missing' ? `${plural(count, 'Faltó', 'Faltaron')} ${piecesText(count)}` : `${plural(count, 'Sobró', 'Sobraron')} ${piecesText(count)}`
}
export const extraText = (count: number) => arrivedText(count, 'extra')
/** «La pieza regresa» / «Las 2 piezas regresan», with the verb in both forms. */
export const thePiecesText = (count: number, verbSingular: string, verbPlural: string) =>
  count === 1 ? `La pieza ${verbSingular}` : `Las ${piecesText(count)} ${verbPlural}`
/** «esta pieza» / «estas 3 piezas». */
export const theseText = (count: number) => count === 1 ? 'esta pieza' : `estas ${piecesText(count)}`
