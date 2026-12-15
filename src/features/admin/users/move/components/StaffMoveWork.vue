<script setup lang="ts">
/**
 * ODD move-user-customer T3 (S4, S11; doc 80 §3.2; board 04): «Trabajo pendiente en Centro».
 * The four groups always in the same order; one selector per group that writes the same decision on
 * every item, and «Ver los N» to decide item by item («Varias personas» when they differ). Only the
 * candidates the server offers; «Dejar como está» by default, except an active route when the
 * person leaves, which must be reassigned. Warnings never block.
 */
import { computed, ref } from 'vue'
import StatusBadge from '@/core/shared/components/StatusBadge.vue'
import type { StaffMovePreview, StaffWorkGroup, StaffWorkKind, StaffWorkResolution } from '../interfaces/staff-move.types'
import { groupChoice, shortBranch, warningSentence, workGroupStatus, workKey, type StaffMoveChoices, type StaffMoveContext } from '../utils/staffMove.utils'

const props = defineProps<{
  preview: StaffMovePreview
  choices: StaffMoveChoices
  ctx: StaffMoveContext
  changed: boolean
  /** A group the last refusal pointed at (INVALID_REASSIGNEE / ACTIVE_ROUTE_REQUIRES_REASSIGN). */
  flaggedKind: StaffWorkKind | null
  flaggedText: string | null
}>()

const emit = defineEmits<{
  group: [group: StaffWorkGroup, resolution: StaffWorkResolution]
  item: [kind: StaffWorkKind, id: string, resolution: StaffWorkResolution]
}>()

const KEEP = '__keep__'
const MIXED = '__mixed__'
const NONE = '__none__'

const NOUNS: Record<StaffWorkKind, [string, string, 'm' | 'f']> = {
  DRAFT_SALE: ['venta en borrador', 'ventas en borrador', 'f'],
  QUOTATION: ['cotización vigente', 'cotizaciones vigentes', 'f'],
  DELIVERY_ROUTE: ['ruta de reparto', 'rutas de reparto', 'f'],
  CHATBOT_REQUEST: ['solicitud del bot', 'solicitudes del bot', 'f'],
}

const open = ref<Record<string, boolean>>({})
const origin = computed(() => shortBranch(props.ctx.originName))
const first = computed(() => (props.ctx.personName ?? '').trim().split(/\s+/)[0] || 'esta persona')
const total = computed(() => props.preview.openWork.reduce((sum, group) => sum + group.items.length, 0))
const reassignedTotal = computed(() =>
  props.preview.openWork.reduce((sum, group) => sum + workGroupStatus(group, props.choices, props.preview.keepOrigin).reassigned, 0),
)

const title = (group: StaffWorkGroup) => {
  const [one, many] = NOUNS[group.kind]
  return group.items.length === 1 ? `1 ${one}` : `${group.items.length} ${many}`
}
const hasRequired = (group: StaffWorkGroup) => group.items.some((item) => item.required)
const candidateName = (group: StaffWorkGroup, userId: string) => group.candidates.find((candidate) => candidate.userId === userId)?.name ?? 'otra persona'

function selectValue(group: StaffWorkGroup): string {
  const choice = groupChoice(group, props.choices)
  if (choice === 'MIXED') return MIXED
  if (!choice) return NONE
  return choice.action === 'KEEP' ? KEEP : choice.toUserId
}

function itemValue(group: StaffWorkGroup, id: string): string {
  const choice = props.choices.work[workKey(group.kind, id)]
  if (!choice) return NONE
  return choice.action === 'KEEP' ? KEEP : choice.toUserId
}

const toResolution = (value: string): StaffWorkResolution | null =>
  value === KEEP ? { action: 'KEEP' } : value === MIXED || value === NONE ? null : { action: 'REASSIGN', toUserId: value }

function onGroup(group: StaffWorkGroup, event: Event) {
  const resolution = toResolution((event.target as HTMLSelectElement).value)
  if (resolution) emit('group', group, resolution)
}

function onItem(group: StaffWorkGroup, id: string, event: Event) {
  const resolution = toResolution((event.target as HTMLSelectElement).value)
  if (resolution) emit('item', group.kind, id, resolution)
}

function badge(group: StaffWorkGroup): { label: string; tone: 'warning' | 'info' | 'neutral' } {
  const choice = groupChoice(group, props.choices)
  if (!choice) return { label: 'Falta elegir', tone: 'warning' }
  if (choice === 'MIXED') return { label: 'Varias personas', tone: 'info' }
  return choice.action === 'REASSIGN' ? { label: 'Se reasigna', tone: 'info' } : { label: 'Se deja', tone: 'neutral' }
}

function sentence(group: StaffWorkGroup): string {
  const choice = groupChoice(group, props.choices)
  const plural = group.items.length > 1
  if (!choice) return `${plural ? 'Hay una ruta en curso' : 'Está en curso'}: hay que reasignarla antes de que ${first.value} salga de ${origin.value}.`
  if (choice === 'MIXED') return 'Cada una con quien elegiste abajo.'
  if (choice.action === 'REASSIGN') return `${candidateName(group, choice.toUserId)} ${plural ? 'las' : 'la'} verá en su lista.`
  if (props.preview.keepOrigin) return `Como sigue en ${origin.value}, ${plural ? 'las sigue' : 'la sigue'} atendiendo.`
  return `${plural ? 'Quedarán' : 'Quedará'} a nombre de ${first.value}, que ya no estará en ${origin.value}.`
}

