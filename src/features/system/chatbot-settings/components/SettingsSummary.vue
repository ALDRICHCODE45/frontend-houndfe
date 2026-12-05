<script setup lang="ts">
/**
 * SettingsSummary — the «Resumen» beside the hours (design 02, direction B): open or closed now in the
 * configured zone (closed dates included), the next closed date and the weekly attention hours. A local
 * calculation over the draft (utils/settingsSummary), so it follows unsaved edits.
 */
import { computed } from 'vue'
import type { ChatbotSettings } from '../interfaces/chatbot-settings.types'
import { scheduleSummary } from '../utils/settingsSummary'
import { formatDuration } from '../utils/settingsUnits'

const props = defineProps<{ draft: ChatbotSettings; now: Date }>()

const summary = computed(() => scheduleSummary(props.draft, props.now))
</script>

<template>
  <aside class="cbs-summary" aria-labelledby="cbs-summary-title" data-testid="settings-summary">
    <h2 id="cbs-summary-title">Resumen</h2>

    <div class="cbs-fact" :data-tone="summary.open ? 'success' : undefined" data-testid="summary-now">
      <UIcon name="i-lucide-clock" class="cbs-fact__icon" aria-hidden="true" />
      <div>
        <b>{{ summary.open ? 'Abierto ahora' : 'Cerrado ahora' }}</b>
        <small>
          {{ summary.open ? `Hoy cierra a las ${summary.closesAt}` : summary.closedToday ? 'Hoy es fecha cerrada' : 'Los plazos están en pausa' }}
          · {{ summary.nowLabel }}
        </small>
      </div>
    </div>

    <div class="cbs-fact" data-testid="summary-next-closed">
      <UIcon name="i-lucide-calendar-x" class="cbs-fact__icon" aria-hidden="true" />
      <div>
        <b>{{ summary.nextClosed ? summary.nextClosed.label : 'Sin fechas próximas' }}</b>
        <small>
          {{ summary.nextClosed ? `Próxima fecha cerrada, ${summary.nextClosed.relative}` : 'No hay fechas cerradas por venir' }}
        </small>
      </div>
    </div>

    <div class="cbs-fact" data-testid="summary-week">
      <UIcon name="i-lucide-timer" class="cbs-fact__icon" aria-hidden="true" />
      <div>
        <b>{{ summary.weekMinutes ? formatDuration(summary.weekMinutes) : '0 h' }} por semana</b>
        <small>De atención en el horario actual</small>
      </div>
    </div>
  </aside>
</template>
