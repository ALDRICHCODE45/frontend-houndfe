<script setup lang="ts">
import { ref } from 'vue'
import SaleCommentSlideover from './SaleCommentSlideover.vue'

declare const useToast: () => {
  add: (options: {
    title: string
    description?: string
    color?: 'success' | 'error' | 'warning' | 'primary' | 'neutral'
  }) => void
}

const props = defineProps<{
  isPending?: boolean
  /**
   * Optional teleport boundary marker forwarded to the owned comment
   * slideover. Absent by default, which preserves the previous `ui` value.
   */
  portalClass?: string
  onSubmit: (payload: { body: string }) => Promise<unknown>
}>()

const toast = useToast()
const open = ref(false)

function openInput() {
  open.value = true
}

async function handleSubmit(payload: { body: string }) {
  try {
    await props.onSubmit(payload)
    open.value = false
  } catch (error) {
    // VENTAS-12 / D5: a 403 means the role lacks the comment permission (granted by the backend).
    const forbidden = (error as { response?: { status?: number } } | null)?.response?.status === 403
    if (forbidden) {
      toast.add({
        title: 'No se pudo guardar el comentario',
        description: 'Tu rol no tiene permiso para comentar ventas. Pide a un administrador que te lo asigne.',
        color: 'error',
      })
      return
    }
    toast.add({ title: 'Error', description: 'No se pudo guardar el comentario', color: 'error' })
  }
}
</script>

<template>
  <div class="mt-3" data-testid="sale-comment-input">
    <UButton
      variant="outline"
      color="neutral"
      size="sm"
      icon="i-lucide-message-circle-plus"
      data-testid="comment-open"
      @click="openInput"
    >
      Agregar comentario
    </UButton>

    <SaleCommentSlideover
      v-model:open="open"
      :is-pending="isPending"
      :portal-class="portalClass"
      @submit="handleSubmit"
    />
  </div>
</template>
