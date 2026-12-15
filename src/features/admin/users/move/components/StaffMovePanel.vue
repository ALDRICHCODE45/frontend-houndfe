<script setup lang="ts">
/**
 * ODD move-user-customer T3 (S2–S4, S6, S7, S11; doc 80 §3; chosen board 01-a, states 03, 04, 08):
 * «Mover a otra sucursal», one review panel opened from the ⋮ of a row in Usuarios.
 *
 * 1 A dónde y por qué (destination, «Sale de Centro» / «Se queda en las dos», reason) ·
 * 2 Qué puede hacer en Norte (roles by hand, nothing preselected) · 3 Trabajo pendiente ·
 * 4 Qué va a pasar. Person blockers replace the review with every reason in words; the primary
 * becomes «Revisar de nuevo». The preview expires at `expiresAt`. One click = one POST; a refusal
 * stays in the panel, focused, «No se movió nada»; a 409 CONFLICT marks «Cambió» on its sections.
 */
import { computed, nextTick, ref, toRef, watch } from 'vue'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import EmptyState from '@/core/shared/components/EmptyState.vue'
import StatusBadge from '@/core/shared/components/StatusBadge.vue'
import { HfRadioCards, HfSelectableRows, type HfRadioCardItem, type HfSelectableRowItem } from '@/core/shared/components/selection'
import { StaffMoveBlockedError, StaffMoveRequestError } from '../api/staffMove.api'
import { useStaffMove } from '../composables/useStaffMove'
import { useStaffMoveCommit, type StaffMoveOutcome } from '../composables/useStaffMoveCommit'
import type { StaffWorkKind } from '../interfaces/staff-move.types'
import {
  buildStaffMoveRequest,
  joinWords,
  shortBranch,
  STAFF_MOVE_PERMISSION,
  STAFF_REASON_MAX,
  staffMovePending,
  targetBlockerReason,
  workGroupStatus,
  type StaffMoveContext,
} from '../utils/staffMove.utils'
import StaffMoveBlockers from './StaffMoveBlockers.vue'
import StaffMoveWork from './StaffMoveWork.vue'
import '../styles/staff-move.css'

const UNGRANTABLE_HINT = 'Los roles con permisos que tú no tienes aparecen desactivados: no puedes otorgar permisos que tú no tienes.'

const props = defineProps<{
  open: boolean
  user: { id: string; name: string; email: string; roles: Array<{ id: string; name: string }> } | null
  portalClass?: string
}>()

export interface StaffMoveDone extends StaffMoveOutcome {
  personName: string
  targetName: string | null
  originName: string | null
}

const emit = defineEmits<{ 'update:open': [open: boolean]; moved: [done: StaffMoveDone] }>()

const auth = useAuthStore()
const userId = computed(() => props.user?.id ?? '')
const move = useStaffMove(userId, toRef(props, 'open'))
const { eligibilityQuery, previewQuery, personBlockers, targets, movableTargets, target, targetTenantId, keepOrigin, preview, receivedAt, expired, reason, reasonInfo, choices } = move

const originName = computed(
  () => (auth.memberships as Array<{ id: string; name: string }> | undefined)?.find((tenant) => tenant.id === auth.currentTenantId)?.name ?? null,
)
const personName = computed(() => move.eligibility.value?.user?.name ?? props.user?.name ?? 'esta persona')
const firstName = computed(() => personName.value.split(/\s+/)[0]!)
const targetName = computed(() => target.value?.name ?? null)
const origin = computed(() => shortBranch(originName.value))
const destination = computed(() => shortBranch(targetName.value))
const ctx = computed<StaffMoveContext>(() => ({ personName: personName.value, originName: originName.value, targetName: targetName.value }))
const originRoles = computed(() => (move.eligibility.value?.originRoles.length ? move.eligibility.value.originRoles : (props.user?.roles ?? [])).map((role) => role.name))

const meta = computed(() => [personName.value, props.user?.email, originName.value ? `en ${originName.value}` : null].filter(Boolean).join(' · '))

type View = 'loading' | 'eligibility-error' | 'person-blocked' | 'no-target' | 'ready'
const view = computed<View>(() => {
  if (eligibilityQuery.isError.value && !eligibilityQuery.data.value) return 'eligibility-error'
  if (!eligibilityQuery.data.value) return 'loading'
  if (personBlockers.value.length > 0) return 'person-blocked'
  if (movableTargets.value.length === 0) return 'no-target'
  return 'ready'
})

