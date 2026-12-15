<script setup lang="ts">
/**
 * ODD move-user-customer T4 (doc 80 §4.4 @ backend 7cef17cf): charging a draft whose customer moved to
 * another branch answers 409 CUSTOMER_MOVED. Nothing was charged: this says where the customer went
 * and offers the two ways out on THIS draft — «Cambiar cliente» (the picker) or «Quitar cliente» —
 * after which the cashier charges again. The dialog never changes anything by itself.
 */
import { computed } from 'vue'

const props = defineProps<{
  open: boolean
  customerName: string | null
  branchName: string | null
  /** «Quitar cliente» is running. */
  busy?: boolean
  portalClass?: string
}>()

const emit = defineEmits<{ 'update:open': [open: boolean]; change: []; remove: [] }>()

const where = computed(() => props.branchName ?? 'otra sucursal')
const who = computed(() => props.customerName ?? 'Este cliente')
</script>

<template>
  <UModal
    class="hf-dialog"
    :open="open"
    :title="`El cliente se movió a ${where}`"
    description="No se cobró nada."
    :dismissible="!busy"
    :content="{ class: 'sm:max-w-md' }"
    :ui="{ content: ['hf-theme hf-ui', portalClass].filter(Boolean).join(' '), header: 'shrink-0 pe-14' }"
    @update:open="emit('update:open', $event)"
  >
    <template #body>
      <div class="grid gap-2" role="alert" data-testid="sale-customer-moved">
        <p class="text-sm text-(--hf-ink)">
          <b class="font-semibold text-(--hf-heading)">{{ who }}</b> ahora es cliente de {{ where }} y ya no se le puede vender aquí.
        </p>
        <p class="text-sm text-(--hf-muted)">Cambia el cliente de esta venta o quítalo, y vuelve a cobrar.</p>
      </div>
    </template>
    <template #footer>
      <div class="flex w-full flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <UButton
          color="neutral"
          variant="outline"
          icon="i-lucide-user-x"
          class="min-h-11 justify-center"
          :loading="busy"
          :disabled="busy"
          data-testid="sale-customer-moved-remove"
          @click="emit('remove')"
        >
          Quitar cliente
        </UButton>
        <UButton
          class="hf-primary-control min-h-11 justify-center"
          icon="i-lucide-user-round-search"
          :disabled="busy"
          data-testid="sale-customer-moved-change"
          @click="emit('change')"
        >
          Cambiar cliente
        </UButton>
      </div>
    </template>
  </UModal>
</template>
