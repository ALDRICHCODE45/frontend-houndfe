<script setup lang="ts">
/**
 * ODD move-sale T2 (S1–S8; doc 79 phase 1; chosen board design/move-sale/02-b, states 04/05/07):
 * «Mover venta a otra sucursal», one review panel opened from the sale detail ⋮.
 *
 * 1 A dónde y por qué · impact summary · 2 Productos · 3 Cliente · 4 Dinero y caja · 5 Folio y rastro.
 * Sale blockers replace the preview with every reason in words (board 05). The preview expires at
 * `expiresAt`: the single primary becomes «Revisar de nuevo».
 *
 * T3 (doc 79 §4, §11; boards 04 states 11–17, 07 states 4–6): «Mover a Sucursal Norte» once
 * everything is resolved. One click = one request (useSaleMoveCommit); «Moviendo…» locks the whole
 * panel (no ✕, no closing); a refusal stays in the panel in words, focused, with its own recovery and
 * nothing resent; a 409 CONFLICT marks the changed sections «Cambió». Success emits `moved`.
 */
import { computed, nextTick, ref, toRef, watch } from 'vue'
import { useQuery } from '@tanstack/vue-query'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import { posSettingsApi } from '@/features/system/pos-settings/api/posSettings.api'
import { posSettingsKeys } from '@/features/system/pos-settings/constants/queryKeys'
import { formatShortDateTime } from '@/core/shared/utils/dateTime.utils'
import EmptyState from '@/core/shared/components/EmptyState.vue'
import StatusBadge from '@/core/shared/components/StatusBadge.vue'
import { HfRadioCards, type HfRadioCardItem } from '@/core/shared/components/selection'
import { formatCentsMXN } from '../../utils/currency.utils'
import { branchShortName, moneySummary, MOVE_REASON_MAX, targetBlockerReason } from '../../utils/saleMove.utils'
import { SaleMoveBlockedError, SaleMoveRequestError } from '../../api/saleMove.api'
import { useSaleMove } from '../../composables/useSaleMove'
import { useSaleMoveCommit, type SaleMoveOutcome } from '../../composables/useSaleMoveCommit'
import { buildMoveRequest } from '../../utils/saleMoveCommit.utils'
import type { SaleMoveChangedPart } from '../../interfaces/sale-move.types'
import SaleMoveBlockers from './SaleMoveBlockers.vue'
import SaleMoveProducts from './SaleMoveProducts.vue'
import SaleMoveCustomer from './SaleMoveCustomer.vue'
import SaleMoveMoney from './SaleMoveMoney.vue'
import '../../styles/sale-move.css'

const props = defineProps<{
  open: boolean
  saleId: string
  folio: string | null
  totalCents: number
  confirmedAt: string | null
  portalClass?: string
}>()

/** The move happened: what the person needs to open the new sale. */
export interface SaleMoveDone extends SaleMoveOutcome {
  targetTenantId: string
  targetName: string | null
}

const emit = defineEmits<{ 'update:open': [open: boolean]; moved: [done: SaleMoveDone] }>()

const auth = useAuthStore()
const move = useSaleMove(toRef(props, 'saleId'), toRef(props, 'open'))
const {
  eligibilityQuery,
  previewQuery,
  saleBlockers,
  targets,
  movableTargets,
  target,
  targetTenantId,
  preview,
  receivedAt,
  expired,
  reason,
  reasonInfo,
  choices,
  pending,
} = move

const originName = computed(
  () =>
    (auth.memberships as Array<{ id: string; name: string }> | undefined)?.find((tenant) => tenant.id === auth.currentTenantId)?.name
    ?? null,
)
const targetName = computed(() => preview.value?.targetName ?? target.value?.name ?? null)
const targetShort = computed(() => branchShortName(targetName.value))
const originShort = computed(() => branchShortName(originName.value))

const meta = computed(() =>
  [props.folio ? `Venta ${props.folio}` : 'Venta', originName.value, props.confirmedAt ? formatShortDateTime(props.confirmedAt) : null, formatCentsMXN(props.totalCents)]
    .filter(Boolean)
    .join(' · '),
)