const targetItems = computed<HfRadioCardItem[]>(() =>
  targets.value.map((item) => ({
    value: item.tenantId,
    label: item.name ?? 'Sucursal',
    description: !item.canMoveHere
      ? targetBlockerReason(item.blockers, item.name)
      : item.isMemberAlready
        ? `Ya está en ${shortBranch(item.name)}: los roles que elijas reemplazan los de allá.`
        : `Tienes «${STAFF_MOVE_PERMISSION}» aquí.`,
    disabled: !item.canMoveHere,
  })),
)

const rolesWords = computed(() => (originRoles.value.length ? joinWords(originRoles.value) : 'sus roles'))
const originItems = computed<HfRadioCardItem[]>(() => [
  {
    value: 'leave',
    label: `Sale de ${origin.value}`,
    description: `Para corregir un error: deja de entrar a ${origin.value} y pierde sus roles de aquí (${rolesWords.value}).`,
  },
  {
    value: 'stay',
    label: 'Se queda en las dos',
    description: `Sigue en ${origin.value} con ${rolesWords.value}, y además entra a ${destination.value}.`,
  },
])

const roleItems = computed<HfSelectableRowItem[]>(() =>
  (preview.value?.targetRoles ?? []).map((role) => ({
    value: role.id,
    label: role.name,
    description: role.grantable ? undefined : `Tiene permisos que tú no tienes en ${destination.value}: no puedes darlo.`,
    disabled: !role.grantable,
  })),
)
const hasUngrantable = computed(() => (preview.value?.targetRoles ?? []).some((role) => !role.grantable))
const currentTargetRoleNames = computed(() =>
  (preview.value?.currentTargetRoleIds ?? []).map((id) => preview.value?.targetRoles.find((role) => role.id === id)?.name).filter((name): name is string => !!name),
)
const chosenRoleNames = computed(() =>
  choices.value.roleIds.map((id) => preview.value?.targetRoles.find((role) => role.id === id)?.name).filter((name): name is string => !!name),
)

const previewBlocked = computed(() => (previewQuery.isError.value && previewQuery.error.value instanceof StaffMoveBlockedError ? previewQuery.error.value : null))
const previewFailed = computed(() => previewQuery.isError.value && !previewBlocked.value)
const previewLoading = computed(() => move.previewEnabled.value && (previewQuery.isPending.value || previewQuery.isFetching.value) && !previewQuery.isError.value)
const showPreview = computed(() => !!preview.value && !previewQuery.isError.value && !previewQuery.isFetching.value)
const rechecking = computed(() => eligibilityQuery.isFetching.value || previewQuery.isFetching.value)

function failedText(error: unknown): string {
  if (error instanceof StaffMoveRequestError) {
    if (error.status === 403) return 'No tienes permiso para revisar este movimiento. Pídelo a quien administra los roles.'
    // A 404 with a domain code is the person; a bare 404 is a server without this feature yet.
    if (error.status === 404 && error.code) return `${personName.value} ya no está en ${origin.value}. Actualiza la lista de Usuarios.`
    if (error.status === 404) return 'Mover empleados todavía no está disponible en el servidor. No se cambió nada.'
    if (error.status === null) return 'Revisa tu conexión e intenta de nuevo. No se cambió nada.'
  }
  return 'Intenta de nuevo en un momento. No se cambió nada.'
}

const previewTime = computed(() =>
  receivedAt.value === null
    ? ''
    : new Intl.DateTimeFormat('es-MX', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'America/Mexico_City' }).format(receivedAt.value),
)

const pending = computed(() => (preview.value ? staffMovePending(preview.value, choices.value, reasonInfo.value, ctx.value) : []))

const workTotals = computed(() => {
  const totals = { reassigned: 0, kept: 0 }
  for (const group of preview.value?.openWork ?? []) {
    const status = workGroupStatus(group, choices.value, keepOrigin.value)
    totals.reassigned += status.reassigned
    totals.kept += status.kept
  }
  return totals
})
const workSentence = computed(() => {
  const { reassigned, kept } = workTotals.value
  if (reassigned + kept === 0) return `no tiene trabajo pendiente en ${origin.value}.`
  const parts = [
    reassigned ? `${reassigned} ${reassigned === 1 ? 'pendiente se reasigna' : 'pendientes se reasignan'}` : null,
    kept ? `${kept} ${kept === 1 ? 'se queda' : 'se quedan'} a su nombre` : null,
  ].filter((part): part is string => !!part)
  return `${joinWords(parts)}.`
})

