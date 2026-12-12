/** linked-products T5 (S5, handoff 75 §6): words and selection of «Vincular con otras sucursales». */
import { describe, expect, it } from 'vitest'
import type { LinkGroupResult, LinkSuggestion, LinkSuggestionCandidate } from '../../interfaces/product-links.types'
import {
  buildLinkGroups,
  chunkGroups,
  confidenceLabel,
  dismissalResultView,
  linkResultView,
  matchReasonLabel,
  pickCandidate,
  rowBranches,
  rowMissingChoices,
  selectAllExact,
  toggleRow,
  variantMatchesView,
} from '../linkSuggestions'

function candidate(over: Partial<LinkSuggestionCandidate>): LinkSuggestionCandidate {
  return {
    tenantId: 'norte', branchName: 'Norte', productId: 'n1', productName: 'Arena 9kg', sku: null, barcode: null,
    groupId: null, reasons: ['SKU'], confidence: 'EXACT', dismissed: null, ...over,
  }
}

function row(id: string, candidates: LinkSuggestionCandidate[], ambiguousBranches: string[] = []): LinkSuggestion {
  return {
    product: { productId: id, productName: `Producto ${id}`, sku: null, barcode: null, groupId: null, linkedBranchCount: 0 },
    candidates,
    ambiguousBranches,
  }
}

const exactRow = row('p1', [candidate({ productId: 'n1', reasons: ['BARCODE', 'SKU'] })])
const possibleRow = row('p2', [candidate({ productId: 'n2', reasons: ['NAME'], confidence: 'POSSIBLE' })])
const mixedRow = row('p3', [
  candidate({ productId: 'n3' }),
  candidate({ tenantId: 'sur', branchName: 'Sur', productId: 's3', reasons: ['NAME'], confidence: 'POSSIBLE' }),
])
const ambiguousRow = row(
  'p4',
  [candidate({ productId: 'n4a', reasons: ['BARCODE'] }), candidate({ productId: 'n4b', reasons: ['BARCODE_TWIN'] })],
  ['norte'],
)
const halfAmbiguousRow = row(
  'p5',
  [
    candidate({ tenantId: 'sur', branchName: 'Sur', productId: 's5' }),
    candidate({ productId: 'n5a' }),
    candidate({ productId: 'n5b' }),
  ],
  ['norte'],
)

describe('reasons and confidence in words', () => {
  it.each([
    ['SKU', 'Mismo SKU'],
    ['BARCODE', 'Mismo código de barras'],
    ['BARCODE_TWIN', 'Mismo código (UPC/EAN)'],
    ['NAME', 'Mismo nombre'],
  ] as const)('%s → %s', (reason, words) => {
    expect(matchReasonLabel(reason)).toBe(words)
  })

  it('says Exacta / Posible', () => {
    expect(confidenceLabel('EXACT')).toBe('Exacta')
    expect(confidenceLabel('POSSIBLE')).toBe('Posible')
  })
})

describe('rows by branch', () => {
  it('groups the candidates per branch and marks the ambiguous ones', () => {
    expect(rowBranches(halfAmbiguousRow).map((branch) => [branch.tenantId, branch.ambiguous, branch.candidates.length])).toEqual([
      ['sur', false, 1],
      ['norte', true, 2],
    ])
  })

  it('treats two candidates of one branch as ambiguous even if the server forgot to say so', () => {
    const forgot = row('p9', [candidate({ productId: 'a' }), candidate({ productId: 'b' })])
    expect(rowBranches(forgot)[0]!.ambiguous).toBe(true)
  })
})

describe('«Seleccionar todas las exactas»', () => {
  it('takes exact candidates only, never POSSIBLE ones nor an ambiguous branch', () => {
    const choices = selectAllExact([exactRow, possibleRow, mixedRow, ambiguousRow, halfAmbiguousRow], {})
    expect(choices).toEqual({
      p1: { norte: 'n1' },
      p3: { norte: 'n3' },
      p5: { sur: 's5' },
    })
  })

  it('keeps what the person already chose', () => {
    const choices = selectAllExact([exactRow, mixedRow], { p3: { norte: 'n3', sur: 's3' } })
    expect(choices.p3).toEqual({ norte: 'n3', sur: 's3' })
  })

  it('skips dismissed candidates', () => {
    const dismissed = row('p6', [candidate({ productId: 'n6', dismissed: { id: 'd', byName: 'Laura', at: null } })])
    expect(selectAllExact([dismissed], {})).toEqual({})
  })
})