type View = 'loading' | 'eligibility-error' | 'sale-blocked' | 'no-target' | 'ready'
const view = computed<View>(() => {
  if (eligibilityQuery.isError.value && !eligibilityQuery.data.value) return 'eligibility-error'
  if (!eligibilityQuery.data.value) return 'loading'
  if (saleBlockers.value.length > 0) return 'sale-blocked'
  if (movableTargets.value.length === 0) return 'no-target'
  return 'ready'
})

const targetItems = computed<HfRadioCardItem[]>(() =>
  targets.value.map((item) => ({
    value: item.tenantId,
    label: item.name ?? 'Sucursal',
    description: item.canMoveHere ? 'Tienes una caja abierta · puedes mover ventas aquí' : targetBlockerReason(item.blockers, item.name),
    disabled: !item.canMoveHere,
  })),
)

const previewBlocked = computed(() =>
  previewQuery.isError.value && previewQuery.error.value instanceof SaleMoveBlockedError ? previewQuery.error.value : null,
)
const previewFailed = computed(() => previewQuery.isError.value && !previewBlocked.value)

// T4 B1 (doc 79 §2, §7.2): CLOSED_TILL_TOO_OLD says the branch limit. The setting is read only when that
// blocker shows and the person may read it (`read:PosSettings`); otherwise the server's number is used.
const closedTillTooOld = computed(() =>
  [...saleBlockers.value, ...(previewBlocked.value?.blockers ?? [])].some((blocker) => blocker.code === 'CLOSED_TILL_TOO_OLD'),
)
const settingsTenantId = computed(() => auth.currentTenantId ?? '')
const limitQuery = useQuery({
  queryKey: computed(() => posSettingsKeys.detail(settingsTenantId.value)),
  queryFn: () => posSettingsApi.get(settingsTenantId.value),
  enabled: computed(() => closedTillTooOld.value && settingsTenantId.value !== '' && auth.userCan('read', 'PosSettings')),
  retry: false,
  refetchOnWindowFocus: false,
})
const closedTillMaxDays = computed(() =>
  closedTillTooOld.value ? (limitQuery.data.value?.saleMoveClosedTillCorrectionMaxDays ?? undefined) : undefined,
)
const previewLoading = computed(() => move.previewEnabled.value && (previewQuery.isPending.value || previewQuery.isFetching.value) && !previewQuery.isError.value)
const showPreview = computed(() => !!preview.value && !previewQuery.isError.value && !previewQuery.isFetching.value)
const rechecking = computed(() => eligibilityQuery.isFetching.value || previewQuery.isFetching.value)

const previewFailedText = computed(() => {
  const error = previewQuery.error.value
  if (error instanceof SaleMoveRequestError) {
    if (error.status === 404) return 'Esta venta ya no está en esta sucursal. No se cambió nada.'
    if (error.status === 403) return `No tienes permiso para revisar esta venta en ${targetName.value ?? 'esa sucursal'}.`
    if (error.status === null) return 'Revisa tu conexión e intenta de nuevo. No se cambió nada.'
  }
  return 'Intenta de nuevo en un momento. No se cambió nada.'
})

// L7-I1: the eligibility failure says why, in the same words as the preview's.
const eligibilityFailedText = computed(() => {
  const error = eligibilityQuery.error.value
  if (error instanceof SaleMoveRequestError) {
    if (error.status === 403) return 'No tienes permiso para revisar si esta venta se puede mover. Pídelo a quien administra los permisos de esta sucursal.'
    if (error.status === 404) return 'Esta venta ya no está en esta sucursal. No se cambió nada.'
    if (error.status === null) return 'Revisa tu conexión e intenta de nuevo. No se cambió nada.'
  }
  return 'Intenta de nuevo en un momento. No se cambió nada.'
})

const previewTime = computed(() => {
  if (receivedAt.value === null) return ''
  // 24-hour clock, like every short date of the sale detail («3 nov, 20:43»).
  return new Intl.DateTimeFormat('es-MX', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'America/Mexico_City' }).format(receivedAt.value)
})

