<script setup lang="ts">
import { computed, nextTick, reactive, shallowRef, useTemplateRef, watch } from 'vue'
import type { SupplierInput } from '../interfaces/supplier.types'
const NAME_MAX = 200
const TERMS_MAX = 4000
/** A supplier that already carries the typed name (D28: warn, but allow). */
export interface SupplierNamesake { displayName: string; status: 'ACTIVE' | 'ARCHIVED' }
const props = defineProps<{ initial: SupplierInput; disabled?: boolean; editing?: boolean; findDuplicate?: (name: string) => Promise<SupplierNamesake | null> }>()
const emit = defineEmits<{ save: [input: SupplierInput]; dirty: [value: boolean] }>()
// The parent mounts a fresh form per explicit open; background reads never
// replace this local buffer or silently advance its expected version.
const form = reactive({ displayName: props.initial.displayName, termsText: props.initial.termsText ?? '' })
const errors = reactive({ displayName: '', termsText: '' })
const nameInput = useTemplateRef<HTMLInputElement>('nameInput')
const termsInput = useTemplateRef<HTMLTextAreaElement>('termsInput')
const nameLength = computed(() => [...form.displayName].length)
const termsLength = computed(() => [...form.termsText].length)
// A counter only earns its place from 90% of the limit.
const nearLimit = (length: number, max: number) => length >= max * 0.9
const formatCount = (length: number, max: number) => `${length.toLocaleString('es-MX')} / ${max.toLocaleString('es-MX')}`
// Names are compared the way people read them: case, surrounding and repeated spaces do not count.
const normalized = (name: string) => name.trim().replace(/\s+/g, ' ').toLocaleLowerCase('es-MX')
const duplicate = shallowRef<SupplierNamesake | null>(null)
let acknowledged: string | null = null
const checking = shallowRef(false)
watch(() => form.displayName, () => {
  if (errors.displayName && nameError() === '') errors.displayName = ''
  if (duplicate.value && normalized(form.displayName) !== acknowledged) duplicate.value = null
})
watch(() => form.termsText, () => { if (errors.termsText && termsLength.value <= TERMS_MAX) errors.termsText = '' })
// COMPRAS-09: the panel asks before closing while something typed would be lost.
watch(form, () => emit('dirty', form.displayName !== props.initial.displayName || form.termsText !== (props.initial.termsText ?? '')), { flush: 'sync' })
function nameError(): string {
  if (!form.displayName.trim()) return 'Escribe el nombre del proveedor.'
  if (nameLength.value > NAME_MAX) return `El nombre admite hasta 200 caracteres; tiene ${nameLength.value.toLocaleString('es-MX')}.`
  return ''
}
const duplicateText = computed(() => duplicate.value
  ? `Ya existe un proveedor llamado «${duplicate.value.displayName}»${duplicate.value.status === 'ARCHIVED' ? ' (archivado)' : ''}. Puedes ${props.editing ? 'guardarlo' : 'crearlo'} de todos modos, pero al elegir proveedor se verán dos con el mismo nombre.`
  : '')
const submitLabel = computed(() => props.disabled || checking.value ? 'Espera…' : duplicate.value ? (props.editing ? 'Guardar de todos modos' : 'Crear de todos modos') : props.editing ? 'Guardar cambios' : 'Crear proveedor')
async function submit() {
  if (props.disabled || checking.value) return
  // COMPRAS-10: one message per cause, under its field, which is marked and focused.
  errors.displayName = nameError()
  errors.termsText = termsLength.value > TERMS_MAX ? 'Las condiciones admiten hasta 4000 caracteres.' : ''
  if (errors.displayName || errors.termsText) {
    await nextTick()
    ;(errors.displayName ? nameInput.value : termsInput.value)?.focus()
    return
  }
  const name = normalized(form.displayName)
  const changed = name !== normalized(props.initial.displayName)
  if (props.findDuplicate && changed && acknowledged !== name) {
    checking.value = true
    try {
      const found = await props.findDuplicate(form.displayName)
      if (found && normalized(form.displayName) === name) {
        acknowledged = name
        duplicate.value = found
        return
      }
    } catch {
      // The warning is a courtesy: a failed lookup never blocks saving.
    } finally {
      checking.value = false
    }
  }
  emit('save', { displayName: form.displayName, termsText: form.termsText === '' ? null : form.termsText, status: props.initial.status })
}
</script>

