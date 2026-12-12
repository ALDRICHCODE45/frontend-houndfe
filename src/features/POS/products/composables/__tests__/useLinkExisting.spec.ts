/** linked-products T5 (handoff 75 §6.2): «Vincular N» = dryRun → confirmation → real POST → retry one group. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { productLinksApi } from '../../api/product-links.api'
import type { LinkGroupRequest, LinkGroupResult } from '../../interfaces/product-links.types'
import { useLinkExisting, type LinkEntryInput } from '../useLinkExisting'

vi.mock('../../api/product-links.api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/product-links.api')>()
  return { ...actual, productLinksApi: { ...actual.productLinksApi, link: vi.fn() } }
})

const link = vi.mocked(productLinksApi.link)

function entry(index: number): LinkEntryInput {
  return {
    key: `p${index}`,
    productName: `Producto ${index}`,
    group: { members: [{ tenantId: 'centro', productId: `p${index}` }, { tenantId: 'norte', productId: `n${index}` }] },
  }
}

const would: LinkGroupResult = { status: 'WOULD_LINK', groupId: null, merged: false, variantMatches: { matched: [], unmatched: [] } }
const linked: LinkGroupResult = { status: 'LINKED', groupId: 'g', merged: false, variantMatches: { matched: [], unmatched: [] } }

beforeEach(() => vi.clearAllMocks())

describe('useLinkExisting', () => {
  it('asks a dryRun first and writes nothing until confirmed', async () => {
    link.mockResolvedValueOnce([would, { status: 'SKIPPED', reason: 'GROUP_CONFLICT', groupId: null }])
    const onLinked = vi.fn()
    const flow = useLinkExisting({ onLinked })

    await flow.preview([entry(1), entry(2)])

    expect(link).toHaveBeenCalledTimes(1)
    expect(link).toHaveBeenCalledWith([entry(1).group, entry(2).group], { dryRun: true })
    expect(flow.phase.value).toBe('confirm')
    expect(flow.willLink.value).toBe(1)
    expect(flow.entries.value.map((item) => item.preview?.status)).toEqual(['WOULD_LINK', 'SKIPPED'])
    expect(onLinked).not.toHaveBeenCalled()
  })

  it('then links only the groups that would link, and keeps the skipped ones as their result', async () => {
    link.mockResolvedValueOnce([would, { status: 'SKIPPED', reason: 'ALREADY_LINKED', groupId: 'g0' }, would])
    link.mockResolvedValueOnce([linked, { status: 'FAILED' }])
    const onLinked = vi.fn()
    const flow = useLinkExisting({ onLinked })
    await flow.preview([entry(1), entry(2), entry(3)])

    await flow.confirm()

    expect(link).toHaveBeenNthCalledWith(2, [entry(1).group, entry(3).group], { dryRun: false })
    expect(flow.phase.value).toBe('done')
    expect(flow.entries.value.map((item) => item.result?.status)).toEqual(['LINKED', 'SKIPPED', 'FAILED'])
    expect(onLinked).toHaveBeenCalledTimes(1)
  })

  it('chunks at 200 groups per call, for the dryRun and for the real POST', async () => {
    const inputs = Array.from({ length: 250 }, (_, index) => entry(index))
    link.mockImplementation(async (groups: readonly LinkGroupRequest[], options) =>
      groups.map(() => (options.dryRun ? would : linked)),
    )
    const flow = useLinkExisting({ onLinked: vi.fn() })
    await flow.preview(inputs)
    await flow.confirm()

    expect(link.mock.calls.map(([groups, options]) => [groups.length, options.dryRun])).toEqual([
      [200, true],
      [50, true],
      [200, false],
      [50, false],
    ])
    expect(flow.entries.value.every((item) => item.result?.status === 'LINKED')).toBe(true)
  })

  it('a chunk that fails to send reports its groups as FAILED, never as linked', async () => {
    const inputs = Array.from({ length: 201 }, (_, index) => entry(index))
    link.mockImplementation(async (groups: readonly LinkGroupRequest[], options) => {
      if (!options.dryRun && groups.length === 1) throw new Error('network')
      return groups.map(() => (options.dryRun ? would : linked))
    })
    const flow = useLinkExisting({ onLinked: vi.fn() })
    await flow.preview(inputs)
    await flow.confirm()
    expect(flow.entries.value.at(-1)?.result).toEqual({ status: 'FAILED' })
    expect(flow.entries.value[0]?.result?.status).toBe('LINKED')
  })

  it('«Reintentar» sends only that group, for real', async () => {
    link.mockResolvedValueOnce([would, would])
    link.mockResolvedValueOnce([{ status: 'FAILED' }, linked])
    link.mockResolvedValueOnce([linked])
    const onLinked = vi.fn()
    const flow = useLinkExisting({ onLinked })
    await flow.preview([entry(1), entry(2)])
    await flow.confirm()

    await flow.retry('p1')

    expect(link).toHaveBeenLastCalledWith([entry(1).group], { dryRun: false })
    expect(flow.entries.value.map((item) => item.result?.status)).toEqual(['LINKED', 'LINKED'])
    expect(onLinked).toHaveBeenCalledTimes(2)
  })

  it('a dryRun that cannot be read keeps the selection and says so', async () => {
    link.mockRejectedValueOnce(new Error('offline'))
    const flow = useLinkExisting({ onLinked: vi.fn() })
    await flow.preview([entry(1)])
    expect(flow.phase.value).toBe('idle')
    expect(flow.error.value).toBe('No se pudo revisar qué se vincularía. Inténtalo de nuevo; no se vinculó nada.')
  })

  it('nothing to link: the confirmation has no groups to send', async () => {
    link.mockResolvedValueOnce([{ status: 'SKIPPED', reason: 'NOT_FOUND', groupId: null }])
    const flow = useLinkExisting({ onLinked: vi.fn() })
    await flow.preview([entry(1)])
    expect(flow.willLink.value).toBe(0)
    await flow.confirm()
    expect(link).toHaveBeenCalledTimes(1)
  })
})
