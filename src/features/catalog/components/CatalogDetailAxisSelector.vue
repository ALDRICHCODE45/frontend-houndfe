<script setup lang="ts">
import { useId } from 'vue'
import '../styles/catalog-extras.css'

export interface CatalogDetailAxisChoice {
  name: string
  values: Array<{ key: string; label: string; disabled: boolean }>
}

/**
 * Presentations by axis: one native radio group per axis («Tamaño», «Color»), so arrows, Tab and
 * Space work as in any form. A value with no existing combination is disabled, never hidden.
 * UX audit 6.1 (system «Selector de opciones de producto»): the chosen value wears the soft
 * active fill, the active border and a check mark, so it never reads like the focus ring.
 */
const props = defineProps<{
  axes: CatalogDetailAxisChoice[]
  /** The selected value key per axis, in axis order. */
  selection: string[]
}>()
const emit = defineEmits<{ select: [axisIndex: number, key: string] }>()

function isChosen(axisIndex: number, option: { key: string }): boolean {
  return props.selection[axisIndex] === option.key
}

const groupName = `catalog-axis-${useId()}`
const hintId = `${groupName}-hint`
</script>

<template>
  <div data-testid="catalog-detail-axes" class="catalog-pdp-axes">
    <fieldset
      v-for="(axis, axisIndex) in axes"
      :key="axis.name"
      data-testid="catalog-detail-axis"
      class="catalog-pdp-presentations catalog-pdp-axis"
      :aria-describedby="hintId"
    >
      <legend>{{ axis.name }}</legend>
      <div class="catalog-pdp-axis-values">
        <label
          v-for="value in axis.values"
          :key="value.key"
          data-testid="catalog-detail-axis-value"
          class="catalog-pdp-axis-value"
          :class="{ 'is-disabled': value.disabled }"
        >
          <input
            class="sr-only"
            type="radio"
            :name="`${groupName}-${axisIndex}`"
            :value="value.key"
            :checked="selection[axisIndex] === value.key"
            :disabled="value.disabled"
            @change="emit('select', axisIndex, value.key)"
          /><UIcon
            v-if="isChosen(axisIndex, value)"
            name="i-lucide-check"
            class="catalog-pdp-axis-check"
            data-testid="catalog-axis-check"
            aria-hidden="true"
          />{{ value.label }}
        </label>
      </div>
    </fieldset>
    <p :id="hintId" class="catalog-pdp-presentations-hint">
      El precio, la disponibilidad y las características son los de la combinación que elijas.
    </p>
  </div>
</template>