const productCount = computed(() => preview.value?.lines.reduce((sum, line) => sum + line.quantity, 0) ?? 0)
const productWord = computed(() => (productCount.value === 1 ? '1 producto vuelve' : `${productCount.value} productos vuelven`))
const chosenTill = computed(() => preview.value?.targetTills.find((till) => till.cashSessionId === choices.value.tillId) ?? null)
const targetTillWords = computed(() => (chosenTill.value ? `tu ${chosenTill.value.registerName} de ${targetShort.value}` : `tu caja de ${targetShort.value}`))
const confirmedShort = computed(() => (props.confirmedAt ? formatShortDateTime(props.confirmedAt) : ''))

const blockingCount = computed(() => pending.value.filter((item) => item.blocking).length)

// ── T3: the move itself ─────────────────────────────────────────────────────────────────────────
const commit = useSaleMoveCommit(toRef(props, 'saleId'))
const { phase, failure } = commit
const busy = computed(() => phase.value === 'moving' || phase.value === 'checking')
const failureContext = () => ({ originName: originName.value, targetName: targetName.value, preview: preview.value, tillId: choices.value.tillId })
/** The primary: review again (expired or refused for a stale preview), confirm (lost answer), or move. */
const primaryMode = computed<'recheck' | 'confirm' | 'move'>(() => {
  if (phase.value === 'unknown') return 'confirm'
  if (expired.value || failure.value?.action === 'recheck') return 'recheck'
  return 'move'
})
const moveBlocked = computed(() => failure.value?.blocksMove === true)
const canMove = computed(
  () => showPreview.value && !!preview.value && pending.value.length === 0 && !busy.value && !moveBlocked.value && !!targetTenantId.value,
)
/** 409 CONFLICT: the sections that changed since the preview the person reviewed. */
const changedParts = computed(() => new Set<SaleMoveChangedPart>(commit.changed.value))
const changedSale = computed(() => changedParts.value.has('SALE'))
const changedProducts = computed(() => changedParts.value.has('STOCK') || changedParts.value.has('LINKS'))
const changedCustomer = computed(() => changedParts.value.has('CUSTOMER'))
const changedMoney = computed(() => changedParts.value.has('TILLS') || changedParts.value.has('METHODS'))

const failureEl = ref<HTMLElement | null>(null)

async function onMove() {
  if (!canMove.value || !preview.value || !targetTenantId.value) return
  const body = buildMoveRequest(preview.value, choices.value, reason.value, targetTenantId.value)
  await commit.submit(body, failureContext())
}

async function onRecheck() {
  commit.clearFailure()
  await move.recheck()
}

async function onPrimary() {
  if (primaryMode.value === 'confirm') return commit.confirm(failureContext())
  if (primaryMode.value === 'recheck') return onRecheck()
  return onMove()
}

// A refusal: the message takes the focus (board 04 «con foco»); a decision to fix focuses its section;
// closed tills are re-read at once (a read, never the move).
watch(failure, async (value) => {
  if (!value) return
  await nextTick()
  if (value.action === 'refresh') void move.recheck()
  if (value.action === 'focus' && value.focus) {
    await goTo(value.focus)
    return
  }
  failureEl.value?.focus()
})

watch(phase, (value) => {
  const done = commit.outcome.value
  if (value !== 'done' || !done || !targetTenantId.value) return
  emit('moved', { ...done, targetTenantId: targetTenantId.value, targetName: targetName.value })
  emit('update:open', false)
})

watch(
  () => props.open,
  (isOpen) => {
    if (!isOpen) commit.reset()
  },
)

function close() {
  if (busy.value) return
  emit('update:open', false)
}

function onOpenChange(value: boolean) {
  if (!value && busy.value) return
  emit('update:open', value)
}

async function goTo(anchor: string) {
  await nextTick()
  const element = anchor === 'reason' ? document.getElementById('sale-move-reason') : document.getElementById(`sale-move-${anchor}`)
  if (!element) return
  element.scrollIntoView?.({ block: 'center' })
  const focusable =
    element.matches('textarea, button, [tabindex]')
      ? element
      : element.querySelector<HTMLElement>('[role="radio"][tabindex="0"], textarea, button:not([disabled]), [tabindex="0"]')
  focusable?.focus()
}

