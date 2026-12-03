<script setup lang="ts">
/**
 * SupportReportPanel — «Reporte» of the «Apoyo de envío» tab (ODD
 * shipping-support-policy T4, S9; handoff 40 §8; design 05, states from 05/06):
 * how much shipping support the sucursal granted in a period, grouped by day,
 * channel (Punto de venta, Chatbot) or rule.
 *
 * - Period: presets or custom days (CDMX dates, `[from, to)`, ≤ 366 days); an
 *   invalid period never reaches the server.
 * - Totals: «Apoyo otorgado» = policy support + manager adjustments, pedidos,
 *   promedio por pedido, straight from `totals`.
 * - By rule the six rule groups split the orders; «Ajustes de gerente»
 *   (MANUAL_ADJUSTMENT) repeats adjusted orders, so it is shown apart and never
 *   added to the total.
 * - By day a simple bar chart; by channel / rule a share bar in each row. The
 *   table carries every figure (the accessible version of the chart).
 * - Loading / empty / error / forbidden (403, read:ShippingSupport) states.
 */
import { computed, shallowRef, useId } from 'vue'
import type { CalendarDate } from '@internationalized/date'
import EmptyState from '@/core/shared/components/EmptyState.vue'
import HfSegmented from '@/core/shared/components/form/HfSegmented.vue'
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import { useSupportReport } from '../composables/useSupportReport'
import type { SupportReportGroupBy, SupportReportQuery } from '../interfaces/support-policy.types'
import {
  buildSupportReportView,
  formatSupportReportPeriod,
  mapSupportReportError,
  SUPPORT_REPORT_DEFAULT_PRESET,
  SUPPORT_REPORT_GROUP_BY,
  supportReportPresetRange,
  supportReportRangeFromDays,
  validateSupportReportRange,
  type SupportReportPresetId,
  type SupportReportRange,
} from '../utils/supportReport'
import SupportReportChart from './SupportReportChart.vue'
import SupportReportPeriod from './SupportReportPeriod.vue'

const props = defineProps<{ tenantId: string }>()

const uid = useId()
const groupLabelId = `${uid}-group`
const tableTitleId = `${uid}-table`

const preset = shallowRef<SupportReportPresetId | null>(SUPPORT_REPORT_DEFAULT_PRESET)
const range = shallowRef<SupportReportRange>(supportReportPresetRange(SUPPORT_REPORT_DEFAULT_PRESET))
const groupBy = shallowRef<SupportReportGroupBy>('day')

const validationMessage = computed(() => validateSupportReportRange(range.value))
const query = computed<SupportReportQuery | null>(() =>
  validationMessage.value ? null : { from: range.value.from, to: range.value.to, groupBy: groupBy.value },
)
const report = useSupportReport(() => props.tenantId, query)

const period = computed(() => formatSupportReportPeriod(range.value.from, range.value.to) ?? '')
const view = computed(() => (report.data.value ? buildSupportReportView(report.data.value) : null))
const failure = computed(() => (report.isError.value ? mapSupportReportError(report.error.value) : null))
const isEmpty = computed(() => view.value !== null && view.value.totals.orders === 0)
const tableRows = computed(() => {
  const rows = view.value?.rows ?? []
  return groupBy.value === 'day' ? [...rows].reverse() : rows
})

const firstColumn = computed(() => SUPPORT_REPORT_GROUP_BY.find((item) => item.value === groupBy.value)?.label ?? '')
const tableTitle = computed(() => (groupBy.value === 'day' ? 'Detalle por día' : groupBy.value === 'channel' ? 'Por canal' : 'Por regla que dio el apoyo'))

const count = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 0 })
const pedidos = (orders: number) => `${count.format(orders)} ${orders === 1 ? 'pedido' : 'pedidos'}`

const grantedNote = computed(() => {
  const totals = view.value?.totals
  if (!totals) return ''
  if (totals.manualCents === 0) return `en ${period.value}`
  return `${formatCentsMXN(totals.policyCents)} de la política · ${formatCentsMXN(totals.manualCents)} de ajustes de gerente`
})
const manualNote = computed(() => {
  const manual = view.value?.manual
  if (!manual || manual.orders === 0) return null
  return `De esos, ${pedidos(manual.orders)} con ajuste de gerente: ${formatCentsMXN(manual.manualAdjustmentCents)} de apoyo fuera de la política (ya está en cada regla y en el total).`
})

function choosePreset(id: SupportReportPresetId) {
  preset.value = id
  range.value = supportReportPresetRange(id)
}

function pickDays(start: CalendarDate | undefined, end: CalendarDate | undefined) {
  preset.value = null
  range.value = supportReportRangeFromDays(start, end)
}

function chooseGroup(value: string) {
  groupBy.value = value as SupportReportGroupBy
}
</script>