describe('selecting one row', () => {
  it('selects the exact candidates of the row and leaves a POSSIBLE one of another branch out', () => {
    expect(toggleRow({}, mixedRow)).toEqual({ choices: { p3: { norte: 'n3' } }, attention: [] })
  })

  it('selects a row with only a possible match when the person marks it', () => {
    expect(toggleRow({}, possibleRow).choices).toEqual({ p2: { norte: 'n2' } })
  })

  it('a second tap clears the row', () => {
    expect(toggleRow({ p1: { norte: 'n1' } }, exactRow).choices).toEqual({})
  })

  it('an ambiguous branch is never auto-picked: the row asks for a choice', () => {
    const result = toggleRow({}, ambiguousRow)
    expect(result.choices).toEqual({})
    expect(result.attention).toEqual(['norte'])
  })

  it('picking one candidate of an ambiguous branch replaces the other (one per branch)', () => {
    let choices = pickCandidate({}, ambiguousRow, 'norte', 'n4a')
    expect(choices).toEqual({ p4: { norte: 'n4a' } })
    choices = pickCandidate(choices, ambiguousRow, 'norte', 'n4b')
    expect(choices).toEqual({ p4: { norte: 'n4b' } })
    // Picking the chosen one again leaves the branch out; the empty row is no longer selected.
    expect(pickCandidate(choices, ambiguousRow, 'norte', 'n4b')).toEqual({})
  })

  it('says which ambiguous branches still need a choice in a selected row', () => {
    const choices = toggleRow({}, halfAmbiguousRow).choices
    expect(choices).toEqual({ p5: { sur: 's5' } })
    expect(rowMissingChoices(halfAmbiguousRow, choices.p5)).toEqual(['norte'])
    expect(rowMissingChoices(halfAmbiguousRow, { sur: 's5', norte: 'n5a' })).toEqual([])
  })
})

describe('groups for POST /product-links', () => {
  it('one group per selected row: this branch first, then each chosen candidate', () => {
    const groups = buildLinkGroups(
      [
        { row: mixedRow, choice: { norte: 'n3', sur: 's3' } },
        { row: exactRow, choice: { norte: 'n1' } },
        { row: possibleRow, choice: {} },
      ],
      'centro',
    )
    expect(groups).toEqual([
      { members: [{ tenantId: 'centro', productId: 'p3' }, { tenantId: 'norte', productId: 'n3' }, { tenantId: 'sur', productId: 's3' }] },
      { members: [{ tenantId: 'centro', productId: 'p1' }, { tenantId: 'norte', productId: 'n1' }] },
    ])
  })

  it('chunks at 200 groups per call', () => {
    const many = Array.from({ length: 401 }, (_, index) => ({ members: [{ tenantId: 'centro', productId: `p${index}` }] }))
    expect(chunkGroups(many).map((part) => part.length)).toEqual([200, 200, 1])
    expect(chunkGroups([])).toEqual([])
  })
})

describe('link results in words', () => {
  const names = { names: 'Centro y Norte', noEditIn: [] as string[] }
  const view = (result: LinkGroupResult, context = names) => linkResultView(result, context)
  const linked = (over: Partial<Extract<LinkGroupResult, { status: 'LINKED' }>> = {}): LinkGroupResult => ({
    status: 'LINKED', groupId: 'g1', merged: false, variantMatches: { matched: [], unmatched: [] }, ...over,
  })

  it('WOULD_LINK says a new link, joining an existing group, or merging groups', () => {
    expect(view({ ...linked(), status: 'WOULD_LINK', groupId: null })).toMatchObject({ tone: 'success', badge: 'Se vinculará', text: 'Se vincularán Centro y Norte.' })
    expect(view({ ...linked(), status: 'WOULD_LINK', groupId: 'g1' }).text).toBe('Se unirá a un grupo existente con Centro y Norte.')
    expect(view({ ...linked(), status: 'WOULD_LINK', groupId: 'g1', merged: true }).text).toBe('Se unirán dos grupos en uno: Centro y Norte.')
  })

  it('LINKED says it is done', () => {
    expect(view(linked({ groupId: null }))).toMatchObject({ tone: 'success', badge: 'Vinculado', text: 'Quedaron vinculados Centro y Norte.' })
    expect(view(linked({ merged: true })).text).toBe('Se unieron dos grupos en uno: Centro y Norte.')
  })

  it.each([
    ['NOT_A_MEMBER', 'No perteneces a alguna de estas sucursales. No se vinculó.'],
    ['TENANT_INACTIVE', 'Alguna de estas sucursales está inactiva. No se vinculó.'],
    ['NO_PERMISSION', 'Te falta el permiso «Editar productos» en alguna de estas sucursales. No se vinculó.'],
    ['NOT_FOUND', 'Alguno de estos productos ya no existe o está archivado. No se vinculó.'],
    ['BRANCH_TWICE', 'Elegiste dos productos de la misma sucursal. No se vinculó.'],
    ['TOO_FEW_MEMBERS', 'Falta un producto de otra sucursal. No se vinculó.'],
    [
      'GROUP_CONFLICT',
      'Ya están vinculados con productos distintos de una misma sucursal: unirlos dejaría dos productos de esa sucursal juntos. No se vinculó.',
    ],
    ['ALREADY_LINKED', 'Ya estaban vinculados entre sí. No cambia nada.'],
  ] as const)('SKIPPED %s in words', (reason, text) => {
    expect(view({ status: 'SKIPPED', reason, groupId: null }).text).toBe(text)
  })

  it('names the branches without «Editar productos» when known', () => {
    expect(view({ status: 'SKIPPED', reason: 'NO_PERMISSION', groupId: null }, { names: 'Centro y Norte', noEditIn: ['Norte'] }).text).toBe(
      'Te falta el permiso «Editar productos» en Norte. No se vinculó.',
    )
  })

  it('FAILED offers a retry', () => {
    expect(view({ status: 'FAILED' })).toMatchObject({ tone: 'danger', badge: 'Falló', retry: true })
    expect(view({ status: 'SKIPPED', reason: 'NOT_FOUND', groupId: null }).retry).toBe(false)
    expect(view({ status: 'SKIPPED', reason: 'ALREADY_LINKED', groupId: 'g1' }).tone).toBe('neutral')
  })
})

