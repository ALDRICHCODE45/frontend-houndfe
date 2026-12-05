<script setup lang="ts">
/**
 * One palette row (direction A anatomy): module icon tile · title with the
 * match marked · context line · right meta · visible shortcut. The row is an
 * `option` of the palette listbox; keyboard selection is the field's
 * aria-activedescendant, so the row itself is never focusable.
 *
 * T3b: a row with a primary action in context («Agregar a la venta», «Asignar a
 * esta venta», «Vender ahora») shows it as a button (tabindex -1, named with the
 * record): the label and «Ctrl ↵» on the active row, an icon elsewhere, so
 * nothing depends on hover. Keyboard users get it through Ctrl ↵.
 */
import { computed } from 'vue'
import type { SearchOption } from '../composables/useGlobalSearch'

const props = defineProps<{
  option: SearchOption
  active: boolean
  /** Phones have no Ctrl ↵: the button is the way (44 px target). */
  phone?: boolean
}>()

const emit = defineEmits<{ select: []; hover: []; primary: [] }>()

const keyshortcuts = computed(() => {
  const entry = props.option.entry
  if (entry.primary) return 'Control+Enter'
  return entry.shortcut?.length === 1 ? entry.shortcut[0] : undefined
})
</script>

<template>
  <div
    :id="option.domId"
    role="option"
    :aria-selected="active ? 'true' : 'false'"
    :aria-keyshortcuts="keyshortcuts"
    class="gs-r"
    :class="{ 'gs-r--on': active }"
    :data-group="option.entry.group"
    @click="emit('select')"
    @pointermove="emit('hover')"
  >
    <span data-slot="gs-icon" class="gs-ic" :class="{ 'gs-ic--av': option.entry.initials }" aria-hidden="true">
      <template v-if="option.entry.initials">{{ option.entry.initials }}</template>
      <UIcon v-else :name="option.entry.icon" class="size-4" />
    </span>
    <span class="gs-t">
      <span class="gs-ti">
        <template v-for="(seg, i) in option.title" :key="i">
          <mark v-if="seg.match">{{ seg.text }}</mark>
          <template v-else>{{ seg.text }}</template>
        </template>
      </span>
      <span v-if="option.context.length" data-slot="gs-context" class="gs-cx">
        <template v-for="(seg, i) in option.context" :key="i">
          <mark v-if="seg.match">{{ seg.text }}</mark>
          <template v-else>{{ seg.text }}</template>
        </template>
      </span>
    </span>
    <span v-if="option.entry.meta" class="gs-meta">
      <b v-if="option.entry.meta.value" class="hf-figure">{{ option.entry.meta.value }}</b>
      <span
        v-if="option.entry.meta.status"
        class="gs-st"
        :class="{ 'gs-st--danger': option.entry.meta.tone === 'danger' }"
      >{{ option.entry.meta.status }}</span>
    </span>
    <button
      v-if="option.entry.primary"
      type="button"
      data-slot="gs-primary"
      class="gs-primary"
      :class="{ 'gs-primary--on': active && !phone }"
      tabindex="-1"
      :aria-label="option.entry.primary.ariaLabel"
      @click.stop="emit('primary')"
    >
      <UIcon :name="option.entry.primary.icon" class="size-4 shrink-0" aria-hidden="true" />
      <span v-if="active && !phone" class="gs-primary-label">{{ option.entry.primary.label }}</span>
      <span v-if="active && !phone" class="gs-sc" aria-hidden="true">
        <kbd class="gs-kbd">Ctrl</kbd><kbd class="gs-kbd">↵</kbd>
      </span>
    </button>
    <span v-if="option.entry.shortcut?.length" class="gs-sc">
      <kbd v-for="k in option.entry.shortcut" :key="k" class="gs-kbd">
        <template v-if="k === '⌫'">
          <UIcon name="i-lucide-delete" class="size-3.5" aria-hidden="true" /><span class="sr-only">Retroceso</span>
        </template>
        <template v-else>{{ k }}</template>
      </kbd>
    </span>
  </div>
</template>
