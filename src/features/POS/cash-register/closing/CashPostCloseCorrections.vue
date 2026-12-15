<script setup lang="ts">
/**
 * ODD move-sale T4 Part B item 2 (doc 79 §6, §7.1; board 06): «Correcciones después del corte».
 *
 * One entry per moved sale: «Venta movida a Sucursal Norte · A-…» (this branch's folio, linked with
 * `read:Sale`), the new folio there, who and when, the reason, and the amount by method (with «−»).
 * With the closing's `differenceWithCorrections` a small table says, per channel, the difference at
 * close (official), the corrections and the difference with them — marked INFORMATIVE: the official
 * difference of the cut never changes. Used by the closing detail and by the cash session detail.
 */
import { computed } from 'vue'
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import type { DifferenceWithCorrections, PostCloseCorrection } from '../utils/postCloseCorrections'
import { groupPostCloseCorrections } from '../utils/postCloseCorrections'

const props = defineProps<{
  corrections: readonly PostCloseCorrection[]
  difference?: DifferenceWithCorrections | null
  canOpenSales: boolean
}>()

const groups = computed(() => groupPostCloseCorrections(props.corrections))
const saleRoute = (saleId: string) => ({ name: 'pos-sale-detail', params: { id: saleId } })
/** Amounts taken off read with the typographic minus «−» (system.md «Money line with a discount»). */
const signed = (cents: number) => (cents < 0 ? `−${formatCentsMXN(-cents)}` : formatCentsMXN(cents))
</script>