<template>
  <section class="support-report" aria-labelledby="support-report-title">
    <header class="support-report__head">
      <h2 id="support-report-title" class="support-report__title">Apoyo de envío otorgado</h2>
      <p class="support-report__sub">Lo que la tienda pagó del envío en pedidos cobrados del punto de venta y del chatbot.</p>
    </header>

    <div class="support-report__toolbar">
      <SupportReportPeriod
        :preset="preset"
        :range="range"
        :validation-message="validationMessage"
        @preset="choosePreset"
        @days="pickDays"
      />
      <div class="support-report__group">
        <span :id="groupLabelId" class="support-report__group-label">Agrupar por</span>
        <HfSegmented
          class="support-report__group-switch"
          :items="SUPPORT_REPORT_GROUP_BY"
          :model-value="groupBy"
          :labelledby="groupLabelId"
          @update:model-value="chooseGroup"
        />
      </div>
    </div>

    <template v-if="query">
      <div
        v-if="report.isLoading.value"
        class="support-report__loading"
        aria-busy="true"
        data-testid="support-report-loading"
      >
        <div class="support-report__kpis">
          <USkeleton v-for="index in 3" :key="index" class="h-24 w-full" />
        </div>
        <USkeleton class="h-48 w-full" />
        <p class="support-report__muted" role="status">Cargando el apoyo del {{ period }}…</p>
      </div>

      <EmptyState
        v-else-if="failure?.kind === 'forbidden'"
        kind="forbidden"
        title="No tienes acceso a este reporte"
        description="Necesitas el permiso «Ver apoyo de envío». Pídeselo a quien administra los permisos de tu tienda."
        data-testid="support-report-forbidden"
      />

      <EmptyState
        v-else-if="failure"
        kind="error"
        title="No pudimos cargar el reporte"
        :description="failure.kind === 'invalid' ? failure.message : 'El servidor no respondió. No se cambió nada; puedes reintentar sin riesgo.'"
        action-label="Reintentar"
        :action-loading="report.isFetching.value"
        data-testid="support-report-error"
        @action="report.refetch()"
      />

      <EmptyState
        v-else-if="isEmpty"
        title="Sin apoyo de envío en este periodo"
        :description="`Del ${period} no hay pedidos cobrados con envío. Los totales en $0.00 son reales, no un error.`"
        icon="i-lucide-chart-column"
        :action-label="preset === 'last30Days' ? undefined : 'Ver últimos 30 días'"
        data-testid="support-report-empty"
        @action="choosePreset('last30Days')"
      />

      <template v-else-if="view">
        <div class="support-report__kpis" data-testid="support-report-kpis">
          <div class="support-report__kpi">
            <span class="support-report__kpi-label">Apoyo otorgado</span>
            <span class="support-report__kpi-value hf-figure">{{ formatCentsMXN(view.totals.grantedCents) }}</span>
            <span class="support-report__kpi-note">{{ grantedNote }}</span>
          </div>
          <div class="support-report__kpi">
            <span class="support-report__kpi-label">Pedidos</span>
            <span class="support-report__kpi-value hf-figure">{{ count.format(view.totals.orders) }}</span>
            <span class="support-report__kpi-note">con envío cobrado</span>
          </div>
          <div class="support-report__kpi">
            <span class="support-report__kpi-label">Promedio por pedido</span>
            <span class="support-report__kpi-value hf-figure">{{ formatCentsMXN(view.totals.averageCents) }}</span>
            <span class="support-report__kpi-note">apoyo otorgado entre pedidos</span>
          </div>
        </div>

        <SupportReportChart v-if="groupBy === 'day'" :rows="view.rows" :period="period" />

        <div class="support-report__table-card">
          <div class="support-report__table-head">
            <h3 :id="tableTitleId" class="support-report__table-title">{{ tableTitle }}</h3>
            <span class="support-report__muted">{{ period }}</span>
          </div>
          <div class="support-report__scroll" :data-scroll="groupBy === 'day' || undefined">
            <table class="hf-plain-table support-report__table" :aria-labelledby="tableTitleId" data-testid="support-report-table">
              <thead>
                <tr>
                  <th scope="col">{{ firstColumn }}</th>
                  <th scope="col" class="support-report__num">Pedidos</th>
                  <th scope="col" class="support-report__num">Costo del envío</th>
                  <th scope="col" class="support-report__num">Apoyo otorgado</th>
                  <th scope="col" class="support-report__num">Cobrado al cliente</th>
                  <th v-if="groupBy !== 'day'" scope="col" class="support-report__share-col"><span class="sr-only">Parte del total</span></th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in tableRows" :key="row.key">
                  <th scope="row" class="support-report__row-label">{{ row.label }}</th>
                  <td class="support-report__num"><span class="hf-figure">{{ count.format(row.orders) }}</span></td>
                  <td class="support-report__num"><span class="hf-figure">{{ formatCentsMXN(row.costCents) }}</span></td>
                  <td class="support-report__num"><span class="hf-figure">{{ formatCentsMXN(row.grantedCents) }}</span></td>
                  <td class="support-report__num"><span class="hf-figure">{{ formatCentsMXN(row.chargedCents) }}</span></td>
                  <td v-if="groupBy !== 'day'">
                    <div class="support-report__share" data-testid="support-report-share">
                      <span class="support-report__bar" aria-hidden="true"><span :style="{ width: `${row.sharePercent}%` }" /></span>
                      <span class="support-report__muted hf-figure">{{ Math.round(row.sharePercent) }} %</span>
                    </div>
                  </td>
                </tr>
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row">Total del periodo</th>
                  <td class="support-report__num"><span class="hf-figure">{{ count.format(view.totals.orders) }}</span></td>
                  <td class="support-report__num"><span class="hf-figure">{{ formatCentsMXN(view.totals.costCents) }}</span></td>
                  <td class="support-report__num"><span class="hf-figure">{{ formatCentsMXN(view.totals.grantedCents) }}</span></td>
                  <td class="support-report__num"><span class="hf-figure">{{ formatCentsMXN(view.totals.chargedCents) }}</span></td>
                  <td v-if="groupBy !== 'day'" />
                </tr>
              </tfoot>
            </table>
          </div>
          <p v-if="manualNote" class="support-report__manual" data-testid="support-report-manual">
            <UIcon name="i-lucide-user-cog" class="support-report__manual-icon" aria-hidden="true" />
            <span><b>{{ view.manual!.label }}</b> · {{ manualNote }}</span>
          </p>
        </div>
      </template>
    </template>
  </section>
