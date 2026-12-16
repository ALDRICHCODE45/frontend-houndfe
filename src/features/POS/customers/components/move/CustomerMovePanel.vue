<script setup lang="ts">
/**
 * ODD move-user-customer T4 (doc 80 §4; S5, S6, S11; boards 03, 05, 08): «Mover a otra sucursal» of a
 * customer, the same review panel as «Mover venta» (system.md «Review slideover with numbered
 * sections»), opened from the customer detail ⋮.
 *
 * - MOVE: 1 A dónde y por qué · ¿Ya existe en Norte? (nothing preselected) · Qué se copia ·
 *   Cotizaciones abiertas · Se queda en Centro · Qué va a pasar.
 * - USE_LINKED: the same without duplicates or copies; the quotations go to the linked record.
 * - COPY_AND_LINK (debt or store credit): says why it cannot move and offers the doc 76 copy as the
 *   single primary («Copiar a Norte y vincular»); the money stays where it is.
 * One click = one POST (useCustomerMoveCommit); a refusal stays in the panel in words, focused.
 */
import { computed, nextTick, ref, toRef, watch } from 'vue'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import EmptyState from '@/core/shared/components/EmptyState.vue'
import { HfRadioCards, type HfRadioCardItem } from '@/core/shared/components/selection'
import { branchShortName, MOVE_REASON_MAX } from '@/features/POS/sales/utils/saleMove.utils'
import { CustomerMoveBlockedError, CustomerMoveRequestError } from '../../api/customer-move.api'
import { useCustomerMove } from '../../composables/useCustomerMove'
import { useCustomerMoveCommit } from '../../composables/useCustomerMoveCommit'
import { buildCustomerMoveRequest, customerBlockerText, moneyStaysText, targetBlockerText } from '../../utils/customerMove.utils'
import CustomerMovePreviewSections from './CustomerMovePreviewSections.vue'
import '@/features/POS/sales/styles/sale-move.css'
import '../../styles/customer-move.css'

const props = defineProps<{
  open: boolean
  customerId: string
  customerName: string
  /** Header line («55 4821 0937 · cliente de Centro desde 3 nov»). */
  meta?: string
  /** Linked records of this customer (doc 76 /linked), to name the USE_LINKED one. */
  linkedBranches?: ReadonlyArray<{ tenantId: string; customerName: string }>
  portalClass?: string
}>()

export interface CustomerMoveDone {
  targetTenantId: string
  targetName: string | null
  toCustomerId: string | null
  quotationsMoved: number
  quotationsKept: number
  confirmedByRead: boolean
}

const emit = defineEmits<{
  'update:open': [open: boolean]
  moved: [done: CustomerMoveDone]
  /** COPY_AND_LINK: open the doc 76 copy for this destination. */
  copy: [targetTenantId: string]
}>()

const auth = useAuthStore()
const move = useCustomerMove(toRef(props, 'customerId'), toRef(props, 'open'))
const { eligibilityQuery, previewQuery, eligibility, copyMode, customerBlockers, targets, choosableTargets, target, targetTenantId, mode, preview, receivedAt, expired, reason, reasonInfo, duplicate, pending } = move

const originName = computed(
  () => (auth.memberships as Array<{ id: string; name: string }> | undefined)?.find((tenant) => tenant.id === auth.currentTenantId)?.name ?? null,
)
const targetName = computed(() => target.value?.name ?? null)
const originShort = computed(() => branchShortName(originName.value))
const targetShort = computed(() => branchShortName(targetName.value))
const linkedName = computed(() => props.linkedBranches?.find((row) => row.tenantId === targetTenantId.value)?.customerName ?? null)

type View = 'loading' | 'eligibility-error' | 'customer-blocked' | 'no-target' | 'ready'
const view = computed<View>(() => {
  if (eligibilityQuery.isError.value && !eligibilityQuery.data.value) return 'eligibility-error'
  if (!eligibility.value) return 'loading'
  if (customerBlockers.value.length > 0) return 'customer-blocked'
  if (choosableTargets.value.length === 0) return 'no-target'
  return 'ready'
})

