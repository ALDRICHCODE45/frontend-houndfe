/**
 * T15 (CLIENTES-17 follow-up): the numbered pager of the customer's sales history names its
 * buttons in Spanish, like the shared DataTablePagination, never Reka's English defaults.
 */
import { describe, expect, it } from 'vitest'
import { computed, shallowRef } from 'vue'
import { mountWithUApp } from '@/test/mountWithUApp'
import CustomerSalesHistoryPager from '../CustomerSalesHistoryPager.vue'

function history() {
  return {
    page: shallowRef(2),
    pageSize: shallowRef(10),
    pageSizeOptions: [5, 10, 20, 50],
    response: shallowRef({ data: [], pagination: { page: 2, limit: 10, total: 30, totalPages: 3 } }),
    isFetching: shallowRef(false),
    rangeLabel: computed(() => '11–20 de 30'),
    filterSummaryLabel: computed(() => null),
  }
}

describe('CustomerSalesHistoryPager — Spanish page buttons', () => {
  it('names every pager button in Spanish', () => {
    const wrapper = mountWithUApp(CustomerSalesHistoryPager, { props: { history: history() } })
    const labels = wrapper
      .findAll('[data-testid="history-pagination-controls"] button, [data-testid="history-pagination-controls"] a')
      .map((button) => button.attributes('aria-label'))
    expect(labels).toEqual(
      expect.arrayContaining(['Primera página', 'Página anterior', 'Página 2', 'Página siguiente', 'Última página']),
    )
    expect(wrapper.html()).not.toMatch(/First Page|Previous Page|Next Page|Last Page|"Page \d/)
  })
})
