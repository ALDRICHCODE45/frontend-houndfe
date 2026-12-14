<script setup lang="ts">
/**
 * linked-customers T4 (board 06 pair row; handoff 76 §5.4; S3, S5): one possible-duplicate pair —
 * this branch's customer («Aquí · Sucursal Centro»), why it matches in words, the other customer
 * (name and branch; «sin acceso» when it cannot be read), then «Son el mismo» / «Son distintos»,
 * «Comparar» (both sides from the compare endpoint, only readable data) and «Abrir». Once answered, the row says the result
 * in words in place; a refusal is said without «Reintentar». The «Marcados como distintos» tab shows
 * «A ≠ B» with who marked it and «Deshacer».
 */
import { computed, ref, useId } from 'vue'
import { customerLinksApi } from '../../api/customer-links.api'
import type { DecisionCompare, InboxPair } from '../../interfaces/customer-links.types'
import type { InboxOutcome } from '../../composables/useDuplicatesInbox'
import { compareRows, inboxReasonChips } from '../../utils/duplicatesInbox'
import { formatShortDateTime } from '@/core/shared/utils/dateTime.utils'

const props = defineProps<{
  pair: InboxPair
  hereName: string
  outcome?: InboxOutcome | null
  /** update:Customer here (§5.4). */
  canAnswer: boolean
  mode: 'PENDING' | 'DISTINCT'
}>()
const emit = defineEmits<{
  resolve: [answer: 'SAME' | 'DISTINCT']
  undo: []
  retry: []
  open: []
  'open-other': []
}>()

const uid = useId()
const hidden = computed(() => props.pair.other.customerId === null)
const chips = computed(() => inboxReasonChips(props.pair.matchedBy))
const busy = computed(() => props.outcome?.state === 'busy')
const settled = computed(() => props.outcome?.state === 'done')
const initial = (name: string) => name.replace(/^sucursal\s+/i, '').trim().charAt(0).toUpperCase() || 'S'

// «Comparar» (T3b part A, §5.4): both customers from GET /customer-links/decisions/:id/compare, read
// on first open (read:Customer here). Each side shows only what its branch lets this user read (S5).
const compareOpen = ref(false)
const compared = ref<DecisionCompare | null>(null)
const compareState = ref<'idle' | 'loading' | 'error' | 'ready'>('idle')
async function loadCompare() {
  compareState.value = 'loading'
  try {
    compared.value = await customerLinksApi.compareDecision(props.pair.id)
    compareState.value = 'ready'
  } catch {
    compareState.value = 'error'
  }
}
function toggleCompare() {
  compareOpen.value = !compareOpen.value
  if (compareOpen.value && compareState.value !== 'ready') void loadCompare()
}
const rows = computed(() => (compared.value ? compareRows(compared.value) : []))
const otherSide = computed(() => compared.value?.sides[1] ?? null)
const otherReadable = computed(() => otherSide.value?.access === 'READ')
const otherBranchName = computed(() => otherSide.value?.branchName ?? props.pair.other.name)
const markedLine = computed(() => {
  const when = props.pair.at ? formatShortDateTime(props.pair.at) : ''
  const by = props.pair.byName ? `marcado por ${props.pair.byName}` : 'marcado'
  return [props.pair.other.name, [by, when].filter(Boolean).join(', ')].join(' · ')
})
</script>

