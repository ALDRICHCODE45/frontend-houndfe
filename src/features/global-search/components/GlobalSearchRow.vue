<script setup lang="ts">
/**
 * One palette row (direction A anatomy): module icon tile · title with the
 * match marked · context line · right meta · visible shortcut. The row is an
 * `option` of the palette listbox; keyboard selection is the field's
 * aria-activedescendant, so the row itself is never focusable.
 */
import type { SearchOption } from '../composables/useGlobalSearch'

defineProps<{
  option: SearchOption
  active: boolean
}>()

const emit = defineEmits<{ select: []; hover: [] }>()
</script>

<template>
  <div
    :id="option.domId"
    role="option"
    :aria-selected="active ? 'true' : 'false'"
    :aria-keyshortcuts="option.entry.shortcut?.length === 1 ? option.entry.shortcut[0] : undefined"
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
      <span v-if="option.entry.meta.status" class="gs-st">{{ option.entry.meta.status }}</span>
    </span>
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
