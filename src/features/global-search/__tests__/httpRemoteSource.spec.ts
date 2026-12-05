import { beforeEach, describe, expect, it, vi } from 'vitest'
import { http } from '@/core/shared/api/http'
import { createHttpSearchSources } from '../remote/httpRemoteSource'

/**
 * ODD global-search T3b/T3c: the real remote source over the shared `http`
 * (handoff 47 §1 GET /search, §7 GET/POST/DELETE /me/search-recents).
 */

vi.mock('@/core/shared/api/http', () => ({ http: { get: vi.fn(), post: vi.fn(), delete: vi.fn() } }))

const get = vi.mocked(http.get)
const post = vi.mocked(http.post)
const del = vi.mocked(http.delete)

beforeEach(() => {
  get.mockReset()
  post.mockReset()
  del.mockReset()
})

describe('GET /search adapter', () => {
  it('is available and sends q, the scopes as CSV, the limit and the abort signal', async () => {
    const response = { groups: [], exact: null }
    get.mockResolvedValue({ data: response })
    const { remote } = createHttpSearchSources()
    const controller = new AbortController()
    expect(remote.available).toBe(true)
    await expect(
      remote.searchRemote('croqueta', ['products', 'customers'], { signal: controller.signal, limit: 3 }),
    ).resolves.toEqual(response)
    expect(get).toHaveBeenCalledWith('/search', {
      params: { q: 'croqueta', scopes: 'products,customers', limit: 3 },
      signal: controller.signal,
    })
  })

  it('clamps the limit to 1–10 and the query to 200 characters (400 otherwise)', async () => {
    get.mockResolvedValue({ data: { groups: [], exact: null } })
    const { remote } = createHttpSearchSources()
    await remote.searchRemote('x'.repeat(250), ['sales'], { limit: 50 })
    const params = (get.mock.calls[0]![1] as { params: { q: string; limit: number } }).params
    expect(params.q).toHaveLength(200)
    expect(params.limit).toBe(10)
  })

  it('tolerates a response without groups (never breaks the palette)', async () => {
    get.mockResolvedValue({ data: {} })
    const { remote } = createHttpSearchSources()
    await expect(remote.searchRemote('cro', ['products'])).resolves.toEqual({ groups: [], exact: null })
  })
})

describe('/me/search-recents', () => {
  it('GET lists the recents', async () => {
    const list = [{ kind: 'page', refId: '/pos/caja', label: 'Caja', at: '2026-12-04T10:00:00.000Z' }]
    get.mockResolvedValue({ data: list })
    const { recents } = createHttpSearchSources()
    await expect(recents.list()).resolves.toEqual(list)
    expect(get).toHaveBeenCalledWith('/me/search-recents', expect.objectContaining({}))
  })

  it('POST trims and collapses the label, caps it at 120, and never sends a refId for a query', async () => {
    post.mockResolvedValue({ data: {} })
    const { recents } = createHttpSearchSources()
    await recents.add({ kind: 'query', refId: 'nope', label: '  croqueta    premium ' })
    expect(post).toHaveBeenCalledWith('/me/search-recents', { kind: 'query', label: 'croqueta premium' })
    await recents.add({ kind: 'product', refId: 'p-1', label: 'A'.repeat(130) })
    expect(post).toHaveBeenLastCalledWith('/me/search-recents', { kind: 'product', refId: 'p-1', label: 'A'.repeat(120) })
  })

  it('POST skips a blank label and an entity without refId (the server would answer 400)', async () => {
    const { recents } = createHttpSearchSources()
    await recents.add({ kind: 'query', label: '   ' })
    await recents.add({ kind: 'customer', label: 'José' })
    expect(post).not.toHaveBeenCalled()
  })

  it('DELETE clears them', async () => {
    del.mockResolvedValue({ data: undefined })
    const { recents } = createHttpSearchSources()
    await recents.clear()
    expect(del).toHaveBeenCalledWith('/me/search-recents')
  })
})