<template>
  <section class="pcc" aria-labelledby="pcc-title" data-testid="cash-post-close-corrections">
    <div class="pcc-head">
      <h4 id="pcc-title" class="pcc-h">Correcciones después del corte</h4>
      <span class="pcc-count hf-figure" :aria-label="`${groups.length} ${groups.length === 1 ? 'venta movida' : 'ventas movidas'}`">{{ groups.length }}</span>
    </div>
    <p class="pcc-meta">El corte no se reabrió ni cambió: estas salidas se registraron después de cerrarlo.</p>
    <ul class="pcc-list">
      <li v-for="group in groups" :key="group.key" class="pcc-row" data-testid="cash-post-close-correction">
        <UIcon name="i-lucide-arrow-left-right" class="pcc-icon" aria-hidden="true" />
        <div class="pcc-text">
          <p class="pcc-title">
            <RouterLink
              v-if="canOpenSales && group.saleId"
              :to="saleRoute(group.saleId)"
              class="pcc-link"
              :aria-label="`Ver venta ${group.saleFolio ?? 'sin folio'}`"
            >{{ group.title }}</RouterLink>
            <template v-else>{{ group.title }}</template>
          </p>
          <p v-if="group.detail" class="pcc-meta">{{ group.detail }}</p>
          <p v-if="group.reason" class="pcc-reason">{{ group.reason }}</p>
        </div>
        <ul class="pcc-amounts" aria-label="Salió de la caja">
          <li v-for="amount in group.amounts" :key="amount.label + amount.text">
            <span class="hf-figure pcc-amount">{{ amount.text }}</span> <span class="pcc-meta">{{ amount.label }}</span>
          </li>
        </ul>
      </li>
    </ul>

    <div v-if="difference" class="pcc-diff" data-testid="cash-post-close-difference">
      <p class="pcc-diff-title">Diferencia con correcciones</p>
      <p class="pcc-meta">Informativa: la diferencia oficial del corte no cambia.</p>
      <div class="pcc-table-wrap" tabindex="0" role="region" aria-label="Diferencia con correcciones por canal">
        <table class="hf-plain-table pcc-table">
          <thead>
            <tr>
              <th scope="col">Canal</th>
              <th scope="col" class="pcc-num">Al cerrar (oficial)</th>
              <th scope="col" class="pcc-num">Correcciones</th>
              <th scope="col" class="pcc-num">Con correcciones</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="channel in difference.channels" :key="channel.channelKey">
              <td data-label="Canal">{{ channel.channelLabel }}</td>
              <td class="pcc-num" data-label="Al cerrar (oficial)">{{ signed(channel.differenceCents) }}</td>
              <td class="pcc-num" data-label="Correcciones">{{ signed(channel.correctionsCents) }}</td>
              <td class="pcc-num" data-label="Con correcciones">{{ signed(channel.differenceWithCorrectionsCents) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </section>
</template>

<style scoped>
.pcc {
  container-type: inline-size;
  display: grid;
  gap: 8px;
}
.pcc-head {
  display: flex;
  align-items: center;
  gap: 8px;
}
.pcc-h {
  color: var(--hf-heading);
  font-size: 15px;
  font-weight: 600;
}
.pcc-count {
  display: inline-flex;
  min-width: 24px;
  height: 24px;
  align-items: center;
  justify-content: center;
  padding: 0 8px;
  border-radius: 6px;
  background: var(--hf-surface-muted);
  color: var(--hf-muted);
  font-size: 12px;
  font-weight: 600;
}
.pcc-meta {
  color: var(--hf-muted);
  font-size: 13px;
  overflow-wrap: anywhere;
}
.pcc-list {
  display: grid;
  margin: 0;
  padding: 0;
  list-style: none;
  border: 1px solid var(--hf-border);
  border-radius: 12px;
  background: var(--hf-surface);
}
.pcc-row {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 8px 12px;
  padding: 12px 16px;
}
.pcc-row + .pcc-row {
  border-top: 1px solid var(--hf-border);
}
.pcc-icon {
  flex: none;
  width: 16px;
  height: 16px;
  margin-top: 3px;
  color: var(--hf-muted);
}
.pcc-text {
  /* Wide enough to read; below it the amounts wrap under the text (phones, the timeline panel). */
  flex: 1 1 16rem;
  min-width: 0;
}
.pcc-title {
  color: var(--hf-heading);
  font-size: 14px;
  font-weight: 600;
  overflow-wrap: anywhere;
}
.pcc-link {
  color: var(--hf-heading);
  text-decoration: underline;
  text-underline-offset: 2px;
}
.pcc-link:focus-visible {
  outline: 2px solid var(--hf-focus);
  outline-offset: 2px;
  border-radius: 4px;
}
.pcc-reason {
  margin-top: 2px;
  color: var(--hf-ink);
  font-size: 13px;
  overflow-wrap: anywhere;
}
.pcc-amounts {
  display: grid;
  gap: 2px;
  margin: 0 0 0 auto;
  padding: 0;
  list-style: none;
  text-align: right;
}
.pcc-amounts li {
  display: flex;
  justify-content: flex-end;
  align-items: baseline;
  gap: 6px;
}
.pcc-amount {
  color: var(--hf-heading);
  font-weight: 600;
}
.pcc-diff {
  display: grid;
  gap: 4px;
  padding: 12px 16px;
  border: 1px solid var(--hf-border);
  border-radius: 12px;
  background: var(--hf-surface-muted);
}
.pcc-diff-title {
  color: var(--hf-heading);
  font-size: 14px;
  font-weight: 600;
}
.pcc-table-wrap {
  margin-top: 4px;
  overflow-x: auto;
  border: 1px solid var(--hf-border);
  border-radius: 12px;
  background: var(--hf-surface);
}
.pcc-table-wrap:focus-visible {
  outline: 2px solid var(--hf-focus);
  outline-offset: 2px;
}
.pcc-table {
  width: 100%;
  border-collapse: separate;
  border-spacing: 0;
}
.pcc-table th,
.pcc-table td {
  padding: 10px 12px;
  white-space: nowrap;
}
.pcc-num {
  font-variant-numeric: tabular-nums;
  text-align: right;
}
/* A narrow column (timeline panel, phones): each row stacks as label | value. */
@container (max-width: 560px) {
  .pcc-table thead {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
  .pcc-table,
  .pcc-table tbody,
  .pcc-table tr,
  .pcc-table td {
    display: block;
    width: 100%;
  }
  .pcc-table tr + tr {
    border-top: 1px solid var(--hf-border);
  }
  .pcc-table td {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    padding: 6px 12px;
    white-space: normal;
    text-align: right;
  }
  .pcc-table td:first-child {
    color: var(--hf-heading);
    font-weight: 600;
  }
  .pcc-table td::before {
    content: attr(data-label);
    flex: 0 0 auto;
    color: var(--hf-muted);
    font-weight: 500;
    text-align: left;
  }
  .pcc-amounts {
    margin-left: 28px;
    text-align: left;
  }
  .pcc-amounts li {
    justify-content: flex-start;
  }
}
</style>