</template>

<style scoped>
.support-report { display: grid; gap: 16px; min-width: 0; }
.support-report__head { display: grid; gap: 2px; }
.support-report__title { color: var(--hf-heading); font-size: 18px; font-weight: 600; }
.support-report__sub, .support-report__muted { color: var(--hf-muted); font-size: 13px; }
.support-report__toolbar { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 12px 24px; }
.support-report__group { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.support-report__group-label { color: var(--hf-muted); font-size: 13px; }
.support-report__group-switch { width: 16rem; max-width: 100%; }
.support-report__loading { display: grid; gap: 16px; }
.support-report__kpis { display: grid; gap: 16px; }
.support-report__kpi { display: grid; gap: 2px; border: 1px solid var(--hf-border); border-radius: var(--hf-radius-card); background: var(--hf-surface); padding: 16px 20px; min-width: 0; }
.support-report__kpi-label { color: var(--hf-muted); font-size: 13px; }
.support-report__kpi-value { color: var(--hf-heading); font-size: 28px; font-weight: 600; letter-spacing: -0.02em; }
.support-report__kpi-note { color: var(--hf-muted); font-size: 12px; }
.support-report__table-card { border: 1px solid var(--hf-border); border-radius: var(--hf-radius-card); background: var(--hf-surface); overflow: hidden; min-width: 0; }
.support-report__table-head { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; padding: 12px 16px; }
.support-report__table-title { flex: 1 1 auto; color: var(--hf-heading); font-size: 15px; font-weight: 600; }
.support-report__scroll { overflow-x: auto; }
.support-report__scroll[data-scroll] { max-height: 330px; overflow-y: auto; }
.support-report__table { width: 100%; min-width: 40rem; font-size: 14px; }
.support-report__table :is(th, td) { padding: 0 12px; height: 40px; text-align: left; white-space: nowrap; }
.support-report__row-label { color: var(--hf-heading); font-weight: 500; }
.support-report__table .support-report__num { text-align: right; }
.support-report__share-col { width: 10rem; }
.support-report__share { display: flex; align-items: center; gap: 8px; }
.support-report__bar { flex: 1 1 auto; min-width: 5rem; height: 8px; border-radius: 999px; background: var(--hf-surface-muted); overflow: hidden; }
.support-report__bar > span { display: block; height: 100%; border-radius: 999px; background: var(--hf-action); }
.support-report__table tfoot :is(th, td) { border-top: 1px solid var(--hf-border); background: var(--hf-surface-muted); font-weight: 600; }
.support-report__manual { display: flex; align-items: flex-start; gap: 8px; border-top: 1px solid var(--hf-border); padding: 12px 16px; color: var(--hf-ink); font-size: 13px; }
.support-report__manual-icon { flex: none; width: 16px; height: 16px; margin-top: 1px; color: var(--hf-muted); }
@media (min-width: 768px) {
  .support-report__kpis { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
</style>
