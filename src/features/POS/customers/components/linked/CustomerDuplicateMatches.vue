<script setup lang="ts">
/**
 * linked-customers T2 (board 01 «Revisión al crear», board 08 states; S3, S5, S7; handoff 76 §5.1):
 * the matches of one field, inline under it (never a blocking modal). Each one says WHY it matches
 * («Mismo teléfono que Roberto Pérez Gómez en Sucursal Norte») and asks «¿Es la misma persona?»:
 * «Es el mismo» · «Es otro cliente» · «Decidir después». A branch without read access shows only the
 * name and the branch (S5): it can be linked, never its data. Chosen answers turn into one line
 * with «Cambiar» / «Deshacer»; they are sent after saving (they need the customer's id).
 *
 * T4 (L8 M1, L4; §5.1 `linkable`): answering needs update:Customer (`canAnswer`): without it the
 * matches are information only, with one line that says why. A hidden match without a token cannot
 * be answered (it says so). A match that cannot be linked (`linkable: false`, GROUP_CONFLICT) keeps
 * «Es otro cliente» and «Decidir después», and «Es el mismo» is disabled with the reason in words.
 */
import { computed, useId } from 'vue'
import type { CustomerDuplicateMatch, DecisionAnswer } from '../../interfaces/customer-links.types'
import { matchReason } from '../../utils/linkedCustomers'
import { matchKey } from '../../composables/useCustomerDuplicateCheck'

const props = defineProps<{
  field: 'phone' | 'email'
  matches: readonly CustomerDuplicateMatch[]
  choiceOf: (match: CustomerDuplicateMatch) => DecisionAnswer | null
  /** «al crear» / «al guardar». */
  mode: 'create' | 'edit'
  /** update:Customer here (§5.2): without it nothing can be answered. */
  canAnswer?: boolean
}>()

const emit = defineEmits<{ choose: [match: CustomerDuplicateMatch, answer: DecisionAnswer | null] }>()

const what = computed(() => (props.field === 'phone' ? 'teléfono' : 'correo'))
const when = computed(() => (props.mode === 'create' ? 'al crear' : 'al guardar'))
const branchCount = computed(() => new Set(props.matches.map((match) => match.tenantId)).size)
const allHidden = computed(() => props.matches.every((match) => match.access === 'NONE'))
const undecided = computed(() => props.matches.filter((match) => !props.choiceOf(match)))

const uid = useId()
const answerable = (match: CustomerDuplicateMatch) => !!(match.customerId || match.matchToken)
const canAnswer = computed(() => props.canAnswer !== false)

const heading = computed(() => {
  const where = branchCount.value === 1 ? 'otra sucursal' : `${branchCount.value} sucursales`
  if (!canAnswer.value) {
    return { title: `Este ${what.value} ya está en ${where}.`, text: `Puedes ${props.mode === 'create' ? 'crear' : 'guardar'} igual.` }
  }
  if (allHidden.value) {
    return {
      title: `Este ${what.value} ya está en ${where} cuyos clientes no puedes ver.`,
      text: 'Solo ves el nombre y la sucursal.',
    }
  }
  return {
    title: `Este ${what.value} ya está en ${where}.`,
    text:
      props.matches.length === 1
        ? `Dinos si es la misma persona; puedes ${props.mode === 'create' ? 'crear' : 'guardar'} igual.`
        : 'Pueden ser personas distintas: revisa cada una.',
  }
})

const initial = (name: string) => name.replace(/^sucursal\s+/i, '').trim().charAt(0).toUpperCase() || 'S'
const who = (match: CustomerDuplicateMatch) => `${match.customerName} (${match.branchName})`
</script>

