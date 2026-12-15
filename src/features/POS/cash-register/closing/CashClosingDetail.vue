<script setup lang="ts">
/**
 * Corte de caja by folio (T4, S5) — design A `panelCorte` (01) and the 390 board
 * (04). Everything comes from the frozen snapshot (handoff 25 §6), never
 * recomputed: header, physical-cash totals with the two differences apart,
 * channels, handovers (sorted here, the snapshot is unordered) and notes.
 *
 * PDF: fetched with the authenticated client as a Blob; «Ver PDF» opens a tab on
 * the click and points it at an object URL, «Descargar PDF» saves
 * corte-caja-<folio>.pdf. Object URLs are always revoked.
 *
 * Handoff 53: the notes show every declaration revision (`declarationNoteHistory`,
 * CAJA-08) with author and time, falling back to `declarationNotes` on older
 * cortes; «Ventas de la sesión» and «Entradas y salidas de efectivo» (CAJA-11)
 * render only when the snapshot carries them (absent ≠ empty, so an older corte
 * hides them instead of claiming «sin ventas»). A sale links to
 * `/pos/ventas/:id` only with `read:Sale`. SMOKE-03 (§6): a line frozen as
 * `CANCELED` gets a «Cancelada» badge and `pendingRefundCents > 0` shows
 * «Reembolso pendiente $X» under «Reembolsos» (informative, not subtracted from
 * the cash); lines of older cortes lack both keys and render as before.
 *
 * «Abrió» comes from `snapshot.openedAt`. Cortes closed before it was frozen
 * have `null`: then the session's `openedAt` is read (`GET /cash-sessions/:id`)
 * only with `read:CashSession`; otherwise, or until it arrives, the line is
 * omitted (never a blank label).
 */
import { computed, onBeforeUnmount, ref } from 'vue'
import EmptyState from '@/core/shared/components/EmptyState.vue'
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import { formatShortDateTime } from '@/core/shared/utils/dateTime.utils'
import { cashApi } from '../api/cash.api'
import type { CashClosingSale } from '../interfaces/cash.types'
import { cashErrorInfo } from '../composables/cashErrorCopy'
import { useCashAccess } from '../composables/useCashAccess'
import { useCashSessionDetail } from '../composables/useCashSessions'
import { useCashClosingDetail } from './useCashClosing'
import CashPostCloseCorrections from './CashPostCloseCorrections.vue'
import { parseDifferenceWithCorrections, parsePostCloseCorrections } from '../utils/postCloseCorrections'
import { closingPdfFileName, downloadClosingPdf, normalizeBlobError, showClosingPdf } from './closingPdf'
import {
  CASH_HANDOVER_KIND_LABELS,
  closingDifferenceLabel as differenceLabel,
  closingHandoverReceiverName,
  declarationNoteRevisions,
  displayClosingFolio,
  frozenActorName,
  saleFolioLabel,
  sortedClosingHandovers,
} from './closingView'

const props = defineProps<{ closingId: string }>()
defineEmits<{ back: [] }>()

const { closing, isLoading, isError, error, refetch } = useCashClosingDetail(() => props.closingId)

const snapshot = computed(() => closing.value?.snapshot ?? null)
const loadError = computed(() =>
  isError.value ? cashErrorInfo(error.value, 'No pudimos cargar el corte.').message : '',
)

function money(cents: number | null | undefined): string {
  return typeof cents === 'number' ? formatCentsMXN(cents) : '—'
}

function signedTone(cents: number | null | undefined): string {
  if (typeof cents !== 'number' || cents === 0) return ''
  return 'cd-diff--off'
}

