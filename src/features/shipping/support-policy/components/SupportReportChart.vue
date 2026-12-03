<script setup lang="ts">
/**
 * SupportReportChart — the simple bar chart of the support report by day
 * (design 05 frame 1): one bar per day of `[from, to)`, Saturday and Sunday in a
 * lighter tone with a legend. It is an image with a one-line summary; the exact
 * figures are in the table below it, which is the accessible version.
 */
import { computed } from 'vue'
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import type { SupportReportRow } from '../utils/supportReport'

const props = defineProps<{ rows: SupportReportRow[]; period: string }>()

const WIDTH = 10
const max = computed(() => Math.max(0, ...props.rows.map((row) => row.grantedCents)))
const bars = computed(() =>
  props.rows.map((row, index) => {
    const height = max.value > 0 ? (Math.max(0, row.grantedCents) / max.value) * 100 : 0
    return { key: row.key, x: index * WIDTH + WIDTH * 0.15, width: WIDTH * 0.7, y: 100 - height, height, weekend: row.weekend }
  }),
)
const peak = computed(() => props.rows.reduce<SupportReportRow | null>((best, row) => (!best || row.grantedCents > best.grantedCents ? row : best), null))
const summary = computed(() => {
  const base = `Barras del apoyo por día, ${props.period}`
  return peak.value && peak.value.grantedCents > 0
    ? `${base}; el día más alto fue el ${peak.value.label} con ${formatCentsMXN(peak.value.grantedCents)}. Las cifras están en la tabla de abajo.`
    : `${base}; sin apoyo en esos días. Las cifras están en la tabla de abajo.`
})
const first = computed(() => props.rows[0]?.label ?? '')
const last = computed(() => props.rows[props.rows.length - 1]?.label ?? '')
</script>

<template>
  <div class="report-chart">
    <div class="report-chart__head">
      <h3 class="report-chart__title">Apoyo por día</h3>
      <div class="report-chart__legend" aria-hidden="true">
        <span><i class="report-chart__swatch" />Entre semana</span>
        <span><i class="report-chart__swatch" data-weekend />Sábado y domingo</span>
      </div>
    </div>
    <div class="report-chart__plot" role="img" :aria-label="summary" data-testid="support-report-chart">
      <span class="report-chart__max hf-figure" aria-hidden="true">{{ formatCentsMXN(max) }}</span>
      <svg :viewBox="`0 0 ${Math.max(1, rows.length) * WIDTH} 100`" preserveAspectRatio="none" aria-hidden="true" focusable="false">
        <line class="report-chart__grid" x1="0" :x2="rows.length * WIDTH" y1="0.5" y2="0.5" vector-effect="non-scaling-stroke" />
        <line class="report-chart__grid" x1="0" :x2="rows.length * WIDTH" y1="50" y2="50" vector-effect="non-scaling-stroke" />
        <line class="report-chart__grid" x1="0" :x2="rows.length * WIDTH" y1="99.5" y2="99.5" vector-effect="non-scaling-stroke" />
        <rect
          v-for="bar in bars"
          :key="bar.key"
          data-bar
          class="report-chart__bar"
          :data-weekend="bar.weekend || undefined"
          :x="bar.x"
          :y="bar.y"
          :width="bar.width"
          :height="bar.height"
        />
      </svg>
      <div class="report-chart__axis" aria-hidden="true">
        <span>{{ first }}</span>
        <span>{{ last }}</span>
      </div>
    </div>
  </div>
</template>

<style scoped>
.report-chart { display: grid; gap: 10px; border: 1px solid var(--hf-border); border-radius: var(--hf-radius-card); background: var(--hf-surface); padding: 16px 20px; min-width: 0; }
.report-chart__head { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; }
.report-chart__title { flex: 1 1 auto; color: var(--hf-heading); font-size: 16px; font-weight: 600; }
.report-chart__legend { display: flex; flex-wrap: wrap; gap: 16px; color: var(--hf-muted); font-size: 12px; }
.report-chart__swatch { display: inline-block; width: 10px; height: 10px; margin-right: 6px; border-radius: 2px; background: var(--hf-action); vertical-align: -1px; }
.report-chart__swatch[data-weekend] { background: color-mix(in srgb, var(--hf-action) 55%, var(--hf-surface)); }
.report-chart__plot { display: grid; gap: 4px; min-width: 0; }
.report-chart__plot svg { display: block; width: 100%; height: 180px; }
.report-chart__max { color: var(--hf-muted); font-size: 11px; }
.report-chart__grid { stroke: var(--hf-border); stroke-width: 1; }
.report-chart__bar { fill: var(--hf-action); }
.report-chart__bar[data-weekend] { fill: color-mix(in srgb, var(--hf-action) 55%, var(--hf-surface)); }
.report-chart__axis { display: flex; justify-content: space-between; color: var(--hf-muted); font-size: 11px; }
</style>