<template>
  <div
    v-if="matches.length"
    class="customer-dup"
    role="status"
    :data-field="field"
    data-testid="customer-duplicate-matches"
  >
    <p v-if="undecided.length" class="customer-dup__head">
      <UIcon name="i-lucide-users" class="customer-dup__head-icon" aria-hidden="true" />
      <span><b>{{ heading.title }}</b> {{ heading.text }}</span>
    </p>
    <p v-if="!canAnswer" class="customer-dup__readonly" data-testid="customer-duplicate-readonly">
      <UIcon name="i-lucide-lock" class="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
      <span>Para decir si es la misma persona hace falta el permiso «Editar clientes»: no se vincula ni se guarda nada.</span>
    </p>
    <ul>
      <li
        v-for="match in matches"
        :key="matchKey(match)"
        class="customer-dup__item"
        data-testid="customer-duplicate-match"
        :data-tenant="match.tenantId"
        :data-access="match.access"
        :data-choice="choiceOf(match) ?? undefined"
      >
        <!-- Decided: one line that says what will happen, with the way back. -->
        <div v-if="choiceOf(match)" class="customer-dup__done" :data-tone="choiceOf(match) === 'SAME' ? 'link' : 'muted'">
          <UIcon
            :name="choiceOf(match) === 'SAME' ? 'i-lucide-link' : choiceOf(match) === 'DISTINCT' ? 'i-lucide-user-x' : 'i-lucide-clock'"
            class="customer-dup__done-icon"
            aria-hidden="true"
          />
          <p class="min-w-0 flex-1">
            <template v-if="choiceOf(match) === 'SAME'">
              <b>Se vinculará con {{ who(match) }}</b> {{ when }}.
              <span class="customer-dup__muted">
                {{ match.access === 'NONE'
                  ? 'Las dos fichas dirán «Mismo cliente». No puedes traer sus datos: no ves los clientes de esa sucursal.'
                  : 'Las dos fichas dirán «Mismo cliente». Después podrás traer sus datos y elegir cuáles.' }}
              </span>
            </template>
            <template v-else-if="choiceOf(match) === 'DISTINCT'">
              <b>Es otro cliente:</b> {{ who(match) }}.
              <span class="customer-dup__muted">No volveremos a preguntar por este par; las dos fichas dirán que son distintos.</span>
            </template>
            <template v-else>
              <b>Decidir después:</b> {{ who(match) }}.
              <span class="customer-dup__muted">Queda en Posibles duplicados; nada se vincula solo.</span>
            </template>
          </p>
          <button
            type="button"
            class="customer-dup__link"
            :aria-label="`${choiceOf(match) === 'SAME' ? 'Cambiar' : 'Deshacer'}: volver a preguntar por ${who(match)}`"
            @click="emit('choose', match, null)"
          >
            <UIcon name="i-lucide-undo-2" class="size-3.5" aria-hidden="true" />
            {{ choiceOf(match) === 'SAME' ? 'Cambiar' : 'Deshacer' }}
          </button>
        </div>

        <template v-else>
          <div class="customer-dup__top">
            <span class="customer-dup__tile" :data-muted="match.access === 'NONE' ? 'true' : undefined" aria-hidden="true">
              {{ initial(match.branchName) }}
            </span>
            <div class="min-w-0 flex-1">
              <p class="customer-dup__why">{{ matchReason(match) }}</p>
              <p v-if="match.access === 'NONE'" class="customer-dup__lock">
                <UIcon name="i-lucide-lock" class="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                <span>No puedes ver los clientes de {{ match.branchName }}: solo ves el nombre y la sucursal. Puedes vincularlo, pero no traer sus datos.</span>
              </p>
              <p v-else-if="match.decision === 'PENDING'" class="customer-dup__sub">Ya estaba en Posibles duplicados, sin decidir.</p>
            </div>
          </div>
          <p v-if="canAnswer && !answerable(match)" class="customer-dup__lock customer-dup__indent" data-testid="duplicate-unanswerable">
            <UIcon name="i-lucide-circle-alert" class="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            <span>No se puede responder sobre esta coincidencia: la revisión no trajo cómo identificarla. Vuelve a escribir el dato para revisar otra vez.</span>
          </p>
          <div
            v-else-if="canAnswer"
            class="customer-dup__ask"
            role="group"
            :aria-label="`¿${who(match)} es la misma persona?`"
          >
            <span class="customer-dup__q">¿Es la misma persona?</span>
            <UButton
              color="neutral"
              variant="outline"
              icon="i-lucide-user-check"
              class="min-h-11 justify-center max-sm:whitespace-normal max-sm:px-2"
              data-testid="duplicate-same"
              :disabled="!match.linkable"
              :aria-describedby="match.linkable ? undefined : `${uid}-${matchKey(match)}-nolink`"
              @click="emit('choose', match, 'SAME')"
            >Es el mismo</UButton>
            <UButton
              color="neutral"
              variant="outline"
              icon="i-lucide-user-x"
              class="min-h-11 justify-center max-sm:whitespace-normal max-sm:px-2"
              data-testid="duplicate-distinct"
              @click="emit('choose', match, 'DISTINCT')"
            >Es otro cliente</UButton>
            <UButton
              color="neutral"
              variant="ghost"
              icon="i-lucide-clock"
              class="min-h-11 justify-center customer-dup__wide max-sm:whitespace-normal"
              data-testid="duplicate-later"
              @click="emit('choose', match, 'LATER')"
            >Decidir después</UButton>
            <p
              v-if="!match.linkable"
              :id="`${uid}-${matchKey(match)}-nolink`"
              class="customer-dup__lock customer-dup__wide"
              data-testid="duplicate-not-linkable"
            >
              <UIcon name="i-lucide-lock" class="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
              <span>Ya está vinculado con otro cliente de esta sucursal: no se puede marcar como el mismo. Puedes marcarlo como otro cliente o decidir después.</span>
            </p>
          </div>
        </template>
      </li>
    </ul>
  </div>
