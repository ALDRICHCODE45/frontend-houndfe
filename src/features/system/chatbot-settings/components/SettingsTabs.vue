<script setup lang="ts">
/**
 * SettingsTabs — the section tabs (design 02, direction B): a WAI-ARIA tablist with automatic activation.
 * Only the selected tab is in the tab order; arrow keys, Home and End move focus and select. Each tab shows a
 * dot when its section has changes and a danger count when it has fields to fix (the count wins). It never
 * owns the selection: the view keeps it (and the URL).
 */
import { plural } from '../utils/settingsLabels'

export interface SettingsTabEntry {
  id: string
  label: string
  dirty: boolean
  errors: number
}

const props = defineProps<{
  tabs: readonly SettingsTabEntry[]
  active: string
  /** Id of the one tabpanel every tab controls. */
  panelId: string
}>()
const emit = defineEmits<{ select: [id: string] }>()

function move(event: KeyboardEvent, from: number) {
  const key = event.key
  const last = props.tabs.length - 1
  const to =
    key === 'ArrowRight' ? (from === last ? 0 : from + 1)
    : key === 'ArrowLeft' ? (from === 0 ? last : from - 1)
    : key === 'Home' ? 0
    : key === 'End' ? last
    : null
  if (to === null) return false
  const list = (event.currentTarget as HTMLElement | null)?.parentElement
  list?.querySelectorAll<HTMLElement>('[role="tab"]')[to]?.focus()
  emit('select', props.tabs[to]!.id)
  return true
}

function onKeydown(event: KeyboardEvent, index: number) {
  if (move(event, index)) event.preventDefault()
}
</script>

<template>
  <div class="cbs-tabs" role="tablist" aria-label="Secciones" data-testid="settings-tabs">
    <button
      v-for="(tab, index) in tabs"
      :id="`tab-${tab.id}`"
      :key="tab.id"
      type="button"
      role="tab"
      class="cbs-tabs__tab"
      :aria-selected="tab.id === active"
      :aria-controls="panelId"
      :tabindex="tab.id === active ? 0 : -1"
      :data-testid="`tab-${tab.id}`"
      @click="emit('select', tab.id)"
      @keydown="onKeydown($event, index)"
    >
      {{ tab.label }}
      <span
        v-if="tab.errors"
        class="cbs-tabs__count"
        :aria-label="plural(tab.errors, 'campo por corregir', 'campos por corregir')"
      >
        {{ tab.errors }}
      </span>
      <span v-else-if="tab.dirty" class="cbs-tabs__dot" aria-label="Modificado" />
    </button>
  </div>
</template>
