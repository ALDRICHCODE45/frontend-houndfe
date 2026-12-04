<script setup lang="ts">
/**
 * OrderDeliveryMethods — «Entrega» as three choice cards in one row (board 07
 * frame 1; stacked only on a phone-wide column, board 08 frame 3). Each card:
 * round mark, icon + title, and operational data instead of policy text
 * («Skydropx y Envíos Perros · 1–5 días», «Zona Axotla · $30.00»,
 * «Sucursal Centro · sin costo»). A disabled card shows why instead.
 *
 * Same contract as HfRadioCards (design/system.md «Selección sin checkboxes»):
 * a radiogroup of native buttons with `role="radio"`; the checked card (or the
 * first enabled one) is the only tab stop; arrows move and choose, wrapping and
 * skipping disabled cards; Home / End jump to the ends.
 */
import { computed, ref } from 'vue'
import HfSelectionMark from '@/core/shared/components/selection/HfSelectionMark.vue'
import type { DeliveryMethod } from '@/features/shipping/pos-order/interfaces/pos-order.types'

export interface OrderDeliveryMethodItem {
  value: DeliveryMethod
  label: string
  icon: string
  description: string
  /** Shorter line for a phone-wide column (board 08); falls back to `description`. */
  narrowDescription?: string
  disabled?: boolean
}

const props = defineProps<{
  items: readonly OrderDeliveryMethodItem[]
  modelValue: DeliveryMethod | null
  labelledby: string
}>()

const emit = defineEmits<{ 'update:modelValue': [value: DeliveryMethod] }>()

const buttons = ref<HTMLButtonElement[]>([])
const checkedIndex = computed(() => props.items.findIndex((item) => item.value === props.modelValue))
const tabStop = computed(() => (checkedIndex.value >= 0 ? checkedIndex.value : Math.max(0, props.items.findIndex((item) => !item.disabled))))

const KEY_STEP: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }

function choose(index: number, focus: boolean) {
  const item = props.items[index]
  if (!item || item.disabled) return
  if (item.value !== props.modelValue) emit('update:modelValue', item.value)
  if (focus) buttons.value[index]?.focus()
}

function enabledFrom(start: number, step: number) {
  const count = props.items.length
  for (let offset = 0; offset < count; offset++) {
    const index = (((start + step * offset) % count) + count) % count
    if (!props.items[index]?.disabled) return index
  }
  return -1
}

function onKeydown(event: KeyboardEvent, index: number) {
  let next = -1
  if (event.key === 'Home') next = enabledFrom(0, 1)
  else if (event.key === 'End') next = enabledFrom(props.items.length - 1, -1)
  else if (event.key in KEY_STEP) next = enabledFrom(index + KEY_STEP[event.key]!, KEY_STEP[event.key]!)
  else return
  event.preventDefault()
  if (next >= 0) choose(next, true)
}
</script>

<template>
  <div class="sales-pos-order-methods" role="radiogroup" :aria-labelledby="labelledby" data-testid="order-methods">
    <button
      v-for="(item, index) in items"
      :key="item.value"
      ref="buttons"
      type="button"
      role="radio"
      class="sales-pos-order-method"
      :aria-checked="index === checkedIndex ? 'true' : 'false'"
      :aria-disabled="item.disabled ? 'true' : undefined"
      :aria-labelledby="`order-method-${item.value}-title`"
      :aria-describedby="`order-method-${item.value}-desc`"
      :tabindex="index === tabStop ? 0 : -1"
      :data-value="item.value"
      @click="choose(index, false)"
      @keydown="onKeydown($event, index)"
    >
      <HfSelectionMark :state="index === checkedIndex ? 'checked' : 'unchecked'" />
      <span class="sales-pos-order-method__body">
        <span :id="`order-method-${item.value}-title`" class="sales-pos-order-method__title">
          <UIcon :name="item.icon" class="sales-pos-order-method__icon" aria-hidden="true" />
          {{ item.label }}
        </span>
        <span :id="`order-method-${item.value}-desc`" class="sales-pos-order-method__desc">
          <span class="sales-pos-order-method__desc-wide">{{ item.description }}</span>
          <span v-if="item.narrowDescription" class="sales-pos-order-method__desc-narrow">{{ item.narrowDescription }}</span>
        </span>
      </span>
    </button>
  </div>
</template>
