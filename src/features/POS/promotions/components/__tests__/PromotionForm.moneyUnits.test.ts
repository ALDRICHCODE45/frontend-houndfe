// S6/L16 (pos-sale-ux-redesign): an ORDER_DISCOUNT FIXED promotion titled
// «$100 de descuento…» was stored with discountValue 100 (= $1). Contract:
// FIXED discountValue and minPurchaseAmountCents are CENTS (backend
// docs/promotions-frontend.md §6.3); PERCENTAGE is 1..100 as typed.
// These tests drive the real form (create and edit) through the payload
// builders the detail view uses, so a pesos/cents slip on any path fails here.
import { describe, it, expect } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { VueQueryPlugin, QueryClient } from '@tanstack/vue-query'
import PromotionForm from '../PromotionForm.vue'
import type { PromotionFormState, PromotionResponse, PromotionType } from '../../interfaces/promotion.types'
import { toCreatePayload, toUpdatePayload } from '../../composables/usePromotionForm'

const STUBS = {
  UForm: {
    inheritAttrs: false,
    props: ['state', 'schema'],
    emits: ['submit'],
    template: '<form v-bind="$attrs" @submit.prevent="$emit(\'submit\', { data: state })"><slot /></form>',
  },
  UFormField: { props: ['label', 'name'], template: '<div><label>{{ label }}</label><slot /></div>' },
  UInput: {
    inheritAttrs: false,
    props: ['modelValue', 'placeholder'],
    emits: ['update:modelValue'],
    template: '<input v-bind="$attrs" :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />',
  },
  USelect: {
    inheritAttrs: false,
    props: ['modelValue', 'items'],
    emits: ['update:modelValue'],
    template:
      '<select :value="modelValue" @change="$emit(\'update:modelValue\', $event.target.value)"><option value=""></option><option v-for="i in items" :key="i.value" :value="i.value">{{ i.label }}</option></select>',
  },
  UBadge: { template: '<span><slot /></span>' },
  UIcon: { template: '<span />' },
  UButton: { props: ['type', 'loading'], template: '<button :type="type || \'button\'"><slot /></button>' },
  UAlert: { template: '<div />' },
  Alert: { template: '<div />' },
  PromotionConditionsSection: { template: '<div />' },
  PromotionTargetItemsSection: { template: '<div />' },
  PromotionSummaryCard: { template: '<div />' },
  PromotionCapacityField: { template: '<div />' },
}

const VALUE = '[data-testid="promotion-discount-value"]'
const MIN = '[data-testid="promotion-min-purchase"]'
const MIN_SWITCH = '[role="switch"][data-testid="min-purchase-switch"]'

function mountForm(type: PromotionType, props: Record<string, unknown> = {}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, enabled: false } } })
  return mount(PromotionForm, {
    props: { type, mode: 'create' as const, initialData: null, loading: false, ...props },
    global: { plugins: [[VueQueryPlugin, { queryClient }]], stubs: STUBS },
  })
}

function stored(type: 'PRODUCT_DISCOUNT' | 'ORDER_DISCOUNT', over: Partial<PromotionResponse>): PromotionResponse {
  return {
    id: 'promo-8895',
    title: '$100 de descuento en compras mayores a $1,000',
    type,
    method: 'AUTOMATIC',
    status: 'ACTIVE',
    botEligible: false,
    startDate: null,
    endDate: null,
    customerScope: 'ALL',
    discountType: 'FIXED',
    discountValue: null,
    minPurchaseAmountCents: null,
    appliesTo: type === 'PRODUCT_DISCOUNT' ? 'CATEGORIES' : null,
    buyQuantity: null,
    getQuantity: null,
    getDiscountPercent: null,
    buyTargetType: null,
    getTargetType: null,
    targetItems:
      type === 'PRODUCT_DISCOUNT'
        ? [{ id: 'ti-1', side: 'DEFAULT', targetType: 'CATEGORIES', targetId: 'cat-A' }]
        : [],
    customers: [],
    priceLists: [],
    daysOfWeek: [],
    createdAt: '2026-11-04T14:05:51.000Z',
    updatedAt: '2026-11-04T14:05:51.000Z',
    ...over,
  } as PromotionResponse
}