function onReasonInput(event: Event) {
  reason.value = (event.target as HTMLTextAreaElement).value
}
</script>

<template>
  <USlideover
    :open="open"
    side="right"
    inset
    title="Mover venta a otra sucursal"
    :description="meta"
    :close="busy ? false : { 'aria-label': 'Cerrar sin mover', class: 'min-h-11 min-w-11 justify-center' }"
    :dismissible="!busy"
    :ui="{
      content: ['hf-theme hf-ui hf-form-overlay w-full sm:max-w-3xl', portalClass].filter(Boolean).join(' '),
      body: 'bg-[var(--hf-surface)]',
    }"
    @update:open="onOpenChange"
  >
    <template #body>
      <fieldset class="sale-move" data-testid="sale-move-panel" :disabled="busy" :aria-busy="busy ? 'true' : undefined">
        <!-- Eligibility loading: the shape of the panel, and what is being checked. -->
        <div v-if="view === 'loading'" class="sale-move-sec" aria-busy="true">
          <p class="sale-move-hint" role="status">Revisando a qué sucursales puedes moverla…</p>
          <div class="sale-move-sk">
            <USkeleton v-for="index in 3" :key="index" class="h-14 w-full rounded-xl" />
          </div>
        </div>

        <div v-else-if="view === 'eligibility-error'" class="sale-move-sec">
          <EmptyState
            kind="error"
            title="No se pudo revisar si esta venta se puede mover"
            :description="eligibilityFailedText"
            action-label="Reintentar"
            :action-loading="eligibilityQuery.isFetching.value"
            @action="eligibilityQuery.refetch()"
          />
        </div>

        <!-- Board 05: the sale itself cannot move. -->
        <div v-else-if="view === 'sale-blocked'" class="sale-move-sec" data-testid="sale-move-sale-blocked">
          <div class="sale-move-notice" data-tone="danger" role="status">
            <UIcon name="i-lucide-ban" class="size-4" aria-hidden="true" />
            <span>
              <b>Esta venta no se puede mover</b>
              {{ saleBlockers.length === 1 ? 'Tiene 1 motivo' : `Tiene ${saleBlockers.length} motivos` }}. Mientras sigan, no hay vista previa; no se cambió nada.
            </span>
          </div>
          <SaleMoveBlockers :blockers="saleBlockers" scope="sale" :origin-name="originName" :target-name="null" :closed-till-max-days="closedTillMaxDays" />
          <p class="sale-move-hint">¿Crees que es un error? Alguien que administre esta sucursal puede revisarlo contigo; estos motivos protegen cortes, devoluciones y saldos que ya se cerraron.</p>
        </div>

        <div v-else-if="view === 'no-target'" class="sale-move-sec" data-testid="sale-move-no-target">
          <div class="sale-move-notice" data-tone="warning" role="status">
            <UIcon name="i-lucide-triangle-alert" class="size-4" aria-hidden="true" />
            <span>
              <b>No hay una sucursal a la que puedas moverla</b>
              {{ targets.length > 0 ? 'Ninguna puede recibirla ahora: cada una dice por qué. Las sucursales donde no eres miembro o no puedes mover ventas no aparecen.' : 'Las sucursales donde no eres miembro o no puedes mover ventas no aparecen.' }}
            </span>
          </div>
          <HfRadioCards v-if="targetItems.length > 0" :items="targetItems" :model-value="null" label="Sucursal destino" selected-label="" />
          <div class="sale-move-notice-actions">
            <UButton color="neutral" variant="outline" icon="i-lucide-refresh-cw" class="min-h-11" :loading="rechecking" @click="move.recheck()">
              Revisar de nuevo
            </UButton>
          </div>
        </div>

        <template v-else>
          <!-- 1 · A dónde y por qué -->
          <section class="sale-move-sec" aria-labelledby="sale-move-where-title">
            <div class="sale-move-sech">
              <span class="sale-move-secnum" aria-hidden="true">1</span>
              <h3 id="sale-move-where-title">A dónde y por qué</h3>
            </div>
            <HfRadioCards
              :items="targetItems"
              :model-value="targetTenantId"
              label="Sucursal destino"
              selected-label=""
              @update:model-value="move.chooseTarget"
            />
            <p class="sale-move-hint">Solo aparecen las sucursales donde eres miembro y puedes mover ventas.</p>

            <div class="flex flex-col gap-1.5">
              <div class="sale-move-label-row">
                <label class="sale-move-label" for="sale-move-reason">Motivo <small>(obligatorio)</small></label>
                <span class="sale-move-counter" aria-live="polite">{{ reasonInfo.counter }}</span>
              </div>
              <textarea
                id="sale-move-reason"
                class="sale-move-textarea"
                :value="reason"
                :maxlength="MOVE_REASON_MAX"
                rows="3"
                required
                aria-required="true"
                aria-describedby="sale-move-reason-hint"
                placeholder="Por qué se mueve, por ejemplo: se registró en Centro por error"
                @input="onReasonInput"
              />
              <p id="sale-move-reason-hint" class="sale-move-hint">
                Entre 3 y 500 caracteres. Queda en el historial de las dos ventas, con tu nombre y la fecha.
              </p>
            </div>
          </section>

          <section v-if="!targetTenantId" class="sale-move-sec">
            <p class="sale-move-hint" role="status">Elige la sucursal destino para ver qué pasaría.</p>
          </section>

          <section v-else-if="previewLoading" class="sale-move-sec" aria-busy="true">
            <p class="sale-move-hint" role="status">Revisando productos, cliente y cajas en {{ targetName }}…</p>
            <div class="sale-move-sk">
              <USkeleton v-for="index in 5" :key="index" class="h-12 w-full rounded-xl" />
            </div>
          </section>

          <section v-else-if="previewBlocked" class="sale-move-sec" data-testid="sale-move-preview-blocked">
            <div class="sale-move-notice" data-tone="danger" role="status">
              <UIcon name="i-lucide-ban" class="size-4" aria-hidden="true" />
              <span>
                <b>No se puede mover a {{ targetName }}</b>
                Revisa los motivos; no se cambió nada.
              </span>
            </div>
            <SaleMoveBlockers :blockers="previewBlocked.blockers" scope="target" :origin-name="originName" :target-name="targetName" :closed-till-max-days="closedTillMaxDays" />
            <div class="sale-move-notice-actions">
              <UButton color="neutral" variant="outline" icon="i-lucide-refresh-cw" class="min-h-11" :loading="rechecking" data-testid="sale-move-recheck" @click="move.recheck()">
                Revisar de nuevo
              </UButton>
            </div>
          </section>

          <section v-else-if="previewFailed" class="sale-move-sec" data-testid="sale-move-retry">
            <EmptyState
              kind="error"
              :title="`No se pudo revisar qué pasaría en ${targetName ?? 'esa sucursal'}`"
              :description="previewFailedText"
              action-label="Reintentar"
              :action-loading="rechecking"
              @action="move.recheck()"
            />
          </section>

          <template v-else-if="showPreview && preview">
            <section class="sale-move-sec" aria-labelledby="sale-move-impact-title">
              <h3 id="sale-move-impact-title" class="sr-only">Resumen de lo que va a pasar</h3>
              <p v-if="changedSale" class="sale-move-changed-line" data-testid="sale-move-changed-sale">
                <StatusBadge label="Cambió" tone="warning" aria-prefix="Venta:" />
                <span>La venta cambió desde la vista previa anterior: revisa el resumen.</span>
              </p>
              <div v-if="expired" class="sale-move-notice" data-tone="warning" role="alert" data-testid="sale-move-expired">
                <UIcon name="i-lucide-clock-alert" class="size-4" aria-hidden="true" />
                <span>
                  <b>Esta vista previa ya venció</b>
                  Pasaron más de 15 minutos desde las {{ previewTime }}. Revisa de nuevo para ver el stock y las cajas de ahora; no se ha movido nada.
                </span>
              </div>
              <ul class="sale-move-impact" aria-label="Qué va a pasar">
                <li>
                  <UIcon name="i-lucide-arrow-left-right" class="size-4" aria-hidden="true" />
                  <span><b>{{ originShort }}:</b> la venta {{ preview.folio ?? folio }} queda «Movida a {{ targetShort }}» y {{ productWord }} a su stock.</span>
                </li>
                <li>
                  <UIcon name="i-lucide-arrow-left-right" class="size-4" aria-hidden="true" />
                  <span><b>{{ targetShort }}:</b> venta nueva {{ preview.nextFolio ?? '' }}, cobrada, con la fecha original{{ confirmedShort ? ` (${confirmedShort})` : '' }}, los mismos precios, descuentos y pagos.</span>
                </li>
                <li>
                  <UIcon name="i-lucide-arrow-left-right" class="size-4" aria-hidden="true" />
                  <span><b>Dinero:</b> {{ moneySummary(preview, { originName, tillName: chosenTill?.registerName ?? null }) }}</span>
                </li>
              </ul>
              <p class="sale-move-hint">
                Vista previa de las {{ previewTime }}. Si pasan 15 minutos o algo cambia, te pediremos revisar de nuevo antes de mover.
              </p>
            </section>

            <SaleMoveProducts
              :changed="changedProducts"
              :sale-id="saleId"
              :target-tenant-id="targetTenantId"
              :lines="preview.lines"
              :choices="choices.lines"
              :target-name="targetName"
              @choose="move.setLineChoice"
            />

            <SaleMoveCustomer
              :changed="changedCustomer"
              :customer="preview.customer"
              :choice="choices.customer"
              :origin-name="originName"
              :target-name="targetName"
              @choose="move.setCustomerChoice"
            />

            <SaleMoveMoney
              :changed="changedMoney"
              :preview="preview"
              :methods="choices.methods"
              :till-id="choices.tillId"
              :origin-name="originName"
              :rechecking="rechecking"
              @method="move.setMethodChoice"
              @till="move.setTill"
              @recheck="move.recheck()"
            />

            <!-- 5 · Folio y rastro -->
            <section class="sale-move-sec" aria-labelledby="sale-move-folio-title">
              <div class="sale-move-sech">
                <span class="sale-move-secnum" aria-hidden="true">5</span>
                <h3 id="sale-move-folio-title">Folio y rastro</h3>
              </div>
              <p class="sale-move-d">Ningún folio desaparece. Las dos ventas quedan ligadas y su historial dice quién, cuándo y por qué.</p>
              <ul class="sale-move-folios">
                <li>
                  <span class="sale-move-brtag" aria-hidden="true">{{ originShort.charAt(0) }}</span>
                  <span class="min-w-0">
                    <span class="sale-move-nm">{{ preview.folio ?? folio }} <span class="sr-only">en {{ originName }}</span></span>
                    <span class="sale-move-sub">{{ originName }} · cobrada → queda «Movida a {{ targetShort }}»</span>
                  </span>
                </li>
                <li>
                  <span class="sale-move-brtag" aria-hidden="true">{{ targetShort.charAt(0) }}</span>
                  <span class="min-w-0">
                    <span class="sale-move-nm">{{ preview.nextFolio ?? 'Folio nuevo' }} · nueva <span class="sr-only">en {{ targetName }}</span></span>
                    <span class="sale-move-sub">{{ targetName }} · cobrada{{ confirmedShort ? `, con fecha ${confirmedShort}` : '' }}</span>
                  </span>
                </li>
              </ul>
              <p class="sale-move-hint">
                Reportes: deja de contar como venta de {{ originShort }} y cuenta en {{ targetShort }} con su fecha original.
              </p>
            </section>
          </template>
        </template>
      </fieldset>
    </template>

    <template #footer>
      <div class="sale-move-foot" data-testid="sale-move-footer">
        <template v-if="view === 'ready'">
          <!-- Board 07 state 4: while moving, the panel says so and nothing else can be touched. -->
          <div v-if="busy" class="sale-move-notice" data-tone="info" role="status" data-testid="sale-move-moving">
            <UIcon name="i-lucide-loader-circle" class="size-4 motion-safe:animate-spin" aria-hidden="true" />
            <span v-if="phase === 'moving'">
              <b>Moviendo la venta a {{ targetName }}</b>
              Tarda unos segundos. No cierres esta pantalla; si se cierra, no se mueve dos veces.
            </span>
            <span v-else>
              <b>Revisando si la venta se movió…</b>
              Se perdió la respuesta; leemos la venta antes de decirte nada. No se vuelve a enviar.
            </span>
          </div>
          <!-- Board 04 states 11–17: above the buttons, focused, with what to do; nothing is resent. -->
          <div
            v-else-if="failure"
            ref="failureEl"
            tabindex="-1"
            class="sale-move-notice"
            :data-tone="failure.action === 'confirm' ? 'warning' : 'danger'"
            role="alert"
            data-testid="sale-move-failure"
          >
            <UIcon :name="failure.action === 'confirm' ? 'i-lucide-circle-help' : 'i-lucide-circle-alert'" class="size-4" aria-hidden="true" />
            <span>
              <b>{{ failure.title }}</b>
              {{ failure.text }}
            </span>
          </div>
          <div id="sale-move-summary" class="sale-move-sum" aria-live="polite">
            <span v-if="showPreview && pending.length > 0" class="sale-move-issue" data-tone="warning">
              <span class="sale-move-w">{{ pending.length }} por resolver</span>
              <span>{{ pending[0]!.label }}{{ blockingCount > 0 && !pending[0]!.blocking ? ` · ${blockingCount} necesita algo fuera de aquí` : '' }}</span>
              <button type="button" class="sale-move-link" :disabled="busy" @click="goTo(pending[0]!.anchor)">Resolver</button>
            </span>
            <span v-else-if="showPreview" class="sale-move-issue" data-tone="success">
              <span class="sale-move-w">Todo listo</span>
              <span class="sale-move-sum-detail">{{ preview?.lines.length }} productos · {{ formatCentsMXN(preview?.totals.totalCents ?? 0) }} · {{ targetTillWords }}</span>
            </span>
            <span id="sale-move-soon" class="sale-move-ft-note" :data-tone="expired ? 'warning' : undefined">
              <template v-if="expired">La vista previa venció: revisa de nuevo antes de mover.</template>
              <template v-else>Todo o nada: si algo falla, no cambia nada en ninguna sucursal.</template>
            </span>
          </div>
          <div class="sale-move-actions">
            <UButton color="neutral" variant="outline" class="min-h-11" :disabled="busy" data-testid="sale-move-cancel" @click="close">Cancelar</UButton>
            <UButton
              v-if="primaryMode === 'confirm'"
              class="hf-primary-control min-h-11"
              icon="i-lucide-search-check"
              :loading="busy"
              :disabled="busy"
              data-testid="sale-move-primary"
              @click="onPrimary"
            >
              Comprobar si se movió
            </UButton>
            <UButton
              v-else-if="primaryMode === 'recheck'"
              class="hf-primary-control min-h-11"
              icon="i-lucide-refresh-cw"
              :loading="rechecking"
              :disabled="busy"
              data-testid="sale-move-primary"
              aria-describedby="sale-move-soon"
              @click="onPrimary"
            >
              Revisar de nuevo
            </UButton>
            <UButton
              v-else
              class="hf-primary-control min-h-11"
              :disabled="!canMove"
              :loading="phase === 'moving' || phase === 'checking'"
              data-testid="sale-move-primary"
              aria-describedby="sale-move-soon sale-move-summary"
              @click="onPrimary"
            >
              {{ busy ? 'Moviendo…' : `Mover a ${targetName ?? 'otra sucursal'}` }}
            </UButton>
          </div>
        </template>
        <div v-else class="sale-move-actions">
          <UButton color="neutral" variant="outline" class="min-h-11" data-testid="sale-move-close" @click="close">Cerrar</UButton>
        </div>
      </div>
    </template>
  </USlideover>
</template>
