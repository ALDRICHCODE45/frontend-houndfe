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
 */
defineProps<{
  axes: CatalogDetailAxisChoice[]
  /** The selected value key per axis, in axis order. */
  selection: string[]
}>()
const emit = defineEmits<{ select: [axisIndex: number, key: string] }>()

const groupName = `catalog-axis-${useId()}`
const hintId = `${groupName}-hint`
</script>

<template>
  <div data-testid="catalog-detail-axes" class="catalog-pdp-axes">
    <p :id="hintId" class="catalog-pdp-presentations-hint">
      El precio, la disponibilidad y las características son los de la combinación que elijas.
    </p>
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
          />{{ value.label }}
        </label>
      </div>
    </fieldset>
  </div>
</template>