<template>
  <li class="dup-pair" data-testid="duplicate-pair" :data-id="pair.id" :data-state="outcome?.state ?? 'open'">
    <!-- «Marcados como distintos» -->
    <template v-if="mode === 'DISTINCT'">
      <div class="dup-pair__distinct">
        <div class="min-w-0 flex-1">
          <p class="dup-pair__names">
            {{ pair.customer.customerName }} <span class="dup-pair__ne" aria-label="es distinto de">≠</span> {{ pair.other.customerName }}
            <span v-for="chip in chips" :key="chip" class="hf-status-badge" data-tone="neutral">{{ chip }}</span>
          </p>
          <p class="dup-pair__meta">{{ markedLine }}.<template v-if="!settled"> No volveremos a preguntar.</template></p>
        </div>
        <UButton
          v-if="canAnswer && !settled"
          color="neutral"
          variant="outline"
          icon="i-lucide-undo-2"
          class="min-h-11 shrink-0 justify-center max-sm:w-full"
          label="Deshacer"
          :loading="busy"
          :aria-label="`Deshacer: ${pair.customer.customerName} y ${pair.other.customerName} vuelven a «Por revisar» si coinciden`"
          @click="emit('undo')"
        />
      </div>
    </template>

    <template v-else>
      <div class="dup-pair__grid">
        <div class="dup-pair__side">
          <span class="dup-pair__tile" aria-hidden="true">{{ initial(hereName) }}</span>
          <div class="min-w-0">
            <p class="dup-pair__name">{{ pair.customer.customerName }}</p>
            <p class="dup-pair__meta">Aquí · {{ hereName }}</p>
          </div>
        </div>
        <p class="dup-pair__why" :aria-label="`Por qué coinciden: ${chips.join(' y ')}`">
          <span v-for="chip in chips" :key="chip" class="hf-status-badge" data-tone="info">{{ chip }}</span>
        </p>
        <div class="dup-pair__side">
          <span class="dup-pair__tile" :data-muted="hidden ? 'true' : undefined" aria-hidden="true">
            <UIcon v-if="hidden" name="i-lucide-lock" class="size-4" />
            <template v-else>{{ initial(pair.other.name) }}</template>
          </span>
          <div class="min-w-0">
            <p class="dup-pair__name">{{ pair.other.customerName }}</p>
            <p class="dup-pair__meta">{{ pair.other.name }}<template v-if="hidden"> · sin acceso</template></p>
            <p v-if="hidden" class="dup-pair__meta">Solo ves el nombre y la sucursal.</p>
          </div>
        </div>
      </div>

      <div v-if="!settled" class="dup-pair__actions">
        <template v-if="canAnswer">
          <UButton
            color="neutral"
            variant="outline"
            icon="i-lucide-link"
            class="min-h-11 justify-center"
            label="Son el mismo"
            :disabled="busy"
            :aria-label="`Son el mismo: vincular a ${pair.customer.customerName} con ${pair.other.customerName} de ${pair.other.name}`"
            @click="emit('resolve', 'SAME')"
          />
          <UButton
            color="neutral"
            variant="outline"
            icon="i-lucide-user-x"
            class="min-h-11 justify-center"
            label="Son distintos"
            :disabled="busy"
            :aria-label="`Son distintos: ${pair.customer.customerName} y ${pair.other.customerName} de ${pair.other.name}`"
            @click="emit('resolve', 'DISTINCT')"
          />
        </template>
        <UButton
          color="neutral"
          variant="ghost"
          :icon="compareOpen ? 'i-lucide-chevron-up' : 'i-lucide-chevron-down'"
          class="min-h-11 justify-center"
          label="Comparar"
          :aria-expanded="compareOpen"
          :aria-controls="`${uid}-compare`"
          @click="toggleCompare"
        />
        <UButton
          color="neutral"
          variant="ghost"
          icon="i-lucide-arrow-up-right"
          class="min-h-11 justify-center"
          label="Abrir"
          :aria-label="`Abrir a ${pair.customer.customerName} en ${hereName}`"
          @click="emit('open')"
        />
      </div>

      <div v-if="compareOpen && !settled" :id="`${uid}-compare`" class="dup-pair__compare" data-testid="duplicate-compare">
        <div v-if="compareState === 'loading'" class="flex flex-col gap-2" aria-busy="true">
          <span class="sr-only">Cargando los datos…</span>
          <USkeleton v-for="n in 3" :key="n" class="h-6 w-full" />
        </div>
        <p v-else-if="compareState === 'error'" class="flex items-start gap-1.5 text-[13px] font-medium text-[var(--hf-danger)]" role="alert">
          <UIcon name="i-lucide-circle-alert" class="mt-px size-4 shrink-0" aria-hidden="true" />
          <span>No se pudo cargar la comparación.
            <button type="button" class="dup-pair__link" @click="loadCompare">Reintentar</button></span>
        </p>
        <template v-else-if="compared">
          <table class="hf-plain-table dup-pair__table">
            <caption class="sr-only">Comparación de {{ pair.customer.customerName }} y {{ pair.other.customerName }}</caption>
            <thead>
              <tr>
                <th scope="col" class="dup-pair__col-field">Campo</th>
                <th scope="col">Aquí · {{ hereName }}</th>
                <th scope="col">{{ otherBranchName }}</th>
                <th scope="col" class="dup-pair__col-same">¿Igual?</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in rows" :key="row.label">
                <th scope="row">{{ row.label }}</th>
                <td>{{ row.here }}</td>
                <td :class="{ 'dup-pair__muted': row.otherHidden }">{{ row.other }}</td>
                <td :data-same="row.same">{{ row.same }}</td>
              </tr>
            </tbody>
          </table>
          <dl class="dup-pair__cards">
            <div v-for="row in rows" :key="row.label" class="dup-pair__card">
              <dt>{{ row.label }} <span v-if="row.same !== '—'" class="hf-status-badge" :data-tone="row.same === 'Igual' ? 'success' : 'neutral'">{{ row.same }}</span></dt>
              <dd><span class="dup-pair__muted">Aquí:</span> {{ row.here }}</dd>
              <dd><span class="dup-pair__muted">{{ otherBranchName }}:</span> <span :class="{ 'dup-pair__muted': row.otherHidden }">{{ row.other }}</span></dd>
            </div>
          </dl>
          <p class="dup-pair__note">
            <UIcon name="i-lucide-info" class="mt-px size-3.5 shrink-0" aria-hidden="true" />
            <span v-if="otherReadable">Cada lado muestra lo que guarda su sucursal. Saldos, crédito y ventas no se comparan aquí.</span>
            <span v-else>Del otro cliente solo ves su nombre y lo que coincide; sus demás datos están en {{ otherBranchName }}.</span>
          </p>
          <UButton
            v-if="otherReadable && !hidden"
            color="neutral"
            variant="outline"
            icon="i-lucide-arrow-right-left"
            class="min-h-11 justify-center justify-self-start max-sm:w-full"
            :label="`Abrir en ${pair.other.name}`"
            :aria-label="`Abrir a ${pair.other.customerName} en ${pair.other.name} (cambia tu sucursal de trabajo)`"
            @click="emit('open-other')"
          />
        </template>
      </div>
    </template>

    <p
      v-if="outcome && outcome.state !== 'busy'"
      class="dup-pair__outcome"
      :data-tone="outcome.state === 'done' ? 'success' : 'danger'"
      :role="outcome.state === 'failed' ? 'alert' : 'status'"
    >
      <UIcon :name="outcome.state === 'done' ? 'i-lucide-circle-check' : 'i-lucide-circle-alert'" class="mt-px size-4 shrink-0" aria-hidden="true" />
      <span class="min-w-0 flex-1">{{ outcome.text }}</span>
      <button v-if="outcome.state === 'failed' && outcome.retryable" type="button" class="dup-pair__link" @click="emit('retry')">Reintentar</button>
    </p>
  </li>
