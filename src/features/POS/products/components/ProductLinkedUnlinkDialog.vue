<script setup lang="ts">
/**
 * linked-products T5 (S5; artboard 06 «¿Desvincular este producto?»; handoff 75 §6.4):
 * «Desvincular de las demás sucursales». Only this product leaves its group; nothing is deleted or
 * changed in any product, and the other branches stay linked among themselves (with one left, the
 * group dissolves). Not destructive, so the confirmation is the normal primary (only deleting is
 * red, artboard 06). 204 → `unlinked`; 404 PRODUCT_NOT_LINKED → `unlinked` quietly (already out).
 */
import { computed, ref, watch } from 'vue'
import { productLinksApi } from '../api/product-links.api'
import { joinBranchNames } from '../utils/linkedCreate'

const props = defineProps<{
  productId: string
  productName: string
  currentBranchName: string
  /** Names of the other branches of the group. */
  others: readonly string[]
}>()

const open = defineModel<boolean>('open', { default: false })
const emit = defineEmits<{ unlinked: [outcome: { alreadyUnlinked: boolean }] }>()

const busy = ref(false)
const error = ref('')
watch(open, (isOpen) => {
  if (isOpen) error.value = ''
})

const othersText = computed(() => {
  if (props.others.length === 0) return ''
  if (props.others.length === 1) return `El producto de ${props.others[0]} se queda como está, solo deja de estar vinculado.`
  return `${joinBranchNames(props.others)} siguen vinculadas entre sí.`
})

async function confirm() {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    await productLinksApi.unlink(props.productId)
    emit('unlinked', { alreadyUnlinked: false })
    open.value = false
  } catch (failure) {
    const response = (failure as { response?: { status?: number; data?: { error?: unknown; code?: unknown } } })?.response
    const code = response?.data?.error ?? response?.data?.code
    if (code === 'PRODUCT_NOT_LINKED' || response?.status === 404) {
      emit('unlinked', { alreadyUnlinked: true })
      open.value = false
    } else if (response?.status === 403) {
      error.value = `Te falta el permiso «Editar productos» en ${props.currentBranchName}. No se desvinculó.`
    } else {
      error.value = 'No se pudo desvincular. No cambió nada; inténtalo de nuevo en un momento.'
    }
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <UModal
    v-model:open="open"
    class="hf-dialog"
    title="¿Desvincular este producto?"
    :description="`${productName} de ${currentBranchName}.`"
    :dismissible="!busy"
    :content="{ class: 'hf-theme hf-ui sm:max-w-lg' }"
    :ui="{ header: 'shrink-0 pe-14 sm:pe-14' }"
  >
    <template #body>
      <div class="flex flex-col gap-3 text-sm text-[var(--hf-ink)]" data-testid="unlink-dialog">
        <p class="unlink-safe">
          <UIcon name="i-lucide-shield-check" class="mt-px size-4 shrink-0 text-[var(--hf-success)]" aria-hidden="true" />
          <span>
            <span class="font-semibold">No se borra ni cambia nada.</span>
            Precio, stock e historial se quedan como están en cada sucursal.
          </span>
        </p>
        <ul class="flex list-disc flex-col gap-1.5 pl-5">
          <li v-if="othersText">{{ othersText }}</li>
          <li v-if="others.length > 0">
            Al editarlo en {{ currentBranchName }} ya no te preguntaremos si aplicar el cambio en {{ joinBranchNames(others) }}.
          </li>
          <li>Puedes volver a vincularlo desde «Vincular con otras sucursales».</li>
        </ul>
        <p v-if="error" class="flex items-start gap-1.5 text-[13px] font-medium text-[var(--hf-danger)]" role="alert">
          <UIcon name="i-lucide-circle-alert" class="mt-px size-4 shrink-0" aria-hidden="true" />
          {{ error }}
        </p>
      </div>
    </template>

    <template #footer>
      <div class="flex w-full justify-end gap-3">
        <UButton label="Cancelar" color="neutral" variant="outline" class="justify-center" :disabled="busy" @click="open = false" />
        <UButton
          label="Desvincular de las demás"
          color="primary"
          icon="i-lucide-unlink"
          class="hf-primary-control justify-center"
          :loading="busy"
          @click="confirm"
        />
      </div>
    </template>
  </UModal>
</template>

<style scoped>
.unlink-safe {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  padding: 12px;
  border-radius: var(--hf-radius-card);
  background: var(--hf-surface-muted);
}
</style>
