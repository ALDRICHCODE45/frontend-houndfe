<script setup lang="ts">
import { computed, reactive, shallowRef, watch } from 'vue'
import HfCombobox from '@/core/shared/components/form/HfCombobox.vue'
import type { CostPolicy, OverReceiptPolicy, ReceivingSettings } from '../interfaces/goods-receipt.types'
import { costPolicyHelp, costPolicyLabels, overReceiptHelp, overReceiptLabels } from '../utils/receipt-presentation'
// Handoff 69 §3.4: folio, over-receipt policy and default cost policy of the session branch.
const props = defineProps<{ settings: ReceivingSettings; canUpdate: boolean; disabled?: boolean }>()
const emit = defineEmits<{ save: [settings: ReceivingSettings]; dirty: [value: boolean] }>()
const draft = reactive({
  folioPrefix: props.settings.folioPrefix,
  nextFolioNumber: String(props.settings.nextFolioNumber),
  overReceiptPolicy: props.settings.overReceiptPolicy,
  tolerance: props.settings.overReceiptTolerancePercent === null ? '' : String(props.settings.overReceiptTolerancePercent),
  defaultCostPolicy: props.settings.defaultCostPolicy,
})
const baseline = JSON.stringify(draft)
watch(draft, () => emit('dirty', JSON.stringify(draft) !== baseline), { flush: 'sync' })
const attempted = shallowRef(false)
const locked = computed(() => props.disabled || !props.canUpdate)
const errors = computed(() => {
  const out: Record<string, string> = {}
  if (!/^[A-Za-z0-9-]{0,10}$/.test(draft.folioPrefix)) out.folioPrefix = 'Usa hasta 10 letras, números o guiones.'
  // §3.4: a prefix ending in a digit would collide with another prefix (C3 + 1 = C31 = C + 31).
  else if (/[0-9]$/.test(draft.folioPrefix)) out.folioPrefix = 'El prefijo no puede terminar en número (por ejemplo, usa «C3-»), para que ningún folio choque con otro prefijo.'
  if (!/^[1-9][0-9]{0,8}$/.test(draft.nextFolioNumber)) out.nextFolioNumber = 'Escribe un número entero mayor que cero.'
  // Same range as the backend: 0 to 1000 %.
  if (draft.overReceiptPolicy === 'ALLOW_WITH_TOLERANCE' && !(/^(1000|[1-9]?[0-9]{1,2}|0)$/.test(draft.tolerance) && Number(draft.tolerance) <= 1000)) out.tolerance = 'Escribe un porcentaje entero del 0 al 1000.'
  return out
})
// A field says what is wrong as soon as it is typed in or left, not only on save (T5 polish).
const touched = reactive(new Set<string>())
const touch = (key: string) => { touched.add(key) }
const shown = (key: string) => attempted.value || touched.has(key) ? errors.value[key] : undefined
const invalid = computed(() => Object.keys(errors.value).length > 0)
const preview = computed(() => /^[1-9][0-9]{0,8}$/.test(draft.nextFolioNumber) ? `${draft.folioPrefix}${draft.nextFolioNumber}` : '—')
const overItems = (Object.keys(overReceiptLabels) as OverReceiptPolicy[]).map(value => ({ label: overReceiptLabels[value], value }))
const costItems = (Object.keys(costPolicyLabels) as CostPolicy[]).map(value => ({ label: costPolicyLabels[value], value }))
function pickOver(value: string | string[] | null) {
  if (typeof value !== 'string' || !(value in overReceiptLabels)) return
  draft.overReceiptPolicy = value as OverReceiptPolicy
  // Choosing the tolerance asks for its percentage right away, since save stays disabled without it.
  if (value === 'ALLOW_WITH_TOLERANCE') touch('tolerance')
}
function pickCost(value: string | string[] | null) { if (typeof value === 'string' && value in costPolicyLabels) draft.defaultCostPolicy = value as CostPolicy }
function save() {
  if (locked.value) return
  attempted.value = true
  if (Object.keys(errors.value).length) return
  emit('save', {
    folioPrefix: draft.folioPrefix, nextFolioNumber: Number(draft.nextFolioNumber), overReceiptPolicy: draft.overReceiptPolicy,
    // The tolerance is kept as read when another policy is chosen, so switching back restores it.
    overReceiptTolerancePercent: draft.overReceiptPolicy === 'ALLOW_WITH_TOLERANCE' ? Number(draft.tolerance) : props.settings.overReceiptTolerancePercent,
    defaultCostPolicy: draft.defaultCostPolicy, version: props.settings.version,
  })
}
</script>