// ── The move itself ──────────────────────────────────────────────────────────────────────────────
const commit = useStaffMoveCommit(userId)
const { phase, failure } = commit
const busy = computed(() => phase.value === 'moving' || phase.value === 'checking')
const primaryMode = computed<'recheck' | 'confirm' | 'move'>(() => {
  if (phase.value === 'unknown') return 'confirm'
  if (expired.value || failure.value?.action === 'recheck') return 'recheck'
  return 'move'
})
const canMove = computed(
  () => showPreview.value && !!preview.value && pending.value.length === 0 && !busy.value && !failure.value?.blocksMove && !!targetTenantId.value,
)
const changedParts = computed(() => new Set(commit.changed.value))
const flagged = computed<{ kind: StaffWorkKind | null; text: string | null }>(() => {
  const focus = failure.value?.focus ?? ''
  return focus.startsWith('work-') ? { kind: focus.slice(5) as StaffWorkKind, text: failure.value?.text ?? null } : { kind: null, text: null }
})

const failureEl = ref<HTMLElement | null>(null)

async function onMove() {
  if (!canMove.value || !preview.value || !targetTenantId.value) return
  await commit.submit(buildStaffMoveRequest(preview.value, choices.value, reason.value, targetTenantId.value), ctx.value, preview.value)
}

async function onRecheck() {
  commit.clearFailure()
  await move.recheck()
}

async function onPrimary() {
  if (primaryMode.value === 'confirm') return commit.confirm(ctx.value, preview.value)
  if (primaryMode.value === 'recheck') return onRecheck()
  return onMove()
}

watch(failure, async (value) => {
  if (!value) return
  await nextTick()
  if (value.action === 'focus' && value.focus) {
    await goTo(value.focus)
    return
  }
  failureEl.value?.focus()
})

watch(phase, (value) => {
  const done = commit.outcome.value
  if (value !== 'done' || !done) return
  emit('moved', { ...done, personName: personName.value, targetName: targetName.value, originName: originName.value })
  emit('update:open', false)
})

watch(
  () => props.open,
  (isOpen) => {
    if (!isOpen) commit.reset()
  },
)

function close() {
  if (!busy.value) emit('update:open', false)
}

function onOpenChange(value: boolean) {
  if (!value && busy.value) return
  emit('update:open', value)
}