// «Abrió»: frozen in new cortes; old ones (null) fall back to the session, only if readable.
const access = useCashAccess()
const frozenOpenedAt = computed(() => snapshot.value?.openedAt?.trim() || null)
const fallbackSessionId = computed(() =>
  snapshot.value && !frozenOpenedAt.value && access.canReadSessions.value
    ? closing.value?.sessionId || null
    : null,
)
const { detail: fallbackSession } = useCashSessionDetail(fallbackSessionId)
const openedAt = computed(() => {
  if (frozenOpenedAt.value) return frozenOpenedAt.value
  if (!fallbackSessionId.value) return null
  const session = fallbackSession.value?.session
  if (session?.id !== fallbackSessionId.value) return null
  return session.openedAt?.trim() || null
})
const openedLabel = computed(() => (openedAt.value ? formatShortDateTime(openedAt.value) : ''))

const facts = computed(() => {
  const s = snapshot.value
  if (!s) return []
  return [
    ['Caja', s.registerName?.trim() || '—'],
    ['Cajero(a)', s.cashierName?.trim() || '—'],
    ['Declaró', formatShortDateTime(s.countedAt)],
    ['Verificó', `${s.verifierName?.trim() || '—'} · ${formatShortDateTime(s.verifiedAt)}`],
    ['Cerró', `${s.closedByName?.trim() || '—'} · ${formatShortDateTime(s.closedAt)}`],
    ['Fondo inicial', money(s.openingCents)],
  ] as Array<[string, string]>
})

const handovers = computed(() => (snapshot.value ? sortedClosingHandovers(snapshot.value.handovers) : []))

// ODD move-sale T4 (doc 79 §7.1): corrections after the cut, beside the snapshot (which never changes).
const corrections = computed(() => parsePostCloseCorrections(closing.value?.postCloseCorrections))
const differenceWithCorrections = computed(() =>
  corrections.value.length > 0 ? parseDifferenceWithCorrections(closing.value?.differenceWithCorrections) : null,
)

// CAJA-08: every noted revision when the corte has the history; else the latest note.
const noteRevisions = computed(() => declarationNoteRevisions(snapshot.value?.declarationNoteHistory))

const notes = computed(() => {
  const s = snapshot.value
  if (!s) return []
  return (
    [
      ['Nota de la declaración', noteRevisions.value.length ? null : s.declarationNotes],
      ['Nota de la verificación', s.verificationNotes],
      ['Nota de cierre', s.closingNotes],
    ] as Array<[string, string | null]>
  ).filter((entry): entry is [string, string] => Boolean(entry[1]?.trim()))
})

const hasNotes = computed(() => noteRevisions.value.length > 0 || notes.value.length > 0)

// CAJA-11: absent (older corte) hides the block; an empty list says so.
const sales = computed(() => (Array.isArray(snapshot.value?.sales) ? snapshot.value.sales : null))
const manualMovements = computed(() => {
  const list = snapshot.value?.manualMovements
  if (!Array.isArray(list)) return null
  return [...list].sort((a, b) => Date.parse(a.occurredAt) - Date.parse(b.occurredAt))
})
const saleRoute = (saleId: string) => ({ name: 'pos-sale-detail', params: { id: saleId } })
const isCanceledSale = (sale: CashClosingSale) => sale.saleStatus === 'CANCELED'
// ODD move-sale T3 (doc 79 §11): money moved out of this till (origin, MOVED) or into it (destination).
function movedNote(sale: CashClosingSale): string | null {
  if (typeof sale.movedOutCents === 'number' && sale.movedOutCents > 0) return `Movida a otra sucursal · salieron ${money(sale.movedOutCents)}`
  if (typeof sale.movedInCents === 'number' && sale.movedInCents > 0) return `Movida desde otra sucursal · entraron ${money(sale.movedInCents)}`
  return sale.saleStatus === 'MOVED' ? 'Movida a otra sucursal' : null
}
const pendingRefund = (sale: CashClosingSale) =>
  typeof sale.pendingRefundCents === 'number' && sale.pendingRefundCents > 0 ? sale.pendingRefundCents : 0
const hasPendingRefunds = computed(() => (sales.value ?? []).some((sale) => pendingRefund(sale) > 0))
const MANUAL_KIND_LABELS = { CASH_IN: 'Entrada', CASH_OUT: 'Salida' } as const

