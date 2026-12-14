import { describe, expect, it } from 'vitest'
import { saleMoveQueryKeys, saleQueryKeys } from '../query-keys'

// ODD move-sale T2 (doc 79 §2, §3): eligibility and preview depend on the branch, the person and
// the sale (and the preview on the target). Outside the 'sales' prefix, so a broad sales
// invalidation never re-runs a preview (and swaps its token) behind the person's back.
describe('saleMoveQueryKeys', () => {
  it('nests eligibility and preview under one sale prefix', () => {
    const all = saleMoveQueryKeys.sale('t1', 'u1', 's1')
    expect(all).toEqual(['sale-move', 't1', 'u1', 's1'])
    expect(saleMoveQueryKeys.eligibility('t1', 'u1', 's1')).toEqual(['sale-move', 't1', 'u1', 's1', 'eligibility'])
    expect(saleMoveQueryKeys.preview('t1', 'u1', 's1', 'norte')).toEqual(['sale-move', 't1', 'u1', 's1', 'preview', 'norte'])
    expect(saleMoveQueryKeys.preview('t1', 'u1', 's1', 'norte').slice(0, 4)).toEqual([...all])
  })

  it('isolates branches, people, sales and targets, and stays outside the sales prefix', () => {
    expect(saleMoveQueryKeys.eligibility('t2', 'u1', 's1')).not.toEqual(saleMoveQueryKeys.eligibility('t1', 'u1', 's1'))
    expect(saleMoveQueryKeys.eligibility('t1', 'u2', 's1')).not.toEqual(saleMoveQueryKeys.eligibility('t1', 'u1', 's1'))
    expect(saleMoveQueryKeys.preview('t1', 'u1', 's1', 'sur')).not.toEqual(saleMoveQueryKeys.preview('t1', 'u1', 's1', 'norte'))
    expect(saleMoveQueryKeys.sale('t1', 'u1', 's1')[0]).not.toBe(saleQueryKeys.detail('t1', 's1')[0])
  })
})
