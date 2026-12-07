<script setup lang="ts">
/**
 * Independent verification of a submitted session.
 *
 * A different authenticated person must verify: self-verification is blocked in
 * the UI (`CASH_SELF_VERIFICATION_FORBIDDEN`) and a non-zero difference requires
 * a written note. The two differences are always displayed as SEPARATE numbers;
 * the UI never manufactures a balancing movement.
 *
 * Reaching another cashier's session needs the wider `read:CashSessionAudit`
 * scope in addition to `create:CashVerification`, so `canVerify` is the derived
 * gate — never an automatically-granted ability.
 *
 * Direction A: the original declaration first, read-only on a neutral surface
 * (no decorative tint), then the verifier's second count (the shared count form
 * with its error summary, which also carries the server error), then the
 * comparison, where a non-zero difference is said in words (faltante /
 * sobrante) and never by color alone.
 */
import { computed } from 'vue'
import EmptyState from '@/core/shared/components/EmptyState.vue'
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import { formatShortDateTime } from '@/core/shared/utils/dateTime.utils'
import {
  blindSafeDetail,
  channelReconciliation,
  comparisonView,
  declarationNotesMissing,
  isSelfVerification,
  latestCount,
  originalDeclaration,
  CASH_CHANNEL_KEY,
} from '../composables/cashRules'
import type {
  CashChannelIdentity,
  CashComparison,
  CashCountPayload,
  CashSessionDetail,
  CashSessionStatus,
} from '../interfaces/cash.types'
import CashCountForm from './CashCountForm.vue'

const props = withDefaults(
  defineProps<{
    detail?: CashSessionDetail | null
    canVerify?: boolean
    currentUserId?: string | null
    submitting?: boolean
    errorMessage?: string | null
    comparison?: CashComparison | null
  }>(),
  {
    detail: null,
    canVerify: false,
    currentUserId: null,
    submitting: false,
    errorMessage: null,
    comparison: null,
  },
)

const emit = defineEmits<{
  submit: [payload: CashCountPayload]
}>()

const safeDetail = computed(() => blindSafeDetail(props.detail))
const session = computed(() => safeDetail.value?.session ?? null)

const selfVerification = computed(() =>
  isSelfVerification(session.value?.cashierUserId, props.currentUserId),
)

const isSubmitted = computed(() => session.value?.status === 'SUBMITTED')

const STATUS_LABELS: Record<CashSessionStatus, string> = {
  OPEN: 'Abierta',
  COUNTING: 'Congelada',
  SUBMITTED: 'Declarada',
  CLOSED: 'Cerrada',
}

/** Spanish status label: never surface the raw backend enum to the verifier. */
const statusLabel = computed(() =>
  session.value?.status ? STATUS_LABELS[session.value.status] : null,
)

const channels = computed<CashChannelIdentity[]>(() =>
  (safeDetail.value?.channelSnapshot ?? []).map((line) => ({
    channelKey: line.channelKey,
    channelLabel: line.channelLabel,
    method: line.method,
  })),
)

/** CAJA-21: the declaration time is the ORIGINAL revision, never a later note. */
const firstDeclaration = computed(() => originalDeclaration(safeDetail.value))
const verificationCount = computed(() => latestCount(safeDetail.value, 'VERIFICATION'))

const commandView = computed(() => comparisonView(props.comparison ?? null))

/**
 * CAJA-01: the verification is a fact of the session detail (a reload keeps it)
 * or of the verify response still in memory. Either way the panel is read-only.
 */
const verified = computed(
  () => verificationCount.value !== null || (commandView.value?.verifiedCents ?? null) !== null,
)

/** Per-channel reconciliation, shown only once the recount exists (D13). */
const rows = computed(() => channelReconciliation(safeDetail.value))

/**
 * Cash totals for the comparison: the verify response when present, otherwise
 * the same figures read from the detail (expected, declared and verified cash).
 */
const cashView = computed(() => {
  const view = commandView.value
  if (view && view.verifiedCents !== null) return view
  const cash = rows.value.find((row) => row.channelKey === CASH_CHANNEL_KEY)
  const expected =
    typeof session.value?.expectedCashCents === 'number'
      ? session.value.expectedCashCents
      : (cash?.expectedCents ?? null)
  const declared = cash?.declaredCents ?? null
  const verifiedCents = cash?.verifiedCents ?? null
  return {
    expectedCents: expected,
    declaredCents: declared,
    verifiedCents,
    declarationDifferenceCents:
      declared !== null && expected !== null ? declared - expected : null,
    verificationDifferenceCents:
      verifiedCents !== null && declared !== null ? verifiedCents - declared : null,
  }
})