</template>

<style scoped>
.dup-pair {
  display: grid;
  gap: 12px;
  padding: 14px 16px;
}

.dup-pair + .dup-pair {
  border-top: 1px solid var(--hf-border);
}

.dup-pair[data-state='done'] {
  background: color-mix(in srgb, var(--hf-success) 6%, var(--hf-surface));
}

.dup-pair__grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: center;
  gap: 8px 16px;
}

.dup-pair__side {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  min-width: 0;
}

.dup-pair__tile {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  flex-shrink: 0;
  border-radius: var(--hf-radius-control);
  background: var(--hf-active-soft);
  color: var(--hf-active);
  font-size: 13px;
  font-weight: 600;
}

.dup-pair__tile[data-muted='true'] {
  background: var(--hf-surface-muted);
  color: var(--hf-muted);
}

.dup-pair__name {
  color: var(--hf-heading);
  font-weight: 600;
  overflow-wrap: anywhere;
}

.dup-pair__names {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
  color: var(--hf-heading);
  font-weight: 600;
}

.dup-pair__ne {
  color: var(--hf-muted);
}

.dup-pair__meta {
  color: var(--hf-muted);
  font-size: 13px;
}

.dup-pair__why {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
}

.dup-pair__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding-left: 42px;
}

.dup-pair__distinct {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 16px;
}

.dup-pair__compare {
  display: grid;
  gap: 10px;
  padding: 12px;
  border: 1px solid var(--hf-border);
  border-radius: var(--hf-radius-card);
  background: var(--hf-surface);
  font-size: 13px;
}

.dup-pair__table {
  width: 100%;
  table-layout: fixed;
  border-collapse: collapse;
}

.dup-pair__table th,
.dup-pair__table td {
  padding: 8px 10px;
  text-align: left;
  vertical-align: top;
  overflow-wrap: anywhere;
}

.dup-pair__table tbody th {
  color: var(--hf-heading);
  font-weight: 500;
}

.dup-pair__table td[data-same='Igual'] {
  color: var(--hf-success);
  font-weight: 600;
}

.dup-pair__col-field {
  width: 22%;
}

.dup-pair__col-same {
  width: 14%;
}

/* Desktop: the table; phones: one block per field (a four-column table does not fit 390px). */
.dup-pair__cards {
  display: none;
  gap: 8px;
}

.dup-pair__card {
  display: grid;
  gap: 2px;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--hf-border);
}

.dup-pair__card dt {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--hf-heading);
  font-weight: 600;
}

.dup-pair__muted {
  color: var(--hf-muted);
}

.dup-pair__note {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  color: var(--hf-muted);
  font-size: 12px;
}

.dup-pair__outcome {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  font-size: 13px;
  font-weight: 500;
}

.dup-pair__outcome[data-tone='success'] {
  color: var(--hf-success);
}

.dup-pair__outcome[data-tone='danger'] {
  color: var(--hf-danger);
}

.dup-pair__link {
  position: relative;
  color: var(--hf-action);
  font-weight: 600;
  text-decoration: underline;
  text-underline-offset: 2px;
  cursor: pointer;
}

.dup-pair__link::after {
  content: '';
  position: absolute;
  left: 50%;
  top: 50%;
  width: max(100%, 44px);
  height: 44px;
  transform: translate(-50%, -50%);
}

.dup-pair__link:focus-visible {
  outline: 2px solid var(--hf-focus);
  outline-offset: 2px;
  border-radius: var(--hf-radius-control);
}

/* Phones (board 08): sides stacked, reason between them, actions as two equal columns. */
@media (max-width: 639px) {
  .dup-pair__grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .dup-pair__why {
    flex-direction: row;
    justify-content: flex-start;
    padding-left: 42px;
  }

  .dup-pair__actions {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    padding-left: 0;
  }

  .dup-pair__table {
    display: none;
  }

  .dup-pair__cards {
    display: grid;
  }
}
</style>
