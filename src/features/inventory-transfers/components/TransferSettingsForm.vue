<script setup lang="ts">
import { computed, reactive, shallowRef, watch } from 'vue'
import HfSegmented from '@/core/shared/components/form/HfSegmented.vue'
import HfRadioCards from '@/core/shared/components/selection/HfRadioCards.vue'
import HfSwitchRow from '@/core/shared/components/selection/HfSwitchRow.vue'
import type { CopyPolicy, TransferCostPolicy, TransferSettings } from '../interfaces/transfer.types'
import { costPolicyLabels } from '../utils/transfer-presentation'

// Handoff 71 §6 and design 01 «Configuración»: what happens when receiving, the folio of what this branch sends, and
// when a transfer counts as stuck. Full replacement; every choice can be changed back.
const props = defineProps<{ settings: TransferSettings; canUpdate: boolean; disabled?: boolean; branchName?: string }>()
const emit = defineEmits<{ save: [settings: TransferSettings]; dirty: [value: boolean]; discard: [] }>()
const draft = reactive({
  copyPolicy: props.settings.copyPolicy,
  copyPrices: props.settings.copyPrices,
  costPolicy: props.settings.costPolicy,
  folioPrefix: props.settings.folioPrefix,
  nextFolioNumber: String(props.settings.nextFolioNumber),
  staleDays: String(props.settings.staleDays),
})
const baseline = JSON.stringify(draft)
const dirty = computed(() => JSON.stringify(draft) !== baseline)
watch(dirty, value => emit('dirty', value), { flush: 'sync' })
const attempted = shallowRef(false)
const locked = computed(() => props.disabled || !props.canUpdate)
const errors = computed(() => {
  const out: Record<string, string> = {}
  if (!/^[A-Za-z0-9-]{0,10}$/.test(draft.folioPrefix)) out.folioPrefix = 'Usa hasta 10 letras, números o guiones.'
  // §6: a prefix ending in a digit would collide with another prefix (T3 + 1 = T31 = T + 31).
  else if (/[0-9]$/.test(draft.folioPrefix)) out.folioPrefix = 'El prefijo no puede terminar en número (por ejemplo, usa «T3-»), para que ningún folio choque con otro.'
  if (!/^[1-9][0-9]{0,8}$/.test(draft.nextFolioNumber)) out.nextFolioNumber = 'Escribe un número entero mayor que cero.'
  if (!/^[1-9][0-9]{0,2}$/.test(draft.staleDays) || Number(draft.staleDays) > 365) out.staleDays = 'Escribe de 1 a 365 días.'
  return out
})
const touched = reactive(new Set<string>())
const touch = (key: string) => { touched.add(key) }
const shown = (key: string) => attempted.value || touched.has(key) ? errors.value[key] : undefined
const preview = computed(() => /^[1-9][0-9]{0,8}$/.test(draft.nextFolioNumber) ? `${draft.folioPrefix}${draft.nextFolioNumber}` : '—')
const copyItems = [
  { value: 'ASK', label: 'Preguntar en cada uno', description: 'Al recibir eliges: usar el que ya tienes, crear copia o guardarlo en otro producto.' },
  { value: 'AUTO', label: 'Crear copia automáticamente', description: 'Recibes sin tocar nada; puedes cambiar la propuesta si quieres.' },
]
const costItems = (Object.keys(costPolicyLabels) as TransferCostPolicy[]).map(value => ({ label: costPolicyLabels[value], value }))
const costHelp: Record<TransferCostPolicy, string> = {
  LAST_COST: 'El costo del producto pasa a ser el costo de la sucursal que envía.',
  WEIGHTED_AVERAGE: 'El costo se promedia con el que ya tenías, según las piezas.',
  KEEP: 'El costo del producto no cambia al recibir.',
}
function pickCopy(value: string) { if (value === 'ASK' || value === 'AUTO') draft.copyPolicy = value as CopyPolicy }
function pickCost(value: string | string[] | null) { if (typeof value === 'string' && value in costPolicyLabels) draft.costPolicy = value as TransferCostPolicy }
function save() {
  if (locked.value) return
  attempted.value = true
  if (Object.keys(errors.value).length) return
  emit('save', {
    folioPrefix: draft.folioPrefix, nextFolioNumber: Number(draft.nextFolioNumber), staleDays: Number(draft.staleDays),
    copyPolicy: draft.copyPolicy, copyPrices: draft.copyPrices, costPolicy: draft.costPolicy, version: props.settings.version,
  })
}
</script>