const intro = computed(() =>
  props.preview.keepOrigin
    ? `Como sigue en ${origin.value}, su trabajo puede quedarse con ${first.value}. Reasígnalo solo si ya no lo va a atender.`
    : `Al salir de ${origin.value} ya no podrá abrir esto. Cada grupo viene en «Dejar como está»; cámbialo a quien se quedará con él. Lo terminado (ventas cobradas, cortes, kardex) sigue a su nombre.`,
)
</script>

<template>
  <section id="staff-move-work" class="staff-move-sec" aria-labelledby="staff-move-work-title">
    <div class="staff-move-sech">
      <span class="staff-move-secnum" aria-hidden="true">3</span>
      <h3 id="staff-move-work-title">Trabajo pendiente en {{ ctx.originName }}</h3>
      <StatusBadge v-if="changed" label="Cambió" tone="warning" aria-prefix="Trabajo pendiente:" />
      <span v-if="total > 0" class="staff-move-count"><b>{{ total }} pendientes</b> · {{ reassignedTotal }} se reasignan</span>
    </div>

    <p v-if="total === 0" class="staff-move-d" data-testid="staff-move-no-work">
      {{ first }} no tiene borradores, cotizaciones, rutas ni solicitudes abiertas en {{ origin }}.
    </p>
    <template v-else>
      <p class="staff-move-d">{{ intro }}</p>
      <ul class="staff-move-work">
        <li
          v-for="group in preview.openWork"
          :id="`staff-move-work-${group.kind}`"
          :key="group.kind"
          :data-pending="group.items.length > 0 && !groupChoice(group, choices) ? 'true' : undefined"
          :data-testid="`staff-move-group-${group.kind}`"
        >
          <span v-if="group.items.length === 0" class="staff-move-work-empty">{{ group.label }} · nada pendiente</span>
          <template v-else>
            <div class="staff-move-work-head">
              <b>{{ title(group) }}</b>
              <StatusBadge :label="badge(group).label" :tone="badge(group).tone" />
            </div>
            <p class="staff-move-d">{{ sentence(group) }}</p>
            <p v-if="flaggedKind === group.kind && flaggedText" class="staff-move-hint--warn" role="alert">
              <UIcon name="i-lucide-triangle-alert" class="size-4" aria-hidden="true" />
              {{ flaggedText }}
            </p>
            <label class="sr-only" :for="`staff-move-sel-${group.kind}`">Quién se queda con {{ title(group) }}</label>
            <select
              :id="`staff-move-sel-${group.kind}`"
              class="staff-move-select"
              :value="selectValue(group)"
              :data-testid="`staff-move-select-${group.kind}`"
              @change="onGroup(group, $event)"
            >
              <option v-if="selectValue(group) === NONE" :value="NONE" disabled>Elige quién se queda con {{ group.items.length > 1 ? 'ellas' : 'ella' }}</option>
              <option v-if="selectValue(group) === MIXED" :value="MIXED" disabled>Varias personas</option>
              <option :value="KEEP" :disabled="hasRequired(group)">
                {{ hasRequired(group) ? 'Dejar como está (no se puede: está en curso)' : `Dejar como está${preview.keepOrigin ? '' : ` · a nombre de ${first}`}` }}
              </option>
              <option v-for="candidate in group.candidates" :key="candidate.userId" :value="candidate.userId">{{ candidate.name }}</option>
            </select>
            <p v-if="group.candidates.length === 0" class="staff-move-hint">No hay a quién reasignarlo en {{ origin }}.</p>
            <template v-if="group.items.length > 1 || group.items[0]!.subtitle">
              <button
                type="button"
                class="staff-move-link self-start"
                :aria-expanded="open[group.kind] ? 'true' : 'false'"
                :aria-controls="`staff-move-items-${group.kind}`"
                @click="open[group.kind] = !open[group.kind]"
              >
                {{ open[group.kind] ? 'Ocultar detalle' : group.items.length > 1 ? `Ver ${group.items.length === 2 ? 'los 2' : `los ${group.items.length}`}` : 'Ver detalle' }}
              </button>
              <ul v-if="open[group.kind]" :id="`staff-move-items-${group.kind}`" class="staff-move-items">
                <li v-for="item in group.items" :key="item.id">
                  <span class="min-w-0">
                    <span class="staff-move-nm">{{ item.title }}</span>
                    <span v-if="item.subtitle" class="staff-move-sub">{{ item.subtitle }}</span>
                  </span>
                  <template v-if="group.items.length > 1">
                    <label class="sr-only" :for="`staff-move-sel-${group.kind}-${item.id}`">Quién se queda con {{ item.title }}</label>
                    <select
                      :id="`staff-move-sel-${group.kind}-${item.id}`"
                      class="staff-move-select"
                      :value="itemValue(group, item.id)"
                      @change="onItem(group, item.id, $event)"
                    >
                      <option v-if="itemValue(group, item.id) === NONE" :value="NONE" disabled>Elige quién se queda con ella</option>
                      <option :value="KEEP" :disabled="item.required">{{ item.required ? 'Dejar como está (no se puede: está en curso)' : 'Dejar como está' }}</option>
                      <option v-for="candidate in group.candidates" :key="candidate.userId" :value="candidate.userId">{{ candidate.name }}</option>
                    </select>
                  </template>
                </li>
              </ul>
            </template>
          </template>
        </li>
      </ul>
    </template>

    <p
      v-for="warning in preview.warnings"
      :key="warning.code"
      class="staff-move-hint--warn"
      :data-testid="`staff-move-warning-${warning.code}`"
    >
      <UIcon name="i-lucide-triangle-alert" class="size-4" aria-hidden="true" />
      <span>{{ warningSentence(warning, ctx) }}</span>
    </p>
  </section>
</template>
