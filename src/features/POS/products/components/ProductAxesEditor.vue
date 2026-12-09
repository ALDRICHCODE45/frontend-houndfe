<script setup lang="ts">
/**
 * ProductAxesEditor — The product's ordered axes (handoff 68 S1): free names, the usual ones
 * offered as suggestion chips (never a fixed list, no visible limit), unique ignoring case and
 * accents. Presentational: the owner keeps the axes and runs every action.
 *
 * Order: drag by the handle (vuedraggable, as in DeliveryRouteReorderPanel) or ↑/↓. With
 * `saveOrder` (a saved product, where reordering recomposes every variant name) moving only
 * proposes the order until «Guardar orden»; «Deshacer orden» puts it back. Without it (nothing
 * saved yet) every move is emitted at once.
 *
 * Events:
 *   add(name) — a valid new name, typed or picked from a suggestion
 *   rename(key, name) — a valid new name for that axis (a case change of itself is allowed)
 *   reorder(keys) — every axis key in the new order
 *   remove(key)
 */
import { computed, ref, shallowRef, watch } from 'vue'
import draggable from 'vuedraggable'
import { axisNameError, unusedSuggestions } from '../utils/variantAxes'

export interface AxisItem {
  key: string
  name: string
}

const props = defineProps<{
  axes: AxisItem[]
  suggestions: readonly string[]
  /** No update rights: everything reads, nothing changes. */
  disabled?: boolean
  /** A saved product: reordering waits for «Guardar orden». */
  saveOrder?: boolean
  /** A request is running: actions wait for it. */
  busy?: boolean
  /** The last server error for an axis action, shown under the list. */
  error?: string
  /** Why a new axis cannot be added yet (e.g. the saved variants have not loaded): add waits, the reason shows. */
  addDisabledReason?: string
}>()

const emit = defineEmits<{
  add: [name: string]
  rename: [key: string, name: string]
  reorder: [keys: string[]]
  remove: [key: string]
}>()

// The local order the drag and ↑/↓ change; reset whenever the owner's axes change.
const ordered = ref<AxisItem[]>([])
watch(
  () => props.axes,
  (axes) => {
    ordered.value = axes.map((axis) => ({ ...axis }))
  },
  { immediate: true, deep: true },
)
const orderChanged = computed(() => ordered.value.some((axis, index) => axis.key !== props.axes[index]?.key))
const locked = computed(() => Boolean(props.disabled || props.busy))

const names = computed(() => props.axes.map((axis) => axis.name))
const chips = computed(() => unusedSuggestions(props.suggestions, names.value))

const newName = shallowRef('')
const nameError = shallowRef('')
const editingKey = shallowRef<string | null>(null)
const editingName = shallowRef('')

const addBlocked = computed(() => Boolean(props.busy || props.addDisabledReason))

function submitNew(name: string = newName.value) {
  if (addBlocked.value) return
  const error = axisNameError(name, names.value)
  if (error) {
    nameError.value = error
    return
  }
  nameError.value = ''
  emit('add', name.trim())
  newName.value = ''
}

function startRename(axis: AxisItem) {
  editingKey.value = axis.key
  editingName.value = axis.name
  nameError.value = ''
}

function cancelRename() {
  editingKey.value = null
  nameError.value = ''
}

function submitRename() {
  const key = editingKey.value
  const current = props.axes.find((axis) => axis.key === key)
  if (!key || !current) return
  const others = props.axes.filter((axis) => axis.key !== key).map((axis) => axis.name)
  const error = axisNameError(editingName.value, others)
  if (error) {
    nameError.value = error
    return
  }
  const name = editingName.value.trim()
  cancelRename()
  if (name !== current.name) emit('rename', key, name)
}

function emitOrderIfImmediate() {
  if (!props.saveOrder && orderChanged.value) emit('reorder', ordered.value.map((axis) => axis.key))
}

function move(index: number, direction: -1 | 1) {
  const target = index + direction
  if (target < 0 || target >= ordered.value.length) return
  const next = [...ordered.value]
  const [moved] = next.splice(index, 1)
  if (!moved) return
  next.splice(target, 0, moved)
  ordered.value = next
  emitOrderIfImmediate()
}

function saveOrder() {
  if (orderChanged.value) emit('reorder', ordered.value.map((axis) => axis.key))
}

function undoOrder() {
  ordered.value = props.axes.map((axis) => ({ ...axis }))
}
</script>