// ─── PDF ─────────────────────────────────────────────────────────────────────

const pdfBusy = ref<'view' | 'download' | null>(null)
const pdfError = ref<string | null>(null)
const pdfStatus = ref('')
let pdfController: AbortController | null = null

onBeforeUnmount(() => pdfController?.abort())

async function fetchPdf(): Promise<Blob> {
  pdfController?.abort()
  const controller = new AbortController()
  pdfController = controller
  try {
    return await cashApi.getClosingPdf(props.closingId, { signal: controller.signal })
  } catch (failure) {
    throw await normalizeBlobError(failure)
  } finally {
    if (pdfController === controller) pdfController = null
  }
}

async function runPdf(mode: 'view' | 'download') {
  if (pdfBusy.value || !closing.value) return
  const fileName = closingPdfFileName(closing.value.folio, closing.value.id)
  // Open the tab inside the click so the browser does not block it.
  const tab = mode === 'view' ? window.open('', '_blank') : null
  pdfBusy.value = mode
  pdfError.value = null
  pdfStatus.value = 'Preparando el PDF…'
  try {
    const blob = await fetchPdf()
    if (mode === 'view') {
      const shown = showClosingPdf(blob, tab, fileName)
      pdfStatus.value = shown === 'tab' ? 'El PDF se abrió en otra pestaña.' : `Se descargó ${fileName}.`
    } else {
      downloadClosingPdf(blob, fileName)
      pdfStatus.value = `Se descargó ${fileName}.`
    }
  } catch (failure) {
    tab?.close()
    pdfStatus.value = ''
    pdfError.value = cashErrorInfo(failure, 'No pudimos obtener el PDF del corte.').message
  } finally {
    pdfBusy.value = null
  }
}
</script>

