<script setup lang="ts">
/**
 * bulk-selling T1 (S2, S3, handoff 73 §3, §11) — «Venta a granel» of a saved product.
 *
 * Shown only for a KILOGRAMO / LITRO non-service product (or one that already is bulk). The action
 * («Vender a granel» / «Regresar a unidades») never converts on its own: it opens a dialog that says
 * what happens («12 kg pasan a 12.000 kg; el precio queda por kg») and converts on «Confirmar».
 * Blockers (§3.4) and quantities that are not whole kg (§3.3) stay listed in the dialog.
 * The action needs update:Product; the reading is for everyone who sees the product.
 */
import { computed, watch } from 'vue'
import HfSectionCard from '@/core/shared/components/form/HfSectionCard.vue'
import type { ProductDetail } from '../interfaces/product.types'
import { useProductBulkConversion } from '../composables/useProductBulkConversion'
import { bulkUnitOf, formatBulkQuantity, formatPricePerUnit } from '../utils/bulk'

const props = defineProps<{
  product: ProductDetail
  canUpdate: boolean
}>()

const emit = defineEmits<{ converted: [detail: ProductDetail] }>()

const conversion = useProductBulkConversion(
  () => props.product,
  (detail) => emit('converted', detail),
)
const { isBulk, available, open, submitting, error, preview } = conversion

const unit = computed(() => props.product.displayUnit ?? bulkUnitOf(props.product.unit) ?? 'kg')
const priceLabel = computed(() => formatPricePerUnit(props.product.priceCents, isBulk.value ? unit.value : null))
const stockLabel = computed(() =>
  formatBulkQuantity({
    quantity: props.product.quantity,
    quantityDisplay: props.product.quantityDisplay,
    displayUnit: props.product.displayUnit,
  }),
)

const actionLabel = computed(() => (isBulk.value ? 'Regresar a unidades' : 'Vender a granel'))
const dialogTitle = computed(() => (isBulk.value ? 'Regresar a unidades' : 'Vender a granel'))
const confirmLabel = computed(() => (isBulk.value ? 'Regresar a unidades' : 'Vender a granel'))
const confirmDisabled = computed(() => preview.value?.canConvert === false)

// Audit M3: the dialog opens on its confirm button (a disabled one is skipped), never the ✕. The
// dialog's own auto focus is replaced, then the button is focused once it is in the DOM.
const confirmSelector = '[data-testid="bulk-convert-confirm"]'
function focusConfirm(event: Event) {
  event.preventDefault()
  focusConfirmButton()
}
function focusConfirmButton() {
  const button = document.querySelector<HTMLButtonElement>(confirmSelector)
  if (button && !button.disabled) button.focus()
}
watch(open, (isOpen) => {
  if (isOpen) setTimeout(focusConfirmButton, 0)
})

function onOpenChange(value: boolean) {
  if (!value) conversion.close()
}
</script>