/** CAJA-02: the cashier's note is missing; the verifier cannot fix that. */
const cashierNoteMissing = computed(() => declarationNotesMissing(safeDetail.value))

function money(cents: number | null | undefined): string {
  return cents === null || cents === undefined ? '—' : formatCentsMXN(cents)
}

/** A difference in words: «$5.00 sobrante», «$5.00 faltante» or «Sin diferencia». */
function difference(cents: number | null | undefined): string {
  if (cents === null || cents === undefined) return '—'
  if (cents === 0) return 'Sin diferencia'
  return `${formatCentsMXN(Math.abs(cents))} ${cents > 0 ? 'sobrante' : 'faltante'}`
}

const declaredAt = computed(() =>
  firstDeclaration.value ? formatShortDateTime(firstDeclaration.value.createdAt) : null,
)
const cashierName = computed(() => session.value?.cashierDisplayName?.trim() || null)
const verifiedAt = computed(() =>
  verificationCount.value ? formatShortDateTime(verificationCount.value.createdAt) : null,
)
const verifierLabel = computed(() => {
  const actor = verificationCount.value?.actorUserId
  if (!actor) return null
  return actor === props.currentUserId ? 'Tú' : 'Otra persona'
})
const verificationNotes = computed(() => verificationCount.value?.notes?.trim() || null)
</script>