const targetItems = computed<HfRadioCardItem[]>(() =>
  targets.value.map((item) => {
    const ok = move.choosable(item)
    return {
      value: item.tenantId,
      label: item.name ?? 'Sucursal',
      description: ok
        ? copyMode.value
          ? `Se crea una copia vinculada en ${item.name ?? 'esa sucursal'}`
          : item.linkedCustomerId || item.mode === 'USE_LINKED'
            ? 'Ya tiene su ficha vinculada aquí'
            : 'Tienes «Mover clientes a otra sucursal» aquí'
        : targetBlockerText(item.blockers, item.name),
      disabled: !ok,
    }
  }),
)

const previewBlocked = computed(() =>
  previewQuery.isError.value && previewQuery.error.value instanceof CustomerMoveBlockedError ? previewQuery.error.value : null,
)
const previewFailed = computed(() => previewQuery.isError.value && !previewBlocked.value)
const previewLoading = computed(() => move.previewEnabled.value && (previewQuery.isPending.value || previewQuery.isFetching.value) && !previewQuery.isError.value)
const showPreview = computed(() => !!preview.value && !previewQuery.isError.value && !previewQuery.isFetching.value)
const rechecking = computed(() => eligibilityQuery.isFetching.value || previewQuery.isFetching.value)

function requestFailedText(error: unknown, subject: string): string {
  if (error instanceof CustomerMoveRequestError) {
    if (error.status === 404) return 'Este cliente ya no está en esta sucursal. No se cambió nada.'
    if (error.status === 403) return `No tienes permiso para revisar ${subject}. Pídelo a quien administra los permisos.`
    if (error.status === null) return 'Revisa tu conexión e intenta de nuevo. No se cambió nada.'
  }
  return 'Intenta de nuevo en un momento. No se cambió nada.'
}

const previewTime = computed(() =>
  receivedAt.value === null
    ? ''
    : new Intl.DateTimeFormat('es-MX', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'America/Mexico_City' }).format(receivedAt.value),
)

const movingQuotes = computed(() => preview.value?.quotations.filter((quote) => quote.movable) ?? [])
const salesStay = computed(() => preview.value?.staysInOrigin.sales ?? 0)
const targetImpact = computed(() => {
  const quotes = movingQuotes.value
  const quotesText =
    quotes.length === 0 ? '' : quotes.length === 1 ? ` y con la cotización ${quotes[0]!.folio ?? ''} bajo un folio de ${targetShort.value}` : ` y con ${quotes.length} cotizaciones bajo folios de ${targetShort.value}`
  if (mode.value === 'USE_LINKED') return `se usa su ficha vinculada${linkedName.value ? ` «${linkedName.value}»` : ''}${quotesText}; no se crea nada.`
  if (duplicate.value?.action === 'LINK_EXISTING') {
    const match = preview.value?.targetMatches.find((item) => item.customerId === (duplicate.value as { customerId: string }).customerId)
    return `se vincula con «${match?.name ?? 'el cliente que elegiste'}»${quotesText}; no se copia nada.`
  }
  return `el cliente queda vinculado con el de ${originShort.value}${quotesText}.`
})

// ── The move itself ───────────────────────────────────────────────────────────────────────────────
const commit = useCustomerMoveCommit(toRef(props, 'customerId'))
const { phase, failure } = commit
const busy = computed(() => phase.value === 'moving' || phase.value === 'checking')
const ctx = () => ({ originName: originName.value, targetName: targetName.value, customerName: props.customerName })
const primaryMode = computed<'copy' | 'confirm' | 'recheck' | 'move'>(() => {
  if (copyMode.value) return 'copy'
  if (phase.value === 'unknown') return 'confirm'
  if (expired.value || failure.value?.action === 'recheck') return 'recheck'
  return 'move'
})
const canMove = computed(
  () => showPreview.value && pending.value.length === 0 && !busy.value && failure.value?.blocksMove !== true && !!targetTenantId.value,
)
const failureEl = ref<HTMLElement | null>(null)
const duplicatePending = computed(() => pending.value.some((item) => item.anchor === 'duplicate'))