async function goTo(anchor: string) {
  await nextTick()
  const element = document.getElementById(anchor === 'reason' ? 'staff-move-reason' : `staff-move-${anchor}`)
  if (!element) return
  element.scrollIntoView?.({ block: 'center' })
  const focusable = element.matches('textarea, [aria-haspopup="listbox"], button, [tabindex]')
    ? element
    : element.querySelector<HTMLElement>('[aria-haspopup="listbox"]:not([disabled]), [role="option"][tabindex="0"], textarea, button:not([disabled]), [tabindex="0"]')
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
    title="Mover a otra sucursal"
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
      <fieldset class="staff-move" data-testid="staff-move-panel" :disabled="busy" :aria-busy="busy ? 'true' : undefined">
        <div v-if="view === 'loading'" class="staff-move-sec" aria-busy="true">
          <p class="staff-move-hint" role="status">Revisando a {{ personName }}…</p>
          <div class="staff-move-sk">
            <USkeleton v-for="index in 3" :key="index" class="h-14 w-full rounded-xl" />
          </div>
        </div>

        <div v-else-if="view === 'eligibility-error'" class="staff-move-sec">
          <EmptyState
            kind="error"
            :title="`No pudimos revisar a ${personName}`"
            :description="failedText(eligibilityQuery.error.value)"
            action-label="Reintentar"
            :action-loading="eligibilityQuery.isFetching.value"
            @action="eligibilityQuery.refetch()"
          />
        </div>

        <div v-else-if="view === 'person-blocked'" class="staff-move-sec" data-testid="staff-move-person-blocked">
          <div class="staff-move-notice" data-tone="danger" role="status">
            <UIcon name="i-lucide-ban" class="size-4" aria-hidden="true" />
            <span>
              <b>Todavía no se puede mover a {{ firstName }}</b>
              Resuelve esto en {{ origin }} y vuelve a revisar. No se cambió nada.
            </span>
          </div>
          <StaffMoveBlockers :blockers="personBlockers" :ctx="ctx" />
          <template v-if="targetItems.length > 0">
            <h3 class="staff-move-label">A dónde</h3>
            <HfRadioCards :items="targetItems.map((item) => ({ ...item, disabled: true }))" :model-value="null" label="Sucursal destino" selected-label="" />
            <p class="staff-move-hint">Cuando no haya bloqueos, aquí verás qué puede hacer en la otra sucursal y quién se queda con su trabajo pendiente.</p>
          </template>
        </div>

        <div v-else-if="view === 'no-target'" class="staff-move-sec" data-testid="staff-move-no-target">
          <EmptyState
            kind="empty"
            title="No hay a dónde moverlo"
            :description="`Necesitas «${STAFF_MOVE_PERMISSION}» en otra sucursal donde seas miembro. Pídelo a quien administra los roles.`"
          />
          <HfRadioCards v-if="targetItems.length > 0" :items="targetItems" :model-value="null" label="Sucursal destino" selected-label="" />
        </div>

        <template v-else>
          <!-- 1 · A dónde y por qué -->
          <section class="staff-move-sec" aria-labelledby="staff-move-where-title">
            <div class="staff-move-sech">
              <span class="staff-move-secnum" aria-hidden="true">1</span>
              <h3 id="staff-move-where-title">A dónde y por qué</h3>
              <StatusBadge v-if="changedParts.has('blockers')" label="Cambió" tone="warning" aria-prefix="Bloqueos:" />
            </div>
            <HfRadioCards :items="targetItems" :model-value="targetTenantId" label="Sucursal destino" selected-label="" @update:model-value="move.chooseTarget" />

            <template v-if="targetTenantId">
              <span id="staff-move-origin-label" class="staff-move-label">Qué pasa con {{ originName }}</span>
              <HfRadioCards
                :items="originItems"
                :model-value="keepOrigin ? 'stay' : 'leave'"
                labelledby="staff-move-origin-label"
                selected-label=""
                data-testid="staff-move-origin"
                @update:model-value="keepOrigin = $event === 'stay'"
              />
            </template>

            <div class="flex flex-col gap-1.5">
              <div class="staff-move-label-row">
                <label class="staff-move-label" for="staff-move-reason">Motivo <small>(obligatorio)</small></label>
                <span class="staff-move-counter" aria-live="polite">{{ reasonInfo.counter }}</span>
              </div>
              <textarea
                id="staff-move-reason"
                class="staff-move-textarea"
                :value="reason"
                :maxlength="STAFF_REASON_MAX"
                rows="3"
                required
                aria-required="true"
                aria-describedby="staff-move-reason-hint"
                placeholder="Por qué se mueve, por ejemplo: lo dimos de alta en Centro por error"
                @input="onReasonInput"
              />
              <p id="staff-move-reason-hint" class="staff-move-hint">
                Entre 3 y 500 caracteres. Queda en el historial de Usuarios de las dos sucursales, con tu nombre y la fecha.
              </p>
            </div>
          </section>

          <section v-if="!targetTenantId" class="staff-move-sec">
            <p class="staff-move-hint" role="status">Elige la sucursal destino para ver qué pasaría.</p>
          </section>

          <section v-else-if="previewLoading" class="staff-move-sec" aria-busy="true">
            <p class="staff-move-hint" role="status">Revisando roles y trabajo pendiente en {{ destination }}…</p>
            <div class="staff-move-sk">
              <USkeleton v-for="index in 4" :key="index" class="h-12 w-full rounded-xl" />
            </div>
          </section>

          <section v-else-if="previewBlocked" class="staff-move-sec" data-testid="staff-move-preview-blocked">
            <div class="staff-move-notice" data-tone="danger" role="status">
              <UIcon name="i-lucide-ban" class="size-4" aria-hidden="true" />
              <span>
                <b>No se puede mover a {{ destination }} ahora</b>
                Revisa los motivos; no se cambió nada.
              </span>
            </div>
            <StaffMoveBlockers :blockers="previewBlocked.blockers" :ctx="ctx" />
          </section>

          <section v-else-if="previewFailed" class="staff-move-sec" data-testid="staff-move-retry">
            <EmptyState
              kind="error"
              :title="`No pudimos revisar qué pasaría en ${destination}`"
              :description="failedText(previewQuery.error.value)"
              action-label="Reintentar"
              :action-loading="rechecking"
              @action="move.recheck()"
            />
          </section>

          <template v-else-if="showPreview && preview">
            <div v-if="expired" class="staff-move-notice" data-tone="warning" role="alert" data-testid="staff-move-expired">
              <UIcon name="i-lucide-clock-alert" class="size-4" aria-hidden="true" />
              <span>
                <b>Esta vista previa ya venció</b>
                Pasaron más de 10 minutos desde las {{ previewTime }}. Revisa de nuevo; tu motivo y lo que elegiste se conservan. No se ha movido nada.
              </span>
            </div>

            <!-- 2 · Qué puede hacer en Norte -->
            <section id="staff-move-roles" class="staff-move-sec" aria-labelledby="staff-move-roles-title">
              <div class="staff-move-sech">
                <span class="staff-move-secnum" aria-hidden="true">2</span>
                <h3 id="staff-move-roles-title">Qué puede hacer en {{ targetName }}</h3>
                <StatusBadge v-if="changedParts.has('targetRoles')" label="Cambió" tone="warning" aria-prefix="Roles:" />
              </div>
              <p class="staff-move-roles-ref">
                Nada viene marcado: elige a mano.
                <template v-if="originRoles.length">Como referencia, en {{ origin }} tiene {{ rolesWords }}.</template>
                <template v-if="currentTargetRoleNames.length"> Hoy en {{ destination }} tiene {{ joinWords(currentTargetRoleNames) }}; lo que elijas los reemplaza.</template>
              </p>
              <HfSelectableRows
                v-if="roleItems.length > 0"
                :items="roleItems"
                :model-value="choices.roleIds"
                labelledby="staff-move-roles-title"
                :count-label="(n: number) => (n === 1 ? '1 elegido' : `${n} elegidos`)"
                @update:model-value="move.setRoles"
              />
              <p v-else class="staff-move-hint">No hay roles en {{ destination }}. Crea uno en Roles y vuelve a revisar.</p>
              <p v-if="hasUngrantable" class="staff-move-hint">{{ UNGRANTABLE_HINT }}</p>
            </section>

            <StaffMoveWork
              :preview="preview"
              :choices="choices"
              :ctx="ctx"
              :changed="changedParts.has('openWork')"
              :flagged-kind="flagged.kind"
              :flagged-text="flagged.text"
              @group="move.chooseGroup"
              @item="move.chooseItem"
            />

            <!-- 4 · Qué va a pasar -->
            <section class="staff-move-sec" aria-labelledby="staff-move-impact-title">
              <div class="staff-move-sech">
                <span class="staff-move-secnum" aria-hidden="true">4</span>
                <h3 id="staff-move-impact-title">Qué va a pasar</h3>
              </div>
              <ul class="staff-move-impact" data-testid="staff-move-impact">
                <li>
                  <UIcon name="i-lucide-arrow-left-right" class="size-4" aria-hidden="true" />
                  <span v-if="keepOrigin"><b>{{ origin }}:</b> {{ firstName }} sigue entrando con {{ rolesWords }}.</span>
                  <span v-else><b>{{ origin }}:</b> {{ firstName }} deja de entrar y pierde {{ rolesWords }} aquí. Sus ventas, cortes y movimientos de antes siguen a su nombre.</span>
                </li>
                <li>
                  <UIcon name="i-lucide-arrow-left-right" class="size-4" aria-hidden="true" />
                  <span>
                    <b>{{ destination }}:</b>
                    entra con {{ chosenRoleNames.length ? joinWords(chosenRoleNames) : 'los roles que elijas arriba' }}. Su correo y su contraseña no cambian.
                  </span>
                </li>
                <li>
                  <UIcon name="i-lucide-arrow-left-right" class="size-4" aria-hidden="true" />
                  <span><b>Trabajo pendiente:</b> {{ workSentence }}</span>
                </li>
                <li>
                  <UIcon name="i-lucide-arrow-left-right" class="size-4" aria-hidden="true" />
                  <span v-if="keepOrigin"><b>{{ firstName }}:</b> su sesión no cambia; recibe el aviso de que ahora también trabaja en {{ destination }}.</span>
                  <span v-else><b>{{ firstName }}:</b> si tiene la sesión abierta, en su siguiente acción verá «Te movieron a {{ targetName }}» y pasa a {{ destination }}; lo que ya guardó se conserva.</span>
                </li>
              </ul>
              <p class="staff-move-hint">
                Queda en el historial de {{ firstName }} en las dos sucursales (quién, cuándo y por qué). Se avisa a {{ firstName }} y a quienes tienen «{{ STAFF_MOVE_PERMISSION }}» en {{ origin }} y en {{ destination }}.
              </p>
              <p class="staff-move-hint">
                Vista previa de las {{ previewTime }}. Si pasan 10 minutos o algo cambia (otra caja, un borrador nuevo, un rol), te pediremos revisar de nuevo; lo que elegiste se conserva.
              </p>
            </section>
          </template>
        </template>
      </fieldset>
    </template>

    <template #footer>
      <div class="staff-move-foot" data-testid="staff-move-footer">
        <template v-if="view === 'ready'">
          <div v-if="busy" class="staff-move-notice" data-tone="info" role="status" data-testid="staff-move-moving">
            <UIcon name="i-lucide-loader-circle" class="size-4 motion-safe:animate-spin" aria-hidden="true" />
            <span v-if="phase === 'moving'">
              <b>Moviendo a {{ firstName }} a {{ destination }}…</b>
              No cierres esta pantalla; si se cierra, no se mueve dos veces.
            </span>
            <span v-else>
              <b>Confirmando el movimiento de {{ firstName }}…</b>
              Se perdió la respuesta; volvemos a mandar exactamente lo mismo. Nunca se mueve dos veces.
            </span>
          </div>
          <div
            v-else-if="failure"
            ref="failureEl"
            tabindex="-1"
            class="staff-move-notice"
            :data-tone="failure.action === 'confirm' ? 'warning' : 'danger'"
            role="alert"
            data-testid="staff-move-failure"
          >
            <UIcon :name="failure.action === 'confirm' ? 'i-lucide-circle-help' : 'i-lucide-circle-alert'" class="size-4" aria-hidden="true" />
            <span>
              <b>{{ failure.title }}</b>
              {{ failure.text }}
            </span>
          </div>
          <div id="staff-move-summary" class="staff-move-sum" aria-live="polite">
            <span v-if="showPreview && pending.length > 0" class="staff-move-issue" data-tone="warning">
              <span class="staff-move-w">{{ pending[0]!.label }}</span>
              <button type="button" class="staff-move-link" :disabled="busy" @click="goTo(pending[0]!.anchor)">Resolver</button>
            </span>
            <span v-else-if="showPreview" class="staff-move-issue" data-tone="success">
              <span class="staff-move-w">Todo listo</span>
              <span>{{ chosenRoleNames.length === 1 ? '1 rol' : `${chosenRoleNames.length} roles` }} en {{ destination }}</span>
            </span>
            <span id="staff-move-soon" class="staff-move-ft-note" :data-tone="expired ? 'warning' : undefined">
              <template v-if="expired">La vista previa venció: revisa de nuevo antes de mover.</template>
              <template v-else>Todo o nada: si algo falla, no cambia nada en ninguna sucursal.</template>
            </span>
          </div>
          <div class="staff-move-actions">
            <UButton color="neutral" variant="outline" class="min-h-11" :disabled="busy" data-testid="staff-move-cancel" @click="close">Cancelar</UButton>
            <UButton
              v-if="primaryMode === 'confirm'"
              class="hf-primary-control min-h-11"
              icon="i-lucide-refresh-cw"
              :loading="busy"
              :disabled="busy"
              data-testid="staff-move-primary"
              @click="onPrimary"
            >
              Reintentar
            </UButton>
            <UButton
              v-else-if="primaryMode === 'recheck'"
              class="hf-primary-control min-h-11"
              icon="i-lucide-refresh-cw"
              :loading="rechecking"
              :disabled="busy"
              data-testid="staff-move-primary"
              aria-describedby="staff-move-soon"
              @click="onPrimary"
            >
              Revisar de nuevo
            </UButton>
            <UButton
              v-else
              class="hf-primary-control min-h-11"
              :disabled="!canMove"
              :loading="busy"
              data-testid="staff-move-primary"
              aria-describedby="staff-move-soon staff-move-summary"
              @click="onPrimary"
            >
              {{ busy ? 'Moviendo…' : `Mover a ${targetName ?? 'otra sucursal'}` }}
            </UButton>
          </div>
        </template>
        <div v-else class="staff-move-actions">
          <UButton color="neutral" variant="outline" class="min-h-11" data-testid="staff-move-close" @click="close">Cerrar</UButton>
          <UButton
            v-if="view === 'person-blocked'"
            class="hf-primary-control min-h-11"
            icon="i-lucide-refresh-cw"
            :loading="rechecking"
            data-testid="staff-move-primary"
            @click="move.recheck()"
          >
            Revisar de nuevo
          </UButton>
        </div>
      </div>
    </template>
  </USlideover>
</template>