describe('variant matches in words', () => {
  const branchName = (tenantId: string) => ({ centro: 'Centro', norte: 'Norte', sur: 'Sur' })[tenantId] ?? 'Otra sucursal'
  it('says how many paired and by what, and what is left without a pair per branch', () => {
    const view = variantMatchesView(
      {
        matched: [
          { variantLinkKey: 'k1', matchedBy: 'BARCODE', variants: [{ tenantId: 'centro', variantId: 'v1', name: 'Rojo / M' }, { tenantId: 'norte', variantId: 'w1', name: 'Rojo / M' }] },
          { variantLinkKey: 'k2', matchedBy: 'BARCODE', variants: [{ tenantId: 'centro', variantId: 'v2', name: 'Rojo / L' }, { tenantId: 'norte', variantId: 'w2', name: 'Rojo L' }] },
          { variantLinkKey: 'k3', matchedBy: 'COMBINATION', variants: [{ tenantId: 'centro', variantId: 'v3', name: 'Azul / S' }, { tenantId: 'norte', variantId: 'w3', name: 'azul / s' }] },
        ],
        unmatched: [
          { tenantId: 'norte', variantId: 'w4', name: 'Verde / L' },
          { tenantId: 'centro', variantId: 'v5', name: 'Negro / XL' },
          { tenantId: 'norte', variantId: 'w6', name: 'Gris / M' },
        ],
      },
      'centro',
      branchName,
    )
    expect(view.matched).toBe('3 variantes con pareja: 2 por código de barras y 1 por opciones.')
    expect(view.unmatched).toEqual([
      { tenantId: 'centro', text: 'Sin pareja en Centro: Negro / XL.' },
      { tenantId: 'norte', text: 'Sin pareja en Norte: Verde / L y Gris / M.' },
    ])
  })

  it('says nothing for products without variants', () => {
    expect(variantMatchesView({ matched: [], unmatched: [] }, 'centro', branchName)).toEqual({ matched: null, unmatched: [] })
  })

  it('one pair by SKU', () => {
    const view = variantMatchesView(
      { matched: [{ variantLinkKey: null, matchedBy: 'SKU', variants: [{ tenantId: 'centro', variantId: 'v', name: 'A' }, { tenantId: 'sur', variantId: 'w', name: 'A' }] }], unmatched: [] },
      'centro',
      branchName,
    )
    expect(view.matched).toBe('1 variante con pareja: por SKU.')
  })
})

describe('«No son el mismo» results in words', () => {
  it.each([
    [{ status: 'DISMISSED', id: 'd1' }, true, 'Listo: no volveremos a sugerirlos juntos.'],
    [{ status: 'ALREADY_DISMISSED', id: 'd1' }, true, 'Ya estaba marcado como «No son el mismo».'],
    [{ status: 'SKIPPED', reason: 'NOT_A_MEMBER' }, false, 'No perteneces a Norte o está inactiva. No se guardó.'],
    [{ status: 'SKIPPED', reason: 'NO_PERMISSION' }, false, 'Te falta el permiso «Ver productos» en Norte. No se guardó.'],
    [{ status: 'SKIPPED', reason: 'NOT_FOUND' }, false, 'Uno de los dos productos ya no existe. No se guardó.'],
    [{ status: 'SKIPPED', reason: 'SAME_BRANCH' }, false, 'Los dos productos son de la misma sucursal. No se guardó.'],
    [{ status: 'SKIPPED', reason: 'NOT_SESSION_BRANCH' }, false, 'Solo puedes descartarlo desde la sucursal de uno de los dos productos. No se guardó.'],
  ] as const)('%j', (result, ok, text) => {
    expect(dismissalResultView(result, 'Norte')).toEqual({ ok, text })
  })
})