<template>
  <section class="cd" data-testid="cash-closing-detail">
    <div
      v-if="isLoading && !snapshot"
      class="cd-skeleton"
      aria-busy="true"
      aria-label="Cargando el corte"
      data-testid="cash-closing-loading"
    >
      <span class="cd-skel cd-skel--title" />
      <span class="cd-skel" />
      <span class="cd-skel" />
      <span class="cd-skel cd-skel--block" />
    </div>

    <EmptyState
      v-else-if="isError && !snapshot"
      kind="error"
      title="No se pudo mostrar el corte"
      :description="loadError"
      action-label="Volver a cargar"
      @action="refetch()"
    />

    <article v-else-if="closing && snapshot" class="cd-article" :aria-label="`Corte de caja ${displayClosingFolio(closing.folio)}`">
      <header class="cd-header" data-testid="cash-closing-header">
        <div class="cd-header__title">
          <span class="cd-meta">Corte de caja · {{ snapshot.registerName || 'Caja' }}</span>
          <h3 class="cd-folio">Folio {{ displayClosingFolio(closing.folio) }}</h3>
        </div>
        <div class="cd-actions">
          <UButton
            color="neutral"
            variant="outline"
            class="min-h-11"
            icon="i-lucide-external-link"
            :loading="pdfBusy === 'view'"
            :disabled="pdfBusy !== null"
            data-testid="cash-closing-pdf-view"
            @click="runPdf('view')"
          >
            Ver PDF
          </UButton>
          <UButton
            class="min-h-11"
            icon="i-lucide-download"
            :loading="pdfBusy === 'download'"
            :disabled="pdfBusy !== null"
            data-testid="cash-closing-pdf-download"
            @click="runPdf('download')"
          >
            Descargar PDF
          </UButton>
        </div>
      </header>
      <p class="cd-meta">Se descarga como {{ closingPdfFileName(closing.folio, closing.id) }}</p>
      <p class="sr-only" role="status" aria-live="polite">{{ pdfStatus }}</p>
      <p v-if="pdfError" class="cd-error" role="alert" data-testid="cash-closing-pdf-error">
        <UIcon name="i-lucide-circle-alert" class="size-4 shrink-0" aria-hidden="true" />
        <span>{{ pdfError }}</span>
      </p>

      <dl class="cd-facts" data-testid="cash-closing-facts">
        <div v-if="openedLabel" class="cd-fact" data-testid="cash-closing-opened">
          <dt>Abrió</dt>
          <dd>{{ openedLabel }}</dd>
        </div>
        <div v-for="[label, value] in facts" :key="label" class="cd-fact">
          <dt>{{ label }}</dt>
          <dd>{{ value }}</dd>
        </div>
      </dl>

      <section class="cd-section" aria-labelledby="cd-totals-title" data-testid="cash-closing-totals">
        <h4 id="cd-totals-title" class="cd-h">Efectivo físico</h4>
        <dl class="cd-totals">
          <div class="cd-fact"><dt>Fondo inicial</dt><dd class="cd-num">{{ money(snapshot.openingCents) }}</dd></div>
          <div class="cd-fact"><dt>Esperado</dt><dd class="cd-num">{{ money(snapshot.comparison.expectedCents) }}</dd></div>
          <div class="cd-fact"><dt>Declarado</dt><dd class="cd-num">{{ money(snapshot.comparison.declaredCents) }}</dd></div>
          <div class="cd-fact"><dt>Verificado</dt><dd class="cd-num">{{ money(snapshot.comparison.verifiedCents) }}</dd></div>
          <div class="cd-fact">
            <dt>Declarado vs esperado</dt>
            <dd class="cd-num" :class="signedTone(snapshot.comparison.declarationDifferenceCents)">
              {{ differenceLabel(snapshot.comparison.declarationDifferenceCents) }}
            </dd>
          </div>
          <div v-if="differenceWithCorrections" class="cd-fact" data-testid="cash-closing-difference-with-corrections">
            <dt>Diferencia con correcciones (informativa)</dt>
            <dd class="cd-num">{{ differenceLabel(differenceWithCorrections.differenceWithCorrectionsCents) }}</dd>
          </div>
          <div class="cd-fact">
            <dt>Verificado vs declarado</dt>
            <dd class="cd-num" :class="signedTone(snapshot.comparison.verificationDifferenceCents)">
              {{ differenceLabel(snapshot.comparison.verificationDifferenceCents) }}
            </dd>
          </div>
        </dl>
        <p class="cd-meta">Los totales son solo efectivo; los demás canales van aparte.</p>
        <p v-if="differenceWithCorrections" class="cd-meta">
          La diferencia oficial del corte no cambia; «con correcciones» suma las salidas registradas después de cerrarlo.
        </p>
      </section>

      <section class="cd-section" aria-labelledby="cd-channels-title">
        <h4 id="cd-channels-title" class="cd-h">Por canal</h4>
        <div class="cd-table-wrap" tabindex="0" role="region" aria-labelledby="cd-channels-title">
          <table class="hf-plain-table cd-table cd-table--stack">
            <thead>
              <tr>
                <th scope="col">Canal</th>
                <th scope="col" class="cd-num">Esperado</th>
                <th scope="col" class="cd-num">Declarado</th>
                <th scope="col" class="cd-num">Verificado</th>
                <th scope="col" class="cd-num">Diferencia</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="channel in snapshot.channels" :key="channel.channelKey" data-testid="cash-closing-channel">
                <td data-label="Canal">{{ channel.channelLabel }}</td>
                <td class="cd-num" data-label="Esperado">{{ money(channel.expectedCents) }}</td>
                <td class="cd-num" data-label="Declarado">{{ money(channel.declaredCents) }}</td>
                <td class="cd-num" data-label="Verificado">{{ money(channel.verifiedCents) }}</td>
                <td class="cd-num" data-label="Diferencia" :class="signedTone(channel.differenceCents)">{{ money(channel.differenceCents) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p class="cd-meta">Diferencia por canal = declarado − esperado.</p>
      </section>

      <CashPostCloseCorrections
        v-if="corrections.length > 0"
        :corrections="corrections"
        :difference="differenceWithCorrections"
        :can-open-sales="access.canReadSales.value"
      />

      <section class="cd-section" aria-labelledby="cd-handovers-title">
        <h4 id="cd-handovers-title" class="cd-h">Entregas</h4>
        <p v-if="handovers.length === 0" class="cd-meta">Sin entregas en este turno.</p>
        <div v-else class="cd-table-wrap" tabindex="0" role="region" aria-labelledby="cd-handovers-title">
          <table class="hf-plain-table cd-table cd-table--stack">
            <thead>
              <tr>
                <th scope="col">Entrega</th>
                <th scope="col">Recibió</th>
                <th scope="col" class="cd-num">Declarado</th>
                <th scope="col" class="cd-num">Recibido</th>
                <th scope="col">Hora</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="handover in handovers" :key="handover.handoverId" data-testid="cash-closing-handover">
                <td data-label="Entrega">{{ CASH_HANDOVER_KIND_LABELS[handover.kind] }}</td>
                <td data-label="Recibió">{{ closingHandoverReceiverName(snapshot, handover) }}</td>
                <td class="cd-num" data-label="Declarado">{{ money(handover.declaredCents) }}</td>
                <td class="cd-num" data-label="Recibido">{{ money(handover.receivedCents) }}</td>
                <td data-label="Hora">{{ formatShortDateTime(handover.receivedAt ?? handover.declaredAt) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section v-if="sales" class="cd-section" aria-labelledby="cd-sales-title" data-testid="cash-closing-sales">
        <h4 id="cd-sales-title" class="cd-h">Ventas de la sesión</h4>
        <p v-if="sales.length === 0" class="cd-meta">Sin ventas en este turno.</p>
        <template v-else>
          <div class="cd-table-wrap" tabindex="0" role="region" aria-labelledby="cd-sales-title">
            <table class="hf-plain-table cd-table cd-table--stack">
              <thead>
                <tr>
                  <th scope="col">Venta</th>
                  <th scope="col" class="cd-num">Cobrado</th>
                  <th scope="col" class="cd-num">Cambio</th>
                  <th scope="col" class="cd-num">Reembolsos</th>
                  <th scope="col" class="cd-num">Neto en efectivo</th>
                  <th scope="col">Hora</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="sale in sales" :key="sale.saleId" data-testid="cash-closing-sale">
                  <td data-label="Venta">
                    <RouterLink
                      v-if="access.canReadSales.value"
                      :to="saleRoute(sale.saleId)"
                      class="cd-link"
                      :aria-label="`Ver venta ${saleFolioLabel(sale.saleFolio)}`"
                    >{{ saleFolioLabel(sale.saleFolio) }}</RouterLink>
                    <span v-else>{{ saleFolioLabel(sale.saleFolio) }}</span>
                    <span v-if="isCanceledSale(sale)" class="cd-badge" data-testid="cash-closing-sale-canceled">Cancelada</span>
                    <span v-if="movedNote(sale)" class="cd-badge" data-tone="neutral" data-testid="cash-closing-sale-moved">{{ movedNote(sale) }}</span>
                  </td>
                  <td class="cd-num" data-label="Cobrado">{{ money(sale.paymentsCents) }}</td>
                  <td class="cd-num" data-label="Cambio">{{ money(sale.changeCents) }}</td>
                  <td class="cd-num" data-label="Reembolsos">
                    {{ money(sale.refundsCents) }}
                    <span
                      v-if="pendingRefund(sale) > 0"
                      class="cd-pending"
                      data-testid="cash-closing-sale-pending-refund"
                    >Reembolso pendiente {{ money(pendingRefund(sale)) }}</span>
                  </td>
                  <td class="cd-num" data-label="Neto en efectivo">{{ money(sale.cashNetCents) }}</td>
                  <td data-label="Hora">{{ formatShortDateTime(sale.firstOccurredAt) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p class="cd-meta">Cobrado suma todos los métodos; neto en efectivo = cobros en efectivo − cambio − reembolsos en efectivo.</p>
          <p v-if="hasPendingRefunds" class="cd-meta">El reembolso pendiente no se resta del efectivo: es lo que aún se le debe al cliente al cerrar el corte.</p>
        </template>
      </section>

      <section v-if="manualMovements" class="cd-section" aria-labelledby="cd-manual-title" data-testid="cash-closing-manuals">
        <h4 id="cd-manual-title" class="cd-h">Entradas y salidas de efectivo</h4>
        <p v-if="manualMovements.length === 0" class="cd-meta">Sin entradas ni salidas de efectivo en este turno.</p>
        <div v-else class="cd-table-wrap" tabindex="0" role="region" aria-labelledby="cd-manual-title">
          <table class="hf-plain-table cd-table cd-table--stack">
            <thead>
              <tr>
                <th scope="col">Tipo</th>
                <th scope="col">Motivo</th>
                <th scope="col">Registró</th>
                <th scope="col" class="cd-num">Importe</th>
                <th scope="col">Hora</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="movement in manualMovements" :key="movement.movementId" data-testid="cash-closing-manual">
                <td data-label="Tipo">{{ MANUAL_KIND_LABELS[movement.kind] }}</td>
                <td data-label="Motivo" class="cd-wrap">{{ movement.reason?.trim() || '—' }}</td>
                <td data-label="Registró">{{ frozenActorName(movement.actorName) }}</td>
                <td class="cd-num" data-label="Importe">{{ money(movement.deltaCents) }}</td>
                <td data-label="Hora">{{ formatShortDateTime(movement.occurredAt) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section v-if="hasNotes" class="cd-section cd-notes" aria-labelledby="cd-notes-title" data-testid="cash-closing-notes">
        <h4 id="cd-notes-title" class="cd-h">Notas</h4>
        <dl class="cd-note-list">
          <div
            v-for="entry in noteRevisions"
            :key="`revision-${entry.revision}`"
            data-testid="cash-closing-note-revision"
          >
            <dt class="cd-meta">
              Nota de la declaración · {{ entry.label }} · {{ frozenActorName(entry.actorName) }} ·
              <time :datetime="entry.createdAt">{{ formatShortDateTime(entry.createdAt) }}</time>
            </dt>
            <dd>{{ entry.notes }}</dd>
          </div>
          <div v-for="[label, text] in notes" :key="label">
            <dt class="cd-meta">{{ label }}</dt>
            <dd>{{ text }}</dd>
          </div>
        </dl>
      </section>
    </article>
  </section>
</template>

<style scoped>
.cd {
  container-type: inline-size;
  color: var(--hf-ink);
  font-size: 14px;
}
.cd-article {
  display: grid;
  gap: 16px;
}
.cd-meta {
  color: var(--hf-muted);
  font-size: 13px;
}
.cd-header {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 12px;
}
.cd-header__title {
  min-width: 0;
  flex: 1 1 18rem;
}
.cd-folio {
  color: var(--hf-heading);
  font-size: 22px;
  font-weight: 600;
  letter-spacing: -0.02em;
  line-height: 1.3;
  overflow-wrap: anywhere;
}
.cd-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.cd-error {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 12px 16px;
  border: 1px solid var(--hf-danger-border);
  border-radius: 12px;
  background: var(--hf-danger-soft);
  color: var(--hf-danger);
  font-size: 13px;
}
.cd-facts,
.cd-totals {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px 16px;
  margin: 0;
}
.cd-fact dt {
  color: var(--hf-muted);
  font-size: 13px;
}
.cd-fact dd {
  margin: 0;
  font-weight: 500;
  overflow-wrap: anywhere;
}
.cd-section {
  display: grid;
  gap: 8px;
}
.cd-h {
  color: var(--hf-heading);
  font-size: 15px;
  font-weight: 600;
}
.cd-num {
  font-variant-numeric: tabular-nums;
  text-align: right;
}
.cd-totals .cd-num {
  text-align: left;
  font-weight: 600;
}
.cd-diff--off {
  color: var(--hf-warning);
  font-weight: 600;
}
.cd-table-wrap {
  overflow-x: auto;
  border: 1px solid var(--hf-border);
  border-radius: 12px;
  background: var(--hf-surface);
}
.cd-table-wrap:focus-visible {
  outline: 2px solid var(--hf-focus);
  outline-offset: 2px;
}
.cd-table {
  width: 100%;
  border-collapse: separate;
  border-spacing: 0;
}
.cd-table th,
.cd-table td {
  padding: 10px 12px;
  white-space: nowrap;
}
.cd-link {
  color: var(--hf-heading);
  font-weight: 600;
  text-decoration: underline;
  text-underline-offset: 2px;
}
.cd-link:focus-visible {
  outline: 2px solid var(--hf-focus);
  outline-offset: 2px;
  border-radius: 4px;
}
.cd-badge {
  display: inline-block;
  margin-inline-start: 6px;
  padding: 1px 8px;
  border: 1px solid var(--hf-danger-border);
  border-radius: 999px;
  background: var(--hf-danger-soft);
  color: var(--hf-danger);
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
}
.cd-badge[data-tone='neutral'] {
  border-color: var(--hf-border);
  background: var(--hf-surface-muted);
  color: var(--hf-muted);
}
.cd-pending {
  display: block;
  color: var(--hf-warning);
  font-size: 12px;
  white-space: nowrap;
}
.cd-table td.cd-wrap {
  white-space: normal;
  overflow-wrap: anywhere;
}
.cd-notes {
  padding: 12px 16px;
  border: 1px solid var(--hf-border);
  border-radius: 12px;
  background: var(--hf-surface-muted);
}
.cd-note-list {
  display: grid;
  gap: 8px;
  margin: 0;
}
.cd-note-list dd {
  margin: 0;
  overflow-wrap: anywhere;
}
.cd-skeleton {
  display: grid;
  gap: 12px;
}
.cd-skel {
  display: block;
  height: 16px;
  border-radius: 6px;
  background: color-mix(in srgb, var(--hf-ink) 16%, var(--hf-surface));
}
.cd-skel--title {
  width: 40%;
  height: 28px;
}
.cd-skel--block {
  height: 120px;
}
@container (max-width: 720px) {
  .cd-facts,
  .cd-totals {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@container (max-width: 480px) {
  .cd-actions {
    width: 100%;
  }
  .cd-actions > * {
    flex: 1 1 100%;
    justify-content: center;
  }
  .cd-table th,
  .cd-table td {
    padding-inline: 8px;
    font-size: 13px;
  }
}
/* D5: in a narrow column (the timeline panel at 1440, phones) each row stacks
   as label | value pairs, so every column is visible without clipping. The
   header stays in the accessibility tree; the cells keep their table roles. */
@container (max-width: 560px) {
  .cd-table--stack thead {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
  .cd-table--stack,
  .cd-table--stack tbody,
  .cd-table--stack tr,
  .cd-table--stack td {
    display: block;
    width: 100%;
  }
  .cd-table--stack tr {
    padding: 4px 0;
  }
  .cd-table--stack tr + tr {
    border-top: 1px solid var(--hf-border);
  }
  .cd-table--stack td {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    padding: 6px 12px;
    white-space: normal;
    text-align: right;
    overflow-wrap: anywhere;
  }
  .cd-table--stack td::before {
    content: attr(data-label);
    flex: 0 0 auto;
    color: var(--hf-muted);
    font-weight: 500;
    text-align: left;
  }
  .cd-table--stack td:first-child {
    color: var(--hf-heading);
    font-weight: 600;
  }
}
@media (prefers-reduced-motion: reduce) {
  .cd * {
    transition: none !important;
    animation: none !important;
  }
}
</style>