async function onPrimary() {
  if (primaryMode.value === 'copy') {
    if (targetTenantId.value) emit('copy', targetTenantId.value)
    return
  }
  if (primaryMode.value === 'confirm') return commit.confirm(ctx())
  if (primaryMode.value === 'recheck') {
    commit.clearFailure()
    return move.recheck()
  }
  if (!canMove.value || !preview.value || !targetTenantId.value) return
  await commit.submit(buildCustomerMoveRequest(preview.value, mode.value, duplicate.value, reason.value, targetTenantId.value), ctx())
}

watch(failure, async (value) => {
  if (!value) return
  await nextTick()
  if (value.action === 'focus' && value.focus) return goTo(value.focus)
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

function onOpenChange(value: boolean) {
  if (!value && busy.value) return
  emit('update:open', value)
}

async function goTo(anchor: 'reason' | 'duplicate') {
  await nextTick()
  const element = document.getElementById(anchor === 'reason' ? 'customer-move-reason' : 'customer-move-duplicate')
  if (!element) return
  element.scrollIntoView?.({ block: 'center' })
  const focusable = element.matches('textarea') ? element : element.querySelector<HTMLElement>('[role="radio"][tabindex="0"], [role="radio"]')
  focusable?.focus()
}
</script>

<template>
  <USlideover
    :open="open"
    side="right"
    inset
    title="Mover a otra sucursal"
    :description="[customerName, meta].filter(Boolean).join(' · ')"
    :close="busy ? false : { 'aria-label': 'Cerrar sin mover', class: 'min-h-11 min-w-11 justify-center' }"
    :dismissible="!busy"
    :ui="{ content: ['hf-theme hf-ui hf-form-overlay w-full sm:max-w-3xl', portalClass].filter(Boolean).join(' '), body: 'bg-[var(--hf-surface)]' }"
    @update:open="onOpenChange"
  >
    <template #body>
      <fieldset class="sale-move" data-testid="customer-move-panel" :disabled="busy" :aria-busy="busy ? 'true' : undefined">
        <div v-if="view === 'loading'" class="sale-move-sec" aria-busy="true">
          <p class="sale-move-hint" role="status">Revisando a qué sucursales puedes moverlo…</p>
          <div class="sale-move-sk"><USkeleton v-for="index in 3" :key="index" class="h-14 w-full rounded-xl" /></div>
        </div>

        <div v-else-if="view === 'eligibility-error'" class="sale-move-sec">
          <EmptyState
            kind="error"
            :title="`No pudimos revisar a ${customerName}`"
            :description="requestFailedText(eligibilityQuery.error.value, 'si este cliente se puede mover')"
            action-label="Reintentar"
            :action-loading="eligibilityQuery.isFetching.value"
            @action="eligibilityQuery.refetch()"
          />
        </div>

        <div v-else-if="view === 'customer-blocked'" class="sale-move-sec" data-testid="customer-move-blocked">
          <div class="sale-move-notice" data-tone="danger" role="status">
            <UIcon name="i-lucide-ban" class="size-4" aria-hidden="true" />
            <span><b>Este cliente no se puede mover</b> No se cambió nada.</span>
          </div>
          <ul class="sale-move-blockers" aria-label="Motivos">
            <li v-for="blocker in customerBlockers" :key="blocker.code">
              <UIcon name="i-lucide-circle-x" class="size-5" aria-hidden="true" />
              <div><p>{{ customerBlockerText(blocker, { originName }) }}</p></div>
            </li>
          </ul>
        </div>

        <div v-else-if="view === 'no-target'" class="sale-move-sec" data-testid="customer-move-no-target">
          <div class="sale-move-notice" data-tone="warning" role="status">
            <UIcon name="i-lucide-triangle-alert" class="size-4" aria-hidden="true" />
            <span>
              <b>No hay una sucursal a la que puedas moverlo</b>
              {{ targets.length > 0 ? 'Cada una dice por qué.' : '' }} Mover un cliente pide el permiso «Mover clientes a otra sucursal» aquí y en la otra sucursal.
            </span>
          </div>
          <HfRadioCards v-if="targetItems.length > 0" :items="targetItems" :model-value="null" label="Sucursal destino" selected-label="" />
        </div>

        <template v-else>
          <!-- COPY_AND_LINK (board 05 caso 2): the money stays; the safe way out is the primary. -->
          <div v-if="copyMode && eligibility" class="sale-move-sec" data-testid="customer-move-money">
            <div class="sale-move-notice" data-tone="warning" role="status">
              <UIcon name="i-lucide-wallet" class="size-4" aria-hidden="true" />
              <span>
                <b>No se puede mover: tiene dinero en {{ originShort }}</b>
                {{ moneyStaysText(eligibility.money) }}. El dinero no cambia de sucursal, así que {{ customerName }} se queda en {{ originShort }}.
                Lo que sí puedes hacer es copiarlo a {{ targetShort }} y vincular las dos fichas.
              </span>
            </div>
          </div>

          <section class="sale-move-sec" aria-labelledby="customer-move-where-title">
            <div class="sale-move-sech">
              <span class="sale-move-secnum" aria-hidden="true">1</span>
              <h3 id="customer-move-where-title">{{ copyMode ? 'A dónde copiarlo' : 'A dónde y por qué' }}</h3>
            </div>
            <HfRadioCards :items="targetItems" :model-value="targetTenantId" label="Sucursal destino" selected-label="" @update:model-value="move.chooseTarget" />
            <div v-if="!copyMode" class="flex flex-col gap-1.5">
              <div class="sale-move-label-row">
                <label class="sale-move-label" for="customer-move-reason">Motivo <small>(obligatorio)</small></label>
                <span class="sale-move-counter" aria-live="polite">{{ reasonInfo.counter }}</span>
              </div>
              <textarea
                id="customer-move-reason"
                v-model="reason"
                class="sale-move-textarea"
                :maxlength="MOVE_REASON_MAX"
                rows="3"
                required
                aria-required="true"
                aria-describedby="customer-move-reason-hint"
                placeholder="Por qué se mueve, por ejemplo: se registró en Centro por error"
              />
              <p id="customer-move-reason-hint" class="sale-move-hint">De 3 a 500 caracteres. Queda en el historial de las dos fichas, con tu nombre y la fecha.</p>
            </div>
          </section>

          <template v-if="copyMode">
            <section v-if="targetTenantId" class="sale-move-sec" aria-labelledby="customer-move-copy-impact">
              <h3 id="customer-move-copy-impact" class="sr-only">Qué va a pasar</h3>
              <ul class="sale-move-impact" aria-label="Qué va a pasar">
                <li><UIcon name="i-lucide-shield-check" class="size-4" aria-hidden="true" /><span><b>{{ originShort }}:</b> nada cambia. {{ customerName }} sigue activo, con su dinero, sus ventas y sus cotizaciones.</span></li>
                <li><UIcon name="i-lucide-arrow-left-right" class="size-4" aria-hidden="true" /><span><b>{{ targetShort }}:</b> ficha nueva vinculada, «Mismo cliente que en {{ originName ?? 'esta sucursal' }}», sin deuda ni saldo.</span></li>
              </ul>
            </section>
            <section v-else class="sale-move-sec"><p class="sale-move-hint" role="status">Elige la sucursal para copiarlo.</p></section>
          </template>

          <section v-else-if="!targetTenantId" class="sale-move-sec">
            <p class="sale-move-hint" role="status">Elige la sucursal destino para ver qué pasaría.</p>
          </section>

          <section v-else-if="previewLoading" class="sale-move-sec" aria-busy="true">
            <p class="sale-move-hint" role="status">Revisando qué pasaría en {{ targetName }}…</p>
            <div class="sale-move-sk"><USkeleton v-for="index in 4" :key="index" class="h-12 w-full rounded-xl" /></div>
          </section>

          <section v-else-if="previewBlocked" class="sale-move-sec" data-testid="customer-move-preview-blocked">
            <div class="sale-move-notice" data-tone="danger" role="status">
              <UIcon name="i-lucide-ban" class="size-4" aria-hidden="true" />
              <span><b>No se puede mover a {{ targetName }}</b> Revisa los motivos; no se cambió nada.</span>
            </div>
            <ul class="sale-move-blockers" aria-label="Motivos">
              <li v-for="blocker in previewBlocked.blockers" :key="blocker.code">
                <UIcon name="i-lucide-circle-x" class="size-5" aria-hidden="true" />
                <div><p>{{ customerBlockerText(blocker, { originName }) }}</p></div>
              </li>
            </ul>
            <div class="sale-move-notice-actions">
              <UButton color="neutral" variant="outline" icon="i-lucide-refresh-cw" class="min-h-11" :loading="rechecking" @click="move.recheck()">Revisar de nuevo</UButton>
            </div>
          </section>

          <section v-else-if="previewFailed" class="sale-move-sec" data-testid="customer-move-retry">
            <EmptyState
              kind="error"
              :title="`No pudimos revisar qué pasaría en ${targetName ?? 'esa sucursal'}`"
              :description="requestFailedText(previewQuery.error.value, 'este cliente en esa sucursal')"
              action-label="Reintentar"
              :action-loading="rechecking"
              @action="move.recheck()"
            />
          </section>

          <template v-else-if="showPreview && preview">
            <CustomerMovePreviewSections
              :preview="preview"
              :mode="mode"
              :duplicate="duplicate"
              :customer-name="customerName"
              :origin-name="originName"
              :target-name="targetName"
              :linked-name="linkedName"
              :start="2"
              @duplicate="move.chooseDuplicate"
            />
            <section class="sale-move-sec" aria-labelledby="customer-move-impact-title">
              <h3 id="customer-move-impact-title" class="sale-move-label">Qué va a pasar</h3>
              <div v-if="expired" class="sale-move-notice" data-tone="warning" role="alert" data-testid="customer-move-expired">
                <UIcon name="i-lucide-clock-alert" class="size-4" aria-hidden="true" />
                <span>
                  <b>Esta vista previa ya venció</b>
                  Pasaron más de 10 minutos desde las {{ previewTime }}. Revisa de nuevo para ver su deuda, su saldo y sus cotizaciones de ahora; no se ha movido nada.
                </span>
              </div>
              <ul class="sale-move-impact" aria-label="Qué va a pasar">
                <li><UIcon name="i-lucide-archive" class="size-4" aria-hidden="true" /><span><b>{{ originShort }}:</b> {{ customerName }} queda archivado como «Movido a {{ targetShort }}»; ya no se le puede vender aquí. {{ salesStay === 0 ? 'No tiene ventas aquí.' : salesStay === 1 ? 'Su venta sigue aquí.' : `Sus ${salesStay} ventas siguen aquí.` }}</span></li>
                <li><UIcon name="i-lucide-arrow-left-right" class="size-4" aria-hidden="true" /><span><b>{{ targetShort }}:</b> {{ targetImpact }}</span></li>
                <li><UIcon name="i-lucide-bell" class="size-4" aria-hidden="true" /><span>Se avisa a quienes tienen «Mover clientes a otra sucursal» en las dos sucursales.</span></li>
              </ul>
              <p class="sale-move-hint">Vista previa de las {{ previewTime }}. Si pasan 10 minutos o cambia su deuda o su saldo, te pediremos revisar de nuevo.</p>
            </section>
          </template>
        </template>
      </fieldset>
    </template>

    <template #footer>
      <div class="sale-move-foot" data-testid="customer-move-footer">
        <template v-if="view === 'ready'">
          <div v-if="busy" class="sale-move-notice" data-tone="info" role="status" data-testid="customer-move-moving">
            <UIcon name="i-lucide-loader-circle" class="size-4 motion-safe:animate-spin" aria-hidden="true" />
            <span v-if="phase === 'moving'"><b>Moviendo a {{ customerName }} a {{ targetName }}</b> Tarda unos segundos. No cierres esta pantalla; si se cierra, no se mueve dos veces.</span>
            <span v-else><b>Revisando si el cliente se movió…</b> Se perdió la respuesta; leemos el cliente antes de decirte nada. No se vuelve a enviar.</span>
          </div>
          <div
            v-else-if="failure"
            ref="failureEl"
            tabindex="-1"
            class="sale-move-notice"
            :data-tone="failure.action === 'confirm' ? 'warning' : 'danger'"
            role="alert"
            data-testid="customer-move-failure"
          >
            <UIcon :name="failure.action === 'confirm' ? 'i-lucide-circle-help' : 'i-lucide-circle-alert'" class="size-4" aria-hidden="true" />
            <span><b>{{ failure.title }}</b> {{ failure.text }}</span>
          </div>
          <div id="customer-move-summary" class="sale-move-sum" aria-live="polite">
            <span v-if="!copyMode && showPreview && pending.length > 0" class="sale-move-issue" data-tone="warning">
              <span class="sale-move-w">{{ pending.length === 1 ? 'Falta 1 decisión' : `Faltan ${pending.length} decisiones` }}</span>
              <span>{{ pending[0]!.label }}</span>
              <button type="button" class="sale-move-link" :disabled="busy" @click="goTo(pending[0]!.anchor)">Resolver</button>
            </span>
            <span v-else-if="!copyMode && showPreview" class="sale-move-issue" data-tone="success"><span class="sale-move-w">Todo listo</span></span>
            <span id="customer-move-note" class="sale-move-ft-note" :data-tone="expired ? 'warning' : undefined">
              <template v-if="copyMode">El dinero se queda en {{ originShort }}.</template>
              <template v-else-if="expired">La vista previa venció: revisa de nuevo antes de mover.</template>
              <template v-else>Todo o nada: si algo falla, no cambia nada en ninguna sucursal.</template>
            </span>
          </div>
          <div class="sale-move-actions">
            <UButton color="neutral" variant="outline" class="min-h-11" :disabled="busy" data-testid="customer-move-cancel" @click="emit('update:open', false)">Cancelar</UButton>
            <UButton
              class="hf-primary-control min-h-11"
              :icon="primaryMode === 'copy' ? 'i-lucide-copy' : primaryMode === 'recheck' ? 'i-lucide-refresh-cw' : primaryMode === 'confirm' ? 'i-lucide-search-check' : undefined"
              :disabled="primaryMode === 'move' ? !canMove : primaryMode === 'copy' ? !targetTenantId : busy"
              :loading="busy || (primaryMode === 'recheck' && rechecking)"
              data-testid="customer-move-primary"
              :aria-describedby="duplicatePending ? 'customer-move-note customer-move-summary customer-move-duplicate-hint' : 'customer-move-note customer-move-summary'"
              @click="onPrimary"
            >
              <template v-if="primaryMode === 'copy'">Copiar a {{ targetShort }} y vincular</template>
              <template v-else-if="primaryMode === 'confirm'">Comprobar si se movió</template>
              <template v-else-if="primaryMode === 'recheck'">Revisar de nuevo</template>
              <template v-else>{{ busy ? 'Moviendo…' : `Mover a ${targetName ?? 'otra sucursal'}` }}</template>
            </UButton>
          </div>
        </template>
        <div v-else class="sale-move-actions">
          <UButton color="neutral" variant="outline" class="min-h-11" data-testid="customer-move-close" @click="emit('update:open', false)">Cerrar</UButton>
        </div>
      </div>
    </template>
  </USlideover>
</template>