<template>
  <form class="supplier-form" novalidate @submit.prevent="submit">
    <div class="supplier-field">
      <label for="supplier-name">Nombre del proveedor <span aria-hidden="true">*</span></label>
      <input id="supplier-name" ref="nameInput" v-model="form.displayName" name="displayName" autocomplete="organization" :disabled="disabled" aria-required="true" :aria-invalid="errors.displayName ? 'true' : undefined" :aria-describedby="errors.displayName ? 'supplier-name-error' : undefined" />
      <p v-if="errors.displayName" id="supplier-name-error" role="alert" class="supplier-field-error">{{ errors.displayName }}</p>
      <p v-if="nearLimit(nameLength, NAME_MAX)" data-field="displayName" class="supplier-count" :class="{ 'at-limit': nameLength >= NAME_MAX }" aria-live="polite">{{ formatCount(nameLength, NAME_MAX) }}</p>
    </div>
    <div class="supplier-field">
      <label for="supplier-terms">Condiciones acordadas <span class="optional">(opcional)</span></label>
      <textarea id="supplier-terms" ref="termsInput" v-model="form.termsText" name="termsText" rows="6" :disabled="disabled" :aria-invalid="errors.termsText ? 'true' : undefined" :aria-describedby="errors.termsText ? 'supplier-terms-error' : undefined" />
      <p v-if="errors.termsText" id="supplier-terms-error" role="alert" class="supplier-field-error">{{ errors.termsText }}</p>
      <p v-if="nearLimit(termsLength, TERMS_MAX)" data-field="termsText" class="supplier-count" :class="{ 'at-limit': termsLength >= TERMS_MAX }" aria-live="polite">{{ formatCount(termsLength, TERMS_MAX) }}</p>
    </div>
    <p v-if="duplicate" data-testid="supplier-duplicate" role="status" class="supplier-validation">{{ duplicateText }}</p>
    <div class="supplier-form-actions">
      <button type="submit" class="hf-primary-control" :disabled="disabled || checking">{{ submitLabel }}</button>
    </div>
  </form>
</template>

<style scoped>
.supplier-form { display: grid; gap: 24px; color: var(--hf-ink); }
.supplier-field { display: grid; gap: 8px; min-width: 0; }
.supplier-field label { font-weight: 600; font-size: 14px; }
.supplier-field input, .supplier-field textarea { width: 100%; min-height: 44px; padding: 10px 12px; border: 1px solid var(--hf-border); border-radius: var(--hf-radius-control); background: var(--hf-field); color: var(--hf-ink); font: inherit; }
.supplier-field textarea { resize: vertical; }
.supplier-field input:hover:not(:disabled), .supplier-field textarea:hover:not(:disabled) { border-color: var(--hf-field-border); }
.optional { color: var(--hf-muted); font-size: 13px; }
.supplier-count { font-size: 12px; font-weight: 600; color: var(--hf-warning); text-align: right; }
.supplier-count.at-limit { color: var(--hf-danger); }
.supplier-validation { color: var(--hf-warning); background: var(--hf-warning-soft); padding: 12px; border-radius: 6px; }
.supplier-field-error { color: var(--hf-danger); font-size: 13px; font-weight: 600; }
.supplier-field input[aria-invalid='true'], .supplier-field textarea[aria-invalid='true'] { border-color: var(--hf-danger); box-shadow: 0 0 0 1px var(--hf-danger); }
.supplier-form-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 12px; border-top: 1px solid var(--hf-border); padding-top: 20px; }
.supplier-field input:focus-visible, .supplier-field textarea:focus-visible, button:focus-visible { outline: 2px solid var(--hf-focus); outline-offset: 2px; }
button:disabled, input:disabled, textarea:disabled { opacity: .6; cursor: not-allowed; }
</style>