<template>
  <section class="product-axes" data-testid="product-axes-editor" aria-labelledby="product-axes-title">
    <div class="product-axes__head">
      <h3 id="product-axes-title" class="product-axes__title">Ejes</h3>
      <p class="product-axes__hint">
        Cada eje es una característica de tus variantes y cada variante lleva un valor por eje.
        El nombre de la variante se arma solo con esos valores, en este orden.
      </p>
    </div>

    <draggable
      v-if="ordered.length > 0"
      v-model="ordered"
      item-key="key"
      tag="ul"
      handle=".product-axes__handle"
      ghost-class="opacity-50"
      class="product-axes__list"
      :disabled="locked"
      @change="emitOrderIfImmediate"
    >
      <template #item="{ element: axis, index }">
        <li class="product-axes__row" data-testid="axis-row">
          <span class="product-axes__handle" aria-hidden="true">⋮⋮</span>
          <template v-if="editingKey === axis.key">
            <UInput
              v-model="editingName"
              :aria-label="`Nuevo nombre de ${axis.name}`"
              :maxlength="50"
              class="product-axes__name-input"
              @keydown.enter.prevent="submitRename"
              @keydown.esc.prevent="cancelRename"
            />
            <UButton size="sm" label="Guardar" aria-label="Guardar nombre" color="primary" @click="submitRename" />
            <UButton size="sm" label="Cancelar" color="neutral" variant="ghost" @click="cancelRename" />
          </template>
          <template v-else>
            <span class="product-axes__name">{{ axis.name }}</span>
            <UButton
              size="xs"
              color="neutral"
              variant="ghost"
              icon="i-lucide-pencil"
              :aria-label="`Renombrar ${axis.name}`"
              :disabled="locked"
              @click="startRename(axis)"
            />
          </template>
          <UButton
            size="xs"
            color="neutral"
            variant="ghost"
            icon="i-lucide-arrow-up"
            :aria-label="`Subir ${axis.name}`"
            :disabled="locked || index === 0"
            @click="move(index, -1)"
          />
          <UButton
            size="xs"
            color="neutral"
            variant="ghost"
            icon="i-lucide-arrow-down"
            :aria-label="`Bajar ${axis.name}`"
            :disabled="locked || index === ordered.length - 1"
            @click="move(index, 1)"
          />
          <UButton
            size="xs"
            color="error"
            variant="ghost"
            icon="i-lucide-trash-2"
            :aria-label="`Quitar ${axis.name}`"
            :disabled="locked"
            @click="emit('remove', axis.key)"
          />
        </li>
      </template>
    </draggable>
    <p v-else class="product-axes__empty">
      Sin ejes: cada variante tiene solo su nombre. Agrega un eje para darles un valor por característica.
    </p>

    <div v-if="saveOrder && orderChanged" class="product-axes__order-actions">
      <UButton size="sm" label="Guardar orden" color="primary" :loading="busy" @click="saveOrder" />
      <UButton size="sm" label="Deshacer orden" color="neutral" variant="ghost" :disabled="busy" @click="undoOrder" />
    </div>

    <template v-if="!disabled">
      <div class="product-axes__add">
        <UInput
          v-model="newName"
          aria-label="Nombre del eje nuevo"
          placeholder="Ej: Talla, Sabor, Aroma…"
          :maxlength="50"
          class="product-axes__name-input"
          @keydown.enter.prevent="submitNew()"
        />
        <UButton
          label="Agregar eje"
          icon="i-lucide-plus"
          color="neutral"
          variant="outline"
          :disabled="addBlocked"
          @click="submitNew()"
        />
      </div>
      <p v-if="addDisabledReason" class="product-axes__hint" data-testid="axis-add-blocked">{{ addDisabledReason }}</p>
      <div v-if="chips.length > 0" class="product-axes__suggestions" data-testid="axis-suggestions">
        <span class="product-axes__suggestions-label">Sugerencias:</span>
        <UButton
          v-for="chip in chips"
          :key="chip"
          size="xs"
          color="neutral"
          variant="soft"
          :label="chip"
          :disabled="addBlocked"
          @click="submitNew(chip)"
        />
      </div>
    </template>

    <p v-if="nameError" class="product-axes__error" role="alert" data-testid="axis-name-error">{{ nameError }}</p>
    <p v-if="error" class="product-axes__error" role="alert" data-testid="axes-server-error">{{ error }}</p>
  </section>
</template>

<style scoped>
.product-axes { display: grid; gap: 10px; }
.product-axes__head { display: grid; gap: 2px; }
.product-axes__title { font-size: 14px; font-weight: 600; color: var(--hf-heading); }
.product-axes__hint,
.product-axes__empty,
.product-axes__suggestions-label { font-size: 12px; color: var(--hf-muted); }
.product-axes__list { display: grid; gap: 6px; }
.product-axes__row {
  display: flex;
  align-items: center;
  gap: 6px;
  border: 1px solid var(--hf-border);
  border-radius: var(--hf-radius-control);
  background: var(--hf-surface);
  padding: 4px 8px;
}
.product-axes__handle { cursor: grab; color: var(--hf-muted); user-select: none; }
.product-axes__name { flex: 1; min-width: 0; font-weight: 600; overflow-wrap: anywhere; }
.product-axes__name-input { flex: 1; min-width: 0; }
.product-axes__add { display: flex; gap: 8px; align-items: center; }
.product-axes__suggestions { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.product-axes__order-actions { display: flex; gap: 8px; }
.product-axes__error { font-size: 12px; color: var(--hf-danger); }
</style>
