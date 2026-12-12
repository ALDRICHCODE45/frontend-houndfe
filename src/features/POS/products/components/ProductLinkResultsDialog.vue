<script setup lang="ts">
/**
 * linked-products T5 (S5, S6; artboard 06; handoff 75 §6.2): the confirmation of «Vincular N»
 * (what the dryRun says would happen, per group) and then the results of the real POST.
 *
 * Per group, in words: «Se vinculará» (new link, «Se unirá a un grupo existente», «Se unirán dos
 * grupos en uno») or why it is skipped; the variants paired automatically (by what) and the ones
 * left without a pair per branch. After linking: «Vinculado», the skipped reason, or «Falló» with
 * «Reintentar» (that group only), and «Emparejar variantes» where variants were left without pair.
 * Reassures before confirming: linking changes no data (artboard 06 «La gente teme romper datos»).
 */
import { computed } from 'vue'
import type { LinkEntry, LinkPhase } from '../composables/useLinkExisting'
import type { LinkGroupResult } from '../interfaces/product-links.types'
import { joinBranchNames } from '../utils/linkedCreate'
import { linkResultView, variantMatchesView } from '../utils/linkSuggestions'

const props = defineProps<{
  phase: LinkPhase
  entries: readonly LinkEntry[]
  willLink: number
  currentTenantId: string
  currentBranchName: string
  branchName: (tenantId: string) => string
  /** Branch names of a group where the user cannot edit products. */
  noEditIn: (entry: LinkEntry) => string[]
  /** Entry key → branches whose variants were already paired by hand from here. */
  paired?: Readonly<Record<string, readonly string[]>>
}>()

const open = defineModel<boolean>('open', { default: false })
const emit = defineEmits<{ confirm: []; retry: [key: string]; pair: [entry: LinkEntry, tenantId: string] }>()

const confirming = computed(() => props.phase === 'confirm' || props.phase === 'linking')
const busy = computed(() => props.phase === 'linking' || props.phase === 'previewing')

const ICONS = { success: 'i-lucide-circle-check', warning: 'i-lucide-triangle-alert', danger: 'i-lucide-circle-x', neutral: 'i-lucide-circle-minus' } as const
const TONE_CLASS = {
  success: 'text-[var(--hf-success)]',
  warning: 'text-[var(--hf-warning)]',
  danger: 'text-[var(--hf-danger)]',
  neutral: 'text-[var(--hf-muted)]',
} as const

const names = (entry: LinkEntry) => joinBranchNames(entry.group.members.map((member) => props.branchName(member.tenantId)))
const shown = (entry: LinkEntry): LinkGroupResult | null => (confirming.value ? entry.preview : entry.result)

const rows = computed(() =>
  props.entries.map((entry) => {
    const result = shown(entry)
    const view = result ? linkResultView(result, { names: names(entry), noEditIn: props.noEditIn(entry) }) : null
    const matches = result && (result.status === 'WOULD_LINK' || result.status === 'LINKED') ? result.variantMatches : null
    const variants = matches ? variantMatchesView(matches, props.currentTenantId, props.branchName) : null
    const pairable =
      result?.status === 'LINKED' && matches
        ? [...new Set(matches.unmatched.map((ref) => ref.tenantId))].filter(
            (tenantId) => tenantId !== props.currentTenantId && !(props.paired?.[entry.key] ?? []).includes(tenantId),
          )
        : []
    // Unmatched only here: they can still pair with any branch of the group that has variants.
    const pairableHere =
      result?.status === 'LINKED' && matches && pairable.length === 0 && matches.unmatched.some((ref) => ref.tenantId === props.currentTenantId)
        ? [...new Set(matches.matched.flatMap((match) => match.variants.map((ref) => ref.tenantId)))].filter(
            (tenantId) => tenantId !== props.currentTenantId && !(props.paired?.[entry.key] ?? []).includes(tenantId),
          )
        : []
    return { entry, view, variants, pairWith: [...pairable, ...pairableHere] }
  }),
)

const counts = computed(() => {
  const by = (status: LinkGroupResult['status']) => props.entries.filter((entry) => shown(entry)?.status === status).length
  return { linked: by('LINKED'), failed: by('FAILED'), skipped: by('SKIPPED') }
})

const title = computed(() => {
  if (confirming.value) return props.willLink === 1 ? '¿Vincular 1 producto?' : `¿Vincular ${props.willLink} productos?`
  return 'Resultado de la vinculación'
})

const summary = computed(() => {
  const total = props.entries.length
  if (confirming.value) {
    if (props.willLink === 0) return 'No se puede vincular ninguno de los seleccionados. Abajo te decimos por qué.'
    if (props.willLink === total) return total === 1 ? 'Se vinculará el producto seleccionado.' : `Se vincularán los ${total}.`
    return `Se vincularán ${props.willLink} de ${total}; los demás se omiten.`
  }
  const parts = [counts.value.linked === 1 ? 'Se vinculó 1' : `Se vincularon ${counts.value.linked}`]
  if (counts.value.skipped > 0) parts.push(counts.value.skipped === 1 ? '1 se omitió' : `${counts.value.skipped} se omitieron`)
  if (counts.value.failed > 0) parts.push(counts.value.failed === 1 ? '1 falló' : `${counts.value.failed} fallaron`)
  return `${parts.join(', ')}.`
})

const confirmLabel = computed(() => `Vincular ${props.willLink}`)
</script>