</template>

<style scoped>
/* Board 01 `.mp`: one 12px-radius surface, an info strip that says what happened, matches split by
 * hairlines (never a card per match). */
.customer-dup {
  margin-top: 8px;
  overflow: hidden;
  border: 1px solid var(--hf-border);
  border-radius: var(--hf-radius-card);
  background: var(--hf-surface);
  font-size: 13px;
  line-height: 1.45;
  color: var(--hf-ink);
}

.customer-dup__head {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 10px 14px;
  border-bottom: 1px solid var(--hf-border);
  background: var(--hf-active-soft);
}

.customer-dup__head b {
  font-weight: 600;
  color: var(--hf-heading);
}

.customer-dup__head-icon {
  margin-top: 1px;
  width: 16px;
  height: 16px;
  flex-shrink: 0;
  color: var(--hf-active);
}

.customer-dup__item {
  display: grid;
  gap: 10px;
  padding: 12px 14px;
}

.customer-dup__item + .customer-dup__item {
  border-top: 1px solid var(--hf-border);
}

.customer-dup__top {
  display: flex;
  align-items: flex-start;
  gap: 10px;
}

.customer-dup__tile {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  flex-shrink: 0;
  border-radius: var(--hf-radius-control);
  background: var(--hf-active-soft);
  color: var(--hf-active);
  font-weight: 600;
  font-size: 13px;
}

.customer-dup__tile[data-muted='true'] {
  background: var(--hf-surface-muted);
  color: var(--hf-muted);
}

.customer-dup__why {
  font-size: 14px;
  line-height: 1.4;
  font-weight: 600;
  color: var(--hf-heading);
  overflow-wrap: anywhere;
}

.customer-dup__sub,
.customer-dup__muted {
  color: var(--hf-muted);
}

.customer-dup__lock {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin-top: 2px;
  font-size: 12px;
  color: var(--hf-muted);
}

.customer-dup__readonly {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  padding: 8px 14px;
  border-bottom: 1px solid var(--hf-border);
  font-size: 12px;
  color: var(--hf-muted);
}

.customer-dup__indent {
  padding-left: 42px;
}

.customer-dup__ask > .customer-dup__lock {
  flex-basis: 100%;
}

.customer-dup__ask {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding-left: 42px;
}

.customer-dup__q {
  margin-right: 4px;
  font-weight: 600;
  color: var(--hf-ink);
}

.customer-dup__done {
  display: flex;
  align-items: flex-start;
  gap: 8px;
}

.customer-dup__done b {
  font-weight: 600;
  color: var(--hf-heading);
}

.customer-dup__done-icon {
  margin-top: 1px;
  width: 16px;
  height: 16px;
  flex-shrink: 0;
  color: var(--hf-muted);
}

.customer-dup__done[data-tone='link'] .customer-dup__done-icon {
  color: var(--hf-active);
}

.customer-dup__link {
  position: relative;
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  gap: 4px;
  min-height: 24px;
  border-radius: var(--hf-radius-control);
  color: var(--hf-action);
  font-weight: 600;
  text-decoration: underline;
  text-underline-offset: 2px;
  cursor: pointer;
}

/* 44px hit area without growing the line (system.md «Link buttons in a table cell»). */
.customer-dup__link::after {
  content: '';
  position: absolute;
  left: 50%;
  top: 50%;
  width: max(100%, 44px);
  height: 44px;
  transform: translate(-50%, -50%);
}

.customer-dup__link:focus-visible {
  outline: 2px solid var(--hf-focus);
  outline-offset: 2px;
}

/* Phones (board 08): «Es el mismo» and «Es otro cliente» in two equal columns, «Decidir después» below. */
@media (max-width: 639px) {
  .customer-dup__ask {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    padding-left: 0;
  }

  .customer-dup__q,
  .customer-dup__ask > :deep(.customer-dup__wide),
  .customer-dup__ask > .customer-dup__wide {
    grid-column: 1 / -1;
  }

  .customer-dup__indent {
    padding-left: 0;
  }
}
</style>