<template>
  <form data-testid="transfer-settings-form" class="tr-settings" novalidate @submit.prevent="save">
    <p v-if="!canUpdate" role="status" class="order-hint">Solo lectura: no tienes permiso para cambiar la configuración de traspasos.</p>
    <p v-if="branchName" class="order-hint">{{ branchName }} · aplica solo a esta sucursal.</p>
    <fieldset :disabled="locked" class="tr-settings-section order-section">
      <h3>Al recibir</h3>
      <p>Qué pasa cuando llega un producto que no existe en esta sucursal.</p>
      <HfRadioCards :items="copyItems" :model-value="draft.copyPolicy" label="Productos que no existen aquí" :disabled="locked" @update:model-value="pickCopy" />
      <HfSwitchRow v-model="draft.copyPrices" label="Copiar precios del origen" description="La copia nueva trae las listas de precios y los escalones de la sucursal que envía." show-state on-label="Activado" off-label="Desactivado" :disabled="locked" />
      <div class="order-field">
        <span id="transfer-cost-label">Costo al recibir</span>
        <HfSegmented :items="costItems" :model-value="draft.costPolicy" labelledby="transfer-cost-label" label="Costo al recibir" :disabled="locked" @update:model-value="pickCost" />
        <span class="order-hint">{{ costHelp[draft.costPolicy] }}</span>
      </div>
    </fieldset>
    <fieldset :disabled="locked" class="tr-settings-section order-section">
      <h3>Al enviar</h3>
      <p>El folio se asigna al crear el borrador.</p>
      <div class="order-grid">
        <label class="order-field">Prefijo del folio
          <input v-model="draft.folioPrefix" data-testid="settings-folio-prefix" type="text" maxlength="10" :aria-invalid="shown('folioPrefix') ? 'true' : undefined" @input="touch('folioPrefix')" @blur="touch('folioPrefix')" />
          <span v-if="shown('folioPrefix')" class="order-warning">{{ shown('folioPrefix') }}</span>
        </label>
        <label class="order-field">Siguiente número
          <input v-model="draft.nextFolioNumber" data-testid="settings-next-folio" type="text" inputmode="numeric" :aria-invalid="shown('nextFolioNumber') ? 'true' : undefined" @input="touch('nextFolioNumber')" @blur="touch('nextFolioNumber')" />
          <span v-if="shown('nextFolioNumber')" class="order-warning">{{ shown('nextFolioNumber') }}</span>
          <span v-else class="order-hint">El próximo traspaso será {{ preview }}.</span>
        </label>
      </div>
    </fieldset>
    <fieldset :disabled="locked" class="tr-settings-section order-section">
      <h3>Atorados</h3>
      <p>Resalta los traspasos que llevan tiempo en «Enviado» sin recibirse.</p>
      <label class="order-field" style="max-width: 220px">Días en «Enviado»
        <input v-model="draft.staleDays" data-testid="settings-stale-days" type="text" inputmode="numeric" :aria-invalid="shown('staleDays') ? 'true' : undefined" @input="touch('staleDays')" @blur="touch('staleDays')" />
        <span v-if="shown('staleDays')" class="order-warning">{{ shown('staleDays') }}</span>
      </label>
    </fieldset>
    <div v-if="canUpdate" class="tr-settings-foot">
      <span class="order-hint" role="status">{{ dirty ? 'Cambios sin guardar' : 'Sin cambios' }}</span>
      <UButton type="button" color="neutral" variant="ghost" :disabled="disabled" @click="emit('discard')">Descartar</UButton>
      <button type="submit" data-testid="settings-save" class="hf-primary-control" :disabled="disabled || !dirty">Guardar</button>
    </div>
  </form>
</template>