<template>
  <UModal
    v-model:open="open"
    class="hf-dialog"
    :title="title"
    :description="currentBranchName"
    :dismissible="!busy"
    :content="{ class: 'hf-theme hf-ui sm:max-w-2xl' }"
    :ui="{ header: 'shrink-0 pe-14 sm:pe-14' }"
  >
    <template #body>
      <div class="flex flex-col gap-4" data-testid="link-results">
        <p class="text-sm font-medium text-[var(--hf-ink)]" role="status">{{ summary }}</p>
        <p v-if="confirming" class="link-reassure">
          <UIcon name="i-lucide-shield-check" class="mt-px size-4 shrink-0 text-[var(--hf-success)]" aria-hidden="true" />
          <span>
            <span class="font-semibold">Vincular no cambia ningún dato.</span>
            Cada sucursal conserva su precio, stock e historial; solo podrás aplicar cambios en las dos y ver dónde más existe.
          </span>
        </p>

        <ul class="link-results-list">
          <li v-for="item in rows" :key="item.entry.key" class="link-result" data-testid="link-result" :data-product="item.entry.key">
            <UIcon v-if="item.view" :name="ICONS[item.view.tone]" class="mt-0.5 size-5" :class="TONE_CLASS[item.view.tone]" aria-hidden="true" />
            <span v-else />
            <div class="flex min-w-0 flex-col gap-1">
              <p class="flex flex-wrap items-center gap-2 font-semibold break-words text-[var(--hf-heading)]">
                {{ item.entry.productName }}
                <span v-if="item.view" class="hf-status-badge" :data-tone="item.view.tone">{{ item.view.badge }}</span>
              </p>
              <p v-if="item.view" class="text-[13px] text-[var(--hf-ink)]">{{ item.view.text }}</p>
              <p v-if="item.variants?.matched" class="text-[13px] text-[var(--hf-ink)]">{{ item.variants.matched }}</p>
              <p
                v-for="line in item.variants?.unmatched ?? []"
                :key="line.tenantId"
                class="flex items-start gap-1.5 text-[13px] font-medium text-[var(--hf-warning)]"
              >
                <UIcon name="i-lucide-unlink" class="mt-px size-4 shrink-0" aria-hidden="true" />
                {{ line.text }}
              </p>
              <p v-if="confirming && item.variants?.unmatched.length" class="text-xs text-[var(--hf-muted)]">
                Puedes emparejarlas a mano después de vincular.
              </p>
              <div class="flex flex-wrap gap-2">
                <UButton
                  v-if="item.view?.retry && !confirming"
                  variant="outline"
                  color="neutral"
                  class="mt-1 min-h-11 justify-center max-sm:w-full"
                  icon="i-lucide-refresh-cw"
                  label="Reintentar"
                  :aria-label="`Reintentar vincular ${item.entry.productName}`"
                  :loading="item.entry.retrying"
                  @click="emit('retry', item.entry.key)"
                />
                <UButton
                  v-for="tenantId in item.pairWith"
                  :key="tenantId"
                  variant="outline"
                  color="neutral"
                  class="mt-1 min-h-11 justify-center max-sm:w-full"
                  icon="i-lucide-link-2"
                  :label="`Emparejar variantes con ${branchName(tenantId)}`"
                  @click="emit('pair', item.entry, tenantId)"
                />
                <p
                  v-for="tenantId in paired?.[item.entry.key] ?? []"
                  :key="`done-${tenantId}`"
                  class="flex items-center gap-1.5 text-[13px] text-[var(--hf-success)]"
                >
                  <UIcon name="i-lucide-circle-check" class="size-4" aria-hidden="true" />
                  Parejas guardadas con {{ branchName(tenantId) }}.
                </p>
              </div>
            </div>
          </li>
        </ul>

        <p v-if="!confirming" class="flex items-start gap-1.5 text-xs text-[var(--hf-muted)]">
          <UIcon name="i-lucide-info" class="mt-px size-3.5 shrink-0" aria-hidden="true" />
          Ningún dato de los productos cambió. Reintentar nunca duplica un vínculo.
        </p>
      </div>
    </template>

    <template #footer>
      <div class="flex w-full justify-end gap-3">
        <template v-if="confirming">
          <UButton
            :label="willLink > 0 ? 'Cancelar' : 'Cerrar'"
            color="neutral"
            variant="outline"
            class="justify-center"
            :disabled="busy"
            @click="open = false"
          />
          <UButton
            v-if="willLink > 0"
            :label="confirmLabel"
            color="primary"
            icon="i-lucide-link"
            class="hf-primary-control justify-center"
            :loading="phase === 'linking'"
            @click="emit('confirm')"
          />
        </template>
        <UButton v-else label="Listo" color="primary" class="hf-primary-control justify-center" @click="open = false" />
      </div>
    </template>
  </UModal>
</template>

<style scoped>
.link-reassure {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  padding: 12px;
  border-radius: var(--hf-radius-card);
  background: var(--hf-surface-muted);
  font-size: 13px;
  color: var(--hf-ink);
}

.link-results-list {
  display: flex;
  flex-direction: column;
  border: 1px solid var(--hf-border);
  border-radius: var(--hf-radius-card);
}

.link-result {
  display: grid;
  grid-template-columns: 20px minmax(0, 1fr);
  gap: 0 12px;
  padding: 12px 16px;
}

.link-result + .link-result {
  border-top: 1px solid var(--hf-border);
}
</style>