<template>
  <form data-testid="receiving-settings-form" class="order-form" novalidate @submit.prevent="save">
    <p v-if="!canUpdate" role="status" class="order-hint">Solo lectura: no tienes permiso para cambiar la configuración de recepciones.</p>
    <fieldset :disabled="locked" class="order-section">
      <h2>Folio</h2>
      <div class="order-grid">
        <label class="order-field">Prefijo
          <input v-model="draft.folioPrefix" data-testid="settings-folio-prefix" type="text" maxlength="10" :aria-invalid="shown('folioPrefix') ? 'true' : undefined" @input="touch('folioPrefix')" @blur="touch('folioPrefix')" />
          <span v-if="shown('folioPrefix')" class="order-warning">{{ shown('folioPrefix') }}</span>
        </label>
        <label class="order-field">Siguiente número
          <input v-model="draft.nextFolioNumber" data-testid="settings-next-folio" type="text" inputmode="numeric" :aria-invalid="shown('nextFolioNumber') ? 'true' : undefined" @input="touch('nextFolioNumber')" @blur="touch('nextFolioNumber')" />
          <span v-if="shown('nextFolioNumber')" class="order-warning">{{ shown('nextFolioNumber') }}</span>
          <span v-else class="order-hint">No puede volver a emitir un folio que ya existe, con este o con otro prefijo.</span>
        </label>
      </div>
      <p class="order-hint">La próxima recepción será la <strong data-testid="settings-folio-preview">{{ preview }}</strong>.</p>
    </fieldset>
    <fieldset :disabled="locked" class="order-section">
      <h2>Recibir más de lo pendiente</h2>
      <label class="order-field">Política
        <HfCombobox data-testid="settings-over-receipt" label="Política de sobre-recepción" :items="overItems" :model-value="draft.overReceiptPolicy" :disabled="locked" @update:model-value="pickOver" />
        <span class="order-hint">{{ overReceiptHelp[draft.overReceiptPolicy] }}</span>
      </label>
      <label v-if="draft.overReceiptPolicy === 'ALLOW_WITH_TOLERANCE'" class="order-field">Tolerancia (%)
        <input v-model="draft.tolerance" data-testid="settings-tolerance" type="text" inputmode="numeric" placeholder="10" :aria-invalid="shown('tolerance') ? 'true' : undefined" @input="touch('tolerance')" @blur="touch('tolerance')" />
        <span v-if="shown('tolerance')" class="order-warning">{{ shown('tolerance') }}</span>
      </label>
    </fieldset>
    <fieldset :disabled="locked" class="order-section">
      <h2>Costo de los productos</h2>
      <label class="order-field">Política de costo predeterminada
        <HfCombobox data-testid="settings-cost-policy" label="Política de costo predeterminada" :items="costItems" :model-value="draft.defaultCostPolicy" :disabled="locked" @update:model-value="pickCost" />
        <span class="order-hint">{{ costPolicyHelp[draft.defaultCostPolicy] }} Cada recepción y cada renglón pueden usar otra.</span>
      </label>
    </fieldset>
    <div v-if="canUpdate" class="order-actions">
      <span v-if="invalid" data-testid="settings-invalid" class="order-hint" role="status">Corrige los datos marcados para guardar.</span>
      <button type="submit" data-testid="settings-save" class="hf-primary-control" :disabled="disabled || invalid">Guardar configuración</button>
    </div>
  </form>
</template>