<template>
  <section class="cash-list-section" data-testid="cash-verification">
    <header class="cash-list-header">
      <h2 class="cash-list-title">Verificación independiente</h2>
    </header>

    <EmptyState
      v-if="!canVerify"
      kind="forbidden"
      title="Sin permiso para verificar"
      description="Necesitas los permisos «Verificar el conteo del cajero» y «Ver los turnos de todos los cajeros»."
      data-testid="cash-verification-forbidden"
    />

    <div v-else-if="!safeDetail" class="cash-callout" data-testid="cash-verification-no-session">
      <UIcon name="i-lucide-clock" class="cash-callout-icon" aria-hidden="true" />
      <p>Selecciona una sesión declarada para verificarla.</p>
    </div>

    <!-- CAJA-01: a verified session is read-only (also after a reload or once closed). -->
    <section
      v-else-if="verified"
      class="flex flex-col gap-4"
      aria-labelledby="cash-verification-done-title"
      data-testid="cash-verification-done"
    >
      <div class="cash-callout cash-callout--ok">
        <UIcon name="i-lucide-circle-check" class="cash-callout-icon" aria-hidden="true" />
        <p>
          <strong id="cash-verification-done-title">Verificación enviada</strong><br />
          <span class="cash-meta-wrap">
            {{
              [verifierLabel ? `Verificó: ${verifierLabel}` : null, verifiedAt]
                .filter(Boolean)
                .join(' · ') || 'La sesión ya está verificada.'
            }}
            Ya no se puede volver a verificar.
          </span>
        </p>
      </div>

      <div v-if="rows.length > 0" class="cash-table-scroll">
        <table class="cash-recon-table" data-testid="cash-verification-channels">
          <caption class="sr-only">Declarado y verificado por canal</caption>
          <thead>
            <tr>
              <th scope="col">Canal</th>
              <th scope="col" class="text-right">Declarado</th>
              <th scope="col" class="text-right">Verificado</th>
              <th scope="col" class="text-right">Diferencia</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="row in rows"
              :key="row.channelKey"
              :data-testid="`cash-verification-row-${row.channelKey}`"
            >
              <th scope="row">{{ row.channelLabel }}</th>
              <td class="hf-figure text-right">{{ money(row.declaredCents) }}</td>
              <td class="hf-figure text-right">{{ money(row.verifiedCents) }}</td>
              <td
                class="hf-figure text-right"
                :class="{ 'cash-diff': (row.verificationDifferenceCents ?? 0) !== 0 }"
              >
                {{ difference(row.verificationDifferenceCents) }}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <section class="cash-compare" aria-labelledby="cash-verification-compare-title">
        <h3 id="cash-verification-compare-title" class="cash-list-title">Comparación del efectivo</h3>
        <dl class="cash-compare-grid">
          <div class="cash-fact">
            <dt>Esperado</dt>
            <dd class="cash-fact-value hf-figure" data-testid="cash-verification-expected">
              {{ money(cashView.expectedCents) }}
            </dd>
          </div>
          <div class="cash-fact">
            <dt>Declarado</dt>
            <dd class="cash-fact-value hf-figure" data-testid="cash-verification-declared">
              {{ money(cashView.declaredCents) }}
            </dd>
          </div>
          <div class="cash-fact">
            <dt>Diferencia de declaración</dt>
            <dd
              class="cash-fact-value hf-figure"
              :class="{ 'cash-diff': (cashView.declarationDifferenceCents ?? 0) !== 0 }"
              data-testid="cash-verification-declaration-difference"
            >
              {{ difference(cashView.declarationDifferenceCents) }}
            </dd>
          </div>
          <div class="cash-fact">
            <dt>Verificado</dt>
            <dd class="cash-fact-value hf-figure" data-testid="cash-verification-verified">
              {{ money(cashView.verifiedCents) }}
            </dd>
          </div>
          <div class="cash-fact">
            <dt>Diferencia de verificación (verificado − declarado)</dt>
            <dd
              class="cash-fact-value hf-figure"
              :class="{ 'cash-diff': (cashView.verificationDifferenceCents ?? 0) !== 0 }"
              data-testid="cash-verification-verification-difference"
            >
              {{ difference(cashView.verificationDifferenceCents) }}
            </dd>
          </div>
        </dl>
      </section>
      <p class="cash-meta-wrap" data-testid="cash-verification-notes">
        {{ verificationNotes ? `Nota de la verificación: ${verificationNotes}` : 'Sin nota de verificación.' }}
      </p>
    </section>

    <template v-else>
      <div
        v-if="selfVerification"
        class="cash-callout"
        data-testid="cash-verification-self"
      >
        <UIcon name="i-lucide-user" class="cash-callout-icon" aria-hidden="true" />
        <p>
          <strong>No puedes verificar tu propia sesión</strong><br />
          <span class="cash-meta-wrap">La verificación la hace otra persona con permiso.</span>
        </p>
      </div>

      <div
        v-else-if="!isSubmitted"
        class="cash-callout"
        data-testid="cash-verification-state"
      >
        <UIcon name="i-lucide-clock" class="cash-callout-icon" aria-hidden="true" />
        <p>
          <strong>Todavía no hay una declaración enviada</strong><br />
          <span class="cash-meta-wrap"
            >Solo se verifica una sesión declarada. Estado actual:
            {{ statusLabel ?? session?.status }}.</span
          >
        </p>
      </div>

      <template v-else>
        <!-- D13 (CAJA-26): who declared and when; the amounts appear after the recount. -->
        <section
          v-if="firstDeclaration"
          class="cash-original"
          aria-labelledby="cash-verification-original-title"
          data-testid="cash-verification-original"
        >
          <div class="cash-original-head">
            <h3 id="cash-verification-original-title" class="cash-list-title">
              Declaración original
            </h3>
            <span v-if="declaredAt || cashierName" class="cash-meta-wrap">
              {{ [cashierName, declaredAt].filter(Boolean).join(' · ') }}
            </span>
          </div>
          <p class="cash-meta-wrap">
            El recuento es ciego: verás lo declarado y las diferencias después de enviar tu recuento.
          </p>
        </section>

        <!-- CAJA-02: the cashier's note is missing; say who has to write it. -->
        <p
          v-if="cashierNoteMissing"
          class="cash-note cash-note--warning"
          role="status"
          data-testid="cash-verification-declaration-note-missing"
        >
          Falta la nota de la declaración: {{ cashierName ?? 'la persona que declaró' }} debe
          agregarla en «Declarar a ciegas → Agregar nota». Hasta entonces no se puede enviar la
          verificación; tu recuento no se pierde.
        </p>

        <CashCountForm
          :channels="channels"
          :submitting="submitting"
          submit-label="Enviar verificación"
          success-label="Verificación enviada."
          heading="Tu recuento"
          lede="Cuenta tú cada canal sin ver lo declarado. El cero debe ser explícito. Si tu recuento no coincide con lo declarado, el sistema te pedirá una nota."
          variant="flat"
          :error-message="errorMessage"
          error-test-id="cash-verification-error"
          @submit="emit('submit', $event)"
        />
      </template>
    </template>
  </section>
</template>
