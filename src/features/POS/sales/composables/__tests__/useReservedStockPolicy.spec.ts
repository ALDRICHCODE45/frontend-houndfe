// Live audit H1: the sale screen reads the branch reserved-stock policy only with read:PosSettings.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'

const codes = vi.hoisted(() => ({ set: new Set<string>() }))
vi.mock('@/features/auth/stores/useAuthStore', () => ({
  useAuthStore: () => ({ currentTenantId: 'tenant-1', userCan: (a: string, s: string) => codes.set.has(`${a}:${s}`) }),
}))
const get = vi.hoisted(() => vi.fn())
vi.mock('@/features/system/pos-settings/api/posSettings.api', () => ({ posSettingsApi: { get } }))

import { useReservedStockPolicy } from '../useReservedStockPolicy'

function run() {
  let policy: ReturnType<typeof useReservedStockPolicy> | undefined
  mount(defineComponent({ setup() { policy = useReservedStockPolicy(); return () => h('div') } }), {
    global: { plugins: [[VueQueryPlugin, { queryClient: new QueryClient({ defaultOptions: { queries: { retry: false } } }) }]] },
  })
  return () => policy!.value
}

beforeEach(() => {
  get.mockReset().mockResolvedValue({ manualPriceManagerApprovalPercent: null, stockDeductionMode: 'AT_DELIVERY', reservedStockPolicy: 'ALLOW_WITH_PIN', updatedAt: null })
})

describe('useReservedStockPolicy', () => {
  it('reads the policy with read:PosSettings', async () => {
    codes.set = new Set(['read:PosSettings'])
    const policy = run()
    await flushPromises()
    expect(get).toHaveBeenCalledWith('tenant-1')
    expect(policy()).toBe('ALLOW_WITH_PIN')
  })

  it('is null (the charge decides) without read:PosSettings, and never asks', async () => {
    codes.set = new Set()
    const policy = run()
    await flushPromises()
    expect(get).not.toHaveBeenCalled()
    expect(policy()).toBeNull()
  })
})
