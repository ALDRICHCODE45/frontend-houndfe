// ODD move-sale T4 Part A (L10 L2; doc 79 §4 «Tras un corte de red, la forma de confirmar es GET /sales/:id»):
// after an unknown outcome (no answer, 5xx, timeout) a re-read that still shows the sale unmoved is NOT
// «No se movió»: the server may still be finishing. The words soften, «Comprobar» stays, nothing is resent.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { saleMoveApi, SaleMoveRequestError } from '../../api/saleMove.api'
import { saleApi } from '../../api/sale.api'
import { useSaleMoveCommit } from '../useSaleMoveCommit'
import type { SaleMoveRequest } from '../../interfaces/sale-move.types'

vi.mock('../../api/saleMove.api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/saleMove.api')>()
  return { ...actual, saleMoveApi: { ...actual.saleMoveApi, move: vi.fn() } }
})
vi.mock('../../api/sale.api', () => ({ saleApi: { getById: vi.fn() } }))

const move = vi.mocked(saleMoveApi.move)
const getById = vi.mocked(saleApi.getById)

const BODY: SaleMoveRequest = {
  targetTenantId: 'norte',
  targetCashSessionId: 'n1',
  reason: 'Error de sucursal',
  token: 'tok-1',
  productResolutions: [],
  paymentMethodResolutions: [],
}
const CTX = { originName: 'Sucursal Centro', targetName: 'Sucursal Norte', preview: null }

beforeEach(() => {
  move.mockReset()
  getById.mockReset()
})

describe('useSaleMoveCommit · not seen moved yet (L2)', () => {
  it.each([
    ['a 504', new SaleMoveRequestError(504, null)],
    ['no answer', new SaleMoveRequestError(null, null)],
    ['a 500', new SaleMoveRequestError(500, 'INTERNAL')],
  ])('%s and the sale still CONFIRMED: softened words, «Comprobar» only, never «No se movió»', async (_label, error) => {
    move.mockRejectedValueOnce(error)
    getById.mockResolvedValueOnce({ id: 's1', status: 'CONFIRMED' } as never)
    const commit = useSaleMoveCommit(ref('s1'))
    await commit.submit(BODY, CTX)
    expect(commit.phase.value).toBe('unknown')
    expect(commit.failure.value).toMatchObject({ code: 'NOT_SEEN_YET', action: 'confirm', refused: false })
    expect(commit.failure.value!.title).toBe('Todavía no se ve movida')
    expect(commit.failure.value!.text).toContain('Todavía no se ve movida; vuelve a comprobar en un momento')
    expect(commit.failure.value!.text).toContain('No se vuelve a enviar nada.')
    expect(`${commit.failure.value!.title} ${commit.failure.value!.text}`).not.toContain('No se movió')
  })

  it('a «Mover» click while not seen yet sends nothing; «Comprobar» only reads', async () => {
    move.mockRejectedValueOnce(new SaleMoveRequestError(504, null))
    getById.mockResolvedValueOnce({ id: 's1', status: 'CONFIRMED' } as never)
    const commit = useSaleMoveCommit(ref('s1'))
    await commit.submit(BODY, CTX)
    await commit.submit(BODY, CTX)
    expect(move).toHaveBeenCalledTimes(1)
    // Still not moved on the second read: the same soft words, still «Comprobar».
    getById.mockResolvedValueOnce({ id: 's1', status: 'CONFIRMED' } as never)
    await commit.confirm(CTX)
    expect(commit.phase.value).toBe('unknown')
    expect(commit.failure.value).toMatchObject({ code: 'NOT_SEEN_YET', action: 'confirm' })
    // The server finished meanwhile: success, read from the sale.
    getById.mockResolvedValueOnce({
      id: 's1',
      status: 'MOVED',
      movedTo: { tenantId: 'norte', branchName: 'Sucursal Norte', saleId: 'sn', folio: 'A-31', by: { userId: 'u', name: 'Ana' }, at: '2026-12-14T10:16:00Z', reason: 'x' },
    } as never)
    await commit.confirm(CTX)
    expect(move).toHaveBeenCalledTimes(1)
    expect(getById).toHaveBeenCalledTimes(3)
    expect(commit.phase.value).toBe('done')
    expect(commit.outcome.value).toMatchObject({ targetSaleId: 'sn', targetFolio: 'A-31', confirmedByRead: true })
  })

  it('closing the panel starts over (a later attempt after reopening is a new key)', async () => {
    move.mockRejectedValueOnce(new SaleMoveRequestError(504, null))
    getById.mockResolvedValueOnce({ id: 's1', status: 'CONFIRMED' } as never)
    const commit = useSaleMoveCommit(ref('s1'))
    await commit.submit(BODY, CTX)
    commit.reset()
    expect(commit.phase.value).toBe('idle')
    move.mockResolvedValueOnce({ originSaleId: 's1', targetSaleId: 'sn', targetFolio: 'A-31', warnings: [] })
    await commit.submit(BODY, CTX)
    expect(move).toHaveBeenCalledTimes(2)
    expect(move.mock.calls[1]![2]).not.toBe(move.mock.calls[0]![2])
  })
})