// The real UForm validates the schema before emitting; a fresh create form needs the
// other required answers (name, and the targets for a product discount).
async function fillRequired(wrapper: ReturnType<typeof mountForm>) {
  const vm = wrapper.vm as unknown as { formState: PromotionFormState }
  vm.formState.title = '$100 de descuento en compras mayores a $1,000'
  if (vm.formState.type === 'PRODUCT_DISCOUNT') {
    vm.formState.appliesTo = 'CATEGORIES'
    vm.formState.targetItems = [{ targetId: 'cat-A', name: 'Alimento' }]
  }
  await flushPromises()
}

async function submittedState(wrapper: ReturnType<typeof mountForm>): Promise<PromotionFormState> {
  await wrapper.get('form').trigger('submit')
  await new Promise((resolve) => setTimeout(resolve, 20))
  await flushPromises()
  const state = wrapper.emitted<[PromotionFormState]>('submit')?.[0]?.[0]
  if (!state) throw new Error('submit not emitted')
  return state
}

const asRecord = (p: unknown) => p as Record<string, unknown>

describe('PromotionForm — money units (S6/L16)', () => {
  describe('create', () => {
    it('ORDER_DISCOUNT FIXED $100 with minimum $1,000 sends discountValue 10000 and minPurchaseAmountCents 100000', async () => {
      const wrapper = mountForm('ORDER_DISCOUNT')
      await fillRequired(wrapper)
      await wrapper.get('select').setValue('FIXED')
      await wrapper.get(VALUE).setValue('100')
      await wrapper.get(MIN_SWITCH).trigger('click')
      await wrapper.get(MIN).setValue('1,000')
      const payload = asRecord(toCreatePayload(await submittedState(wrapper)))
      expect(payload.discountType).toBe('FIXED')
      expect(payload.discountValue).toBe(10000)
      expect(payload.minPurchaseAmountCents).toBe(100000)
    })

    it('PRODUCT_DISCOUNT FIXED $100 sends discountValue 10000', async () => {
      const wrapper = mountForm('PRODUCT_DISCOUNT')
      await fillRequired(wrapper)
      await wrapper.get('select').setValue('FIXED')
      await wrapper.get(VALUE).setValue('100')
      const payload = asRecord(toCreatePayload(await submittedState(wrapper)))
      expect(payload.discountValue).toBe(10000)
    })

    it.each(['ORDER_DISCOUNT', 'PRODUCT_DISCOUNT'] as const)('%s PERCENTAGE 15 sends 15 unchanged', async (type) => {
      const wrapper = mountForm(type)
      await fillRequired(wrapper)
      await wrapper.get('select').setValue('PERCENTAGE')
      await wrapper.get(VALUE).setValue('15')
      const payload = asRecord(toCreatePayload(await submittedState(wrapper)))
      expect(payload.discountType).toBe('PERCENTAGE')
      expect(payload.discountValue).toBe(15)
    })

    it('ORDER_DISCOUNT PERCENTAGE keeps the minimum in cents', async () => {
      const wrapper = mountForm('ORDER_DISCOUNT')
      await fillRequired(wrapper)
      await wrapper.get('select').setValue('PERCENTAGE')
      await wrapper.get(VALUE).setValue('15')
      await wrapper.get(MIN_SWITCH).trigger('click')
      await wrapper.get(MIN).setValue('1000')
      const payload = asRecord(toCreatePayload(await submittedState(wrapper)))
      expect(payload.discountValue).toBe(15)
      expect(payload.minPurchaseAmountCents).toBe(100000)
    })

    // A value typed while «Porcentaje» was chosen reads as pesos once the type becomes «Monto fijo».
    it('a 100 typed as percent and switched to FIXED shows $100.00 and sends 10000', async () => {
      const wrapper = mountForm('ORDER_DISCOUNT')
      await fillRequired(wrapper)
      await wrapper.get('select').setValue('PERCENTAGE')
      await wrapper.get(VALUE).setValue('100')
      await wrapper.get('select').setValue('FIXED')
      await flushPromises()
      expect((wrapper.get(VALUE).element as HTMLInputElement).value).toBe('100.00')
      expect(asRecord(toCreatePayload(await submittedState(wrapper))).discountValue).toBe(10000)
    })
  })

  describe('edit', () => {
    it('a stored ORDER_DISCOUNT FIXED 10000 / min 100000 shows $100.00 / $1000.00 and re-saves 10000 / 100000', async () => {
      const wrapper = mountForm('ORDER_DISCOUNT', {
        mode: 'edit' as const,
        initialData: stored('ORDER_DISCOUNT', { discountValue: 10000, minPurchaseAmountCents: 100000 }),
      })
      await flushPromises()
      expect((wrapper.get(VALUE).element as HTMLInputElement).value).toBe('100.00')
      expect((wrapper.get(MIN).element as HTMLInputElement).value).toBe('1000.00')
      const payload = asRecord(toUpdatePayload(await submittedState(wrapper)))
      expect(payload.discountValue).toBe(10000)
      expect(payload.minPurchaseAmountCents).toBe(100000)
      expect(payload).not.toHaveProperty('type')
    })

    it('saving the edit twice never double-converts (10000 stays 10000)', async () => {
      const first = mountForm('ORDER_DISCOUNT', {
        mode: 'edit' as const,
        initialData: stored('ORDER_DISCOUNT', { discountValue: 10000, minPurchaseAmountCents: 100000 }),
      })
      const saved = asRecord(toUpdatePayload(await submittedState(first)))
      const second = mountForm('ORDER_DISCOUNT', {
        mode: 'edit' as const,
        initialData: stored('ORDER_DISCOUNT', {
          discountValue: saved.discountValue as number,
          minPurchaseAmountCents: saved.minPurchaseAmountCents as number,
        }),
      })
      const again = asRecord(toUpdatePayload(await submittedState(second)))
      expect(again.discountValue).toBe(10000)
      expect(again.minPurchaseAmountCents).toBe(100000)
    })

    it('a stored PRODUCT_DISCOUNT FIXED 10000 shows $100.00 and re-saves 10000', async () => {
      const wrapper = mountForm('PRODUCT_DISCOUNT', {
        mode: 'edit' as const,
        initialData: stored('PRODUCT_DISCOUNT', { discountValue: 10000 }),
      })
      await flushPromises()
      expect((wrapper.get(VALUE).element as HTMLInputElement).value).toBe('100.00')
      expect(asRecord(toUpdatePayload(await submittedState(wrapper))).discountValue).toBe(10000)
    })

    it('a stored PERCENTAGE 15 shows 15 and re-saves 15 (no cents scaling)', async () => {
      const wrapper = mountForm('ORDER_DISCOUNT', {
        mode: 'edit' as const,
        initialData: stored('ORDER_DISCOUNT', { discountType: 'PERCENTAGE', discountValue: 15 }),
      })
      await flushPromises()
      expect((wrapper.get(VALUE).element as HTMLInputElement).value).toBe('15')
      expect(asRecord(toUpdatePayload(await submittedState(wrapper))).discountValue).toBe(15)
    })

    // The L16 row as stored today (100 cents) hydrates as $1.00 — the form shows the
    // stored data faithfully; it does not «fix» a wrong row by guessing.
    it('the L16 row (FIXED 100) shows $1.00 and re-saves 100 untouched', async () => {
      const wrapper = mountForm('ORDER_DISCOUNT', {
        mode: 'edit' as const,
        initialData: stored('ORDER_DISCOUNT', { discountValue: 100, minPurchaseAmountCents: 100000 }),
      })
      await flushPromises()
      expect((wrapper.get(VALUE).element as HTMLInputElement).value).toBe('1.00')
      expect(asRecord(toUpdatePayload(await submittedState(wrapper))).discountValue).toBe(100)
    })
  })
})