<template>
  <HfSectionCard v-if="available" id="product-bulk" title="Venta a granel" :heading-level="2">
    <div class="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between" data-testid="product-bulk-section">
      <div class="min-w-0 text-sm">
        <template v-if="isBulk">
          <p class="font-medium text-highlighted" data-testid="bulk-status">
            Se vende a granel por {{ unit }}: por peso, por monto o en paquetes.
          </p>
          <p class="mt-1 text-muted">
            Precio <span class="hf-figure text-toned" data-testid="bulk-price">{{ priceLabel }}</span>
            <template v-if="product.useStock">
              · Existencias <span class="hf-figure text-toned" data-testid="bulk-stock">{{ stockLabel }}</span>
            </template>
          </p>
        </template>
        <template v-else>
          <p class="font-medium text-highlighted" data-testid="bulk-status">Se vende por unidad.</p>
          <p class="mt-1 text-muted">
            A granel se vende en fracciones: por peso (0.400 {{ unit }}), por monto ($20) o en paquetes que tú
            armas.
          </p>
        </template>
      </div>
      <UButton
        v-if="canUpdate"
        type="button"
        data-testid="bulk-convert-open"
        color="neutral"
        variant="outline"
        :icon="isBulk ? 'i-lucide-package' : 'i-lucide-scale'"
        class="min-h-11 shrink-0 justify-center"
        @click="conversion.start"
      >{{ actionLabel }}</UButton>
    </div>

    <!-- The packs editor of a bulk product (owner slot). -->
    <div v-if="$slots.default" class="mt-4 border-t border-[var(--hf-border)] pt-4">
      <slot />
    </div>

    <UModal
      :open="open"
      :title="dialogTitle"
      :dismissible="!submitting"
      :close="submitting ? false : { class: 'size-11 justify-center' }"
      :content="{ onOpenAutoFocus: focusConfirm }"
      @update:open="onOpenChange"
    >
      <template #description>
        <span data-testid="bulk-preview-headline">{{ preview?.headline }}</span>
      </template>
      <template #body>
        <div class="flex flex-col gap-3 text-sm">
          <!-- Audit M12: the only explanation of a disabled primary, as one issue checklist. -->
          <div
            v-if="preview && preview.issues.length > 0"
            role="status"
            data-testid="bulk-convert-issues"
            class="rounded-xl border border-[var(--hf-border)] bg-[var(--hf-surface-muted)] p-3 text-[13px]"
          >
            <p class="m-0 font-semibold text-[var(--hf-warning)]">Antes de continuar:</p>
            <ul class="m-0 mt-1 flex list-disc flex-col gap-1 pl-5 text-[var(--hf-ink)]">
              <li v-for="issue in preview.issues" :key="issue">{{ issue }}</li>
            </ul>
          </div>
          <ul v-if="preview" class="m-0 flex list-disc flex-col gap-1 pl-5 text-muted">
            <li v-for="note in preview.notes" :key="note">{{ note }}</li>
          </ul>

          <div
            v-if="error?.type === 'blocked'"
            role="alert"
            class="rounded-lg border border-[var(--hf-warning)] p-3"
            data-testid="bulk-blockers"
          >
            <p class="m-0 font-medium text-highlighted">Primero termina o cancela estos documentos:</p>
            <ul class="m-0 mt-2 flex list-none flex-col gap-2 p-0">
              <li v-for="item in error.items" :key="item.kind" data-testid="bulk-blocker">
                <span class="block text-highlighted">{{ item.title }}</span>
                <span class="block text-muted">{{ item.action }}</span>
                <!-- Audit M12: a way to the documents that block. -->
                <RouterLink
                  v-if="item.kind === 'DRAFT_SALES'"
                  :to="{ name: 'pos-sales' }"
                  data-testid="bulk-blocker-drafts-link"
                  class="inline-flex min-h-11 items-center font-medium text-[var(--hf-action)] underline"
                >Ver ventas en borrador</RouterLink>
              </li>
            </ul>
          </div>
          <div
            v-else-if="error?.type === 'not-whole' || error?.type === 'out-of-range'"
            role="alert"
            class="rounded-lg border border-[var(--hf-warning)] p-3"
            data-testid="bulk-not-whole"
          >
            <p class="m-0 font-medium text-highlighted">
              {{
                error.type === 'not-whole'
                  ? 'Ajusta estas cantidades a un número entero antes de regresar a unidades:'
                  : 'Estas cantidades son demasiado grandes para venderse a granel:'
              }}
            </p>
            <ul class="m-0 mt-2 flex list-disc flex-col gap-1 pl-5">
              <li v-for="item in error.items" :key="item">{{ item }}</li>
            </ul>
          </div>
          <p
            v-else-if="error"
            role="alert"
            class="m-0 text-[var(--hf-danger)]"
            data-testid="bulk-error"
          >{{ error.message }}</p>
        </div>
      </template>
      <template #footer>
        <div class="flex w-full flex-col gap-2 sm:flex-row sm:justify-end sm:gap-3">
          <UButton
            type="button"
            label="Cancelar"
            color="neutral"
            variant="outline"
            :disabled="submitting"
            class="min-h-11 w-full justify-center sm:w-auto"
            @click="conversion.close"
          />
          <UButton
            type="button"
            data-testid="bulk-convert-confirm"
            :label="confirmLabel"
            color="primary"
            :loading="submitting"
            :disabled="confirmDisabled"
            class="min-h-11 w-full justify-center sm:w-auto"
            @click="conversion.confirm"
          />
        </div>
      </template>
    </UModal>
  </HfSectionCard>
</template>
