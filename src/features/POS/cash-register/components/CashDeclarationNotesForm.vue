<script setup lang="ts">
/**
 * Append-only explanation after the blind declaration was submitted.
 *
 * The declaration itself can never be replaced: there is no "new blind count"
 * affordance, only a new immutable notes revision.
 *
 * Direction A: a multi-line note field; a failed attempt shows ONE summary
 * (role="alert", focused, linking to the field) and the same message under the
 * field; a server error lives in the summary only; a settled submit without
 * error is announced in a polite status.
 */
import { computed, nextTick, ref, useId, useTemplateRef, watch } from 'vue'
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import { formatShortDateTime } from '@/core/shared/utils/dateTime.utils'
import { channelReconciliation, latestCount } from '../composables/cashRules'
import type { CashSessionDetail } from '../interfaces/cash.types'

const props = withDefaults(
  defineProps<{
    disabled?: boolean
    submitting?: boolean
    errorMessage?: string | null
    /** The submitted session: what was declared and the notes saved so far (CAJA-07). */
    detail?: CashSessionDetail | null
    /** The declaration has a difference and no note yet: the verification is blocked (CAJA-02). */
    notesRequired?: boolean
  }>(),
  {
    disabled: false,
    submitting: false,
    errorMessage: null,
    detail: null,
    notesRequired: false,
  },
)

/** Declared amount per channel, from the latest revision (amounts never change). */
const declaredLines = computed(() => {
  const latest = latestCount(props.detail, 'DECLARATION')
  if (!latest) return []
  const labels = new Map(
    channelReconciliation(props.detail).map((row) => [row.channelKey, row.channelLabel]),
  )
  return latest.lines.map((line) => ({
    key: line.channelKey,
    label: labels.get(line.channelKey) ?? line.channelKey,
    cents: line.amountCents,
  }))
})

/** Every note saved with the declaration, oldest first, with its time. */
const savedNotes = computed(() =>
  (props.detail?.counts ?? [])
    .filter((count) => count.kind === 'DECLARATION' && (count.notes ?? '').trim() !== '')
    .sort((a, b) => a.revision - b.revision)
    .map((count) => ({
      id: count.id,
      text: (count.notes ?? '').trim(),
      at: formatShortDateTime(count.createdAt),
      original: count.revision === 1,
    })),
)

const emit = defineEmits<{
  submit: [notes: string]
}>()

const fieldId = `${useId()}-note`
const summary = useTemplateRef<HTMLElement>('summary')
const notes = ref('')
const localError = ref<string | null>(null)
const status = ref('')

async function focusSummary() {
  await nextTick()
  summary.value?.focus()
}

function submit() {
  if (props.disabled) return
  status.value = ''
  const trimmed = notes.value.trim()
  if (!trimmed) {
    localError.value = 'Escribe la nota explicativa antes de enviarla.'
    void focusSummary()
    return
  }
  localError.value = null
  emit('submit', trimmed)
  notes.value = ''
}

watch(
  () => props.errorMessage,
  (message) => {
    if (message) {
      status.value = ''
      void focusSummary()
    }
  },
)

// Success only if no error landed once the command settled (published a few
// microtasks after `submitting` drops).
watch(
  () => props.submitting,
  (now, before) => {
    if (!before || now) return
    setTimeout(() => {
      if (!props.errorMessage) status.value = 'Nota agregada a la declaración.'
    }, 0)
  },
)
</script>

<template>
  <section class="cash-list-section" data-testid="cash-declaration-notes">
    <header class="cash-list-header">
      <h2 class="cash-list-title">Notas de la declaración</h2>
      <p class="cash-list-subtitle cash-meta-wrap">
        Solo se agregan notas; el conteo original no cambia. Si hay diferencia, explícala aquí.
      </p>
    </header>

    <p
      v-if="notesRequired"
      class="cash-note cash-note--warning"
      role="status"
      data-testid="cash-declaration-notes-required"
    >
      <strong>Tu declaración tiene una diferencia y le falta la nota.</strong>
      Escribe qué pasó: sin la nota no se puede verificar el conteo ni cerrar la caja.
    </p>

    <section
      v-if="declaredLines.length > 0"
      class="cash-original"
      aria-labelledby="cash-declaration-declared-title"
      data-testid="cash-declaration-declared"
    >
      <h3 id="cash-declaration-declared-title" class="cash-list-title">Lo que declaraste</h3>
      <dl class="cash-original-lines">
        <div v-for="line in declaredLines" :key="line.key" class="cash-original-line">
          <dt>{{ line.label }}</dt>
          <dd class="cash-fact-value hf-figure">{{ formatCentsMXN(line.cents) }}</dd>
        </div>
      </dl>
    </section>

    <section
      v-if="savedNotes.length > 0"
      aria-labelledby="cash-declaration-saved-title"
      data-testid="cash-declaration-saved-notes"
    >
      <h3 id="cash-declaration-saved-title" class="cash-list-title">Notas guardadas</h3>
      <ul class="flex flex-col gap-2">
        <li
          v-for="note in savedNotes"
          :key="note.id"
          class="cash-meta-wrap"
          data-testid="cash-declaration-note-item"
        >
          <span class="cash-strong">{{ note.at }}{{ note.original ? ' · con la declaración' : '' }}:</span>
          {{ note.text }}
        </li>
      </ul>
    </section>

    <p class="sr-only" role="status" aria-live="polite" data-testid="cash-declaration-notes-status">
      {{ status }}
    </p>

    <form class="cash-form-content flex flex-col gap-4" novalidate @submit.prevent="submit">
      <div
        v-if="localError || errorMessage"
        ref="summary"
        class="cash-err-summary"
        role="alert"
        tabindex="-1"
        data-testid="cash-declaration-notes-summary"
      >
        <p class="cash-err-summary-title">
          <UIcon name="i-lucide-circle-alert" class="size-4 shrink-0" aria-hidden="true" />
          {{ localError ? 'Revisa la nota antes de enviarla' : 'No se pudo agregar la nota' }}
        </p>
        <ul>
          <li v-if="localError">
            <a :href="`#${fieldId}`">{{ localError }}</a>
          </li>
          <li v-if="errorMessage" data-testid="cash-declaration-notes-error">{{ errorMessage }}</li>
        </ul>
      </div>

      <div class="cash-field">
        <label :for="fieldId" class="cash-label">Nota explicativa</label>
        <UTextarea
          :id="fieldId"
          v-model="notes"
          :rows="3"
          autoresize
          class="w-full"
          placeholder="Por ejemplo: faltante de $20.00 por cambio mal entregado en la venta de las 13:40"
          :disabled="disabled"
          :aria-invalid="localError ? 'true' : undefined"
          :aria-describedby="localError ? `${fieldId}-error` : undefined"
          data-testid="cash-declaration-notes-input"
        />
        <p
          v-if="localError"
          :id="`${fieldId}-error`"
          class="cash-inline-error"
          data-testid="cash-declaration-notes-local-error"
        >{{ localError }}</p>
      </div>

      <div class="cash-form-footer">
        <span class="cash-meta-wrap">La nota queda registrada con tu nombre y la hora.</span>
        <UButton
          type="submit"
          :color="notesRequired ? 'primary' : 'neutral'"
          :variant="notesRequired ? 'solid' : 'outline'"
          class="min-h-11"
          :loading="submitting"
          :disabled="disabled || submitting"
          data-testid="cash-declaration-notes-submit"
        >
          Guardar nota
        </UButton>
      </div>
    </form>
  </section>
</template>
