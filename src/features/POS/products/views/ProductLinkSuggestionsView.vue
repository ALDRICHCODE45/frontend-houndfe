<script setup lang="ts">
/**
 * linked-products T5 (S1, S2, S5, S6; artboard 06 «Vincular productos existentes», phone ideas in
 * 07; handoff 75 §6): «Vincular con otras sucursales».
 *
 * Each branch stays on its own (S1): nothing links until the person confirms, linking changes no
 * data, and every row says why it matches. GET /product-links/suggestions is read by cursor with
 * «Cargar más» (a page may be short while `nextCursor` is set; an empty one keeps going). Filters:
 * search, branches (toggle chips), «Incluir coincidencias por nombre» (POSSIBLE) and «Ver
 * descartados». Selection survives filters and pages (rows are remembered by id).
 *
 * «Vincular N» → dryRun → confirmation → real POST (chunks of 200) → results with «Reintentar» and
 * «Emparejar variantes». «No son el mismo» saves a dismissal from this branch, with «Deshacer».
 */
import { computed, reactive, ref, shallowRef, watch } from 'vue'
import { refDebounced, useMediaQuery } from '@vueuse/core'
import { useInfiniteQuery, useQueryClient } from '@tanstack/vue-query'
import EmptyState from '@/core/shared/components/EmptyState.vue'
import HfToggleChips from '@/core/shared/components/selection/HfToggleChips.vue'
import { productQueryKeys } from '@/core/shared/constants/query-keys'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import { productLinksApi } from '../api/product-links.api'
import ProductLinkResultsDialog from '../components/ProductLinkResultsDialog.vue'
import ProductLinkSuggestionRow, { type CandidateNotice } from '../components/ProductLinkSuggestionRow.vue'
import ProductLinkedVariantPairingDialog, { type PairingBranch } from '../components/ProductLinkedVariantPairingDialog.vue'
import { useLinkedBranches } from '../composables/useLinkedBranches'
import { useLinkExisting, type LinkEntry } from '../composables/useLinkExisting'
import type { LinkSuggestion, LinkSuggestionCandidate, LinkSuggestionsPage } from '../interfaces/product-links.types'
import {
  buildLinkGroups,
  dismissalResultView,
  pickCandidate,
  rowMissingChoices,
  selectAllExact,
  toggleRow,
  type LinkChoices,
} from '../utils/linkSuggestions'
import { pairingFromLinkResult } from '../utils/linkedVariantPairing'
import '../styles/products-visual.css'

const authStore = useAuthStore()
const queryClient = useQueryClient()
const isPhone = useMediaQuery('(max-width: 767px)')
const tenantId = computed(() => authStore.currentTenantId ?? '')
const currentBranchName = computed(() => authStore.currentTenant?.name ?? 'Esta sucursal')

// ── Branches (filter chips and permission words) ──
const linkedBranches = useLinkedBranches()
void linkedBranches.load()
const branches = computed(() => linkedBranches.branches.value ?? [])
const branchName = (id: string) =>
  id === tenantId.value ? currentBranchName.value : (branches.value.find((branch) => branch.tenantId === id)?.name ?? rowsBranchName(id))

// ── Filters ──
const search = ref('')
const q = refDebounced(computed(() => search.value.trim()), 300)
const tenantIds = ref<string[]>([])
const includePossible = ref(false)
const includeDismissed = ref(false)
const filters = computed(() => ({
  q: q.value,
  tenantIds: [...tenantIds.value],
  includePossible: includePossible.value,
  includeDismissed: includeDismissed.value,
}))
const branchChips = computed(() => branches.value.filter((branch) => branch.canRead).map((branch) => ({ value: branch.tenantId, label: branch.name })))
const optionChips = [
  { value: 'possible', label: 'Incluir coincidencias por nombre' },
  { value: 'dismissed', label: 'Ver descartados' },
]
const options = computed({
  get: () => [...(includePossible.value ? ['possible'] : []), ...(includeDismissed.value ? ['dismissed'] : [])],
  set: (value: string[]) => {
    includePossible.value = value.includes('possible')
    includeDismissed.value = value.includes('dismissed')
  },
})

// ── Suggestions by cursor ──
const suggestions = useInfiniteQuery({
  queryKey: computed(() => productQueryKeys.linkSuggestions(tenantId.value, filters.value)),
  queryFn: ({ pageParam }) => productLinksApi.suggestions({ ...filters.value, cursor: pageParam }),
  initialPageParam: null as string | null,
  getNextPageParam: (last: LinkSuggestionsPage) => last.nextCursor ?? undefined,
  enabled: computed(() => Boolean(tenantId.value)),
  refetchOnWindowFocus: false,
})

const rows = computed<LinkSuggestion[]>(() => {
  const seen = new Set<string>()
  return (suggestions.data.value?.pages ?? [])
    .flatMap((page) => page.items)
    .filter((row) => (seen.has(row.product.productId) ? false : (seen.add(row.product.productId), true)))
})
const hasMore = computed(() => suggestions.hasNextPage.value === true)
const loadingMore = computed(() => suggestions.isFetchingNextPage.value)
// An empty page with a cursor is not «nothing found»: keep reading.
watch(
  () => [rows.value.length, hasMore.value, suggestions.isFetching.value] as const,
  ([count, more, fetching]) => {
    if (count === 0 && more && !fetching) void suggestions.fetchNextPage()
  },
)
const state = computed(() => {
  if (suggestions.isError.value && rows.value.length === 0) return 'error'
  if (rows.value.length === 0 && (suggestions.isPending.value || suggestions.isFetching.value || hasMore.value)) return 'loading'
  return rows.value.length === 0 ? 'empty' : 'ready'
})

function rowsBranchName(id: string) {
  for (const row of rows.value) {
    const found = row.candidates.find((candidate) => candidate.tenantId === id)
    if (found) return found.branchName
  }
  return 'otra sucursal'
}

// ── «No son el mismo» ──
/** By row id, then candidate product id. */
const notices = reactive<Record<string, Record<string, CandidateNotice>>>({})
/** Server dismissals undone here (the cached row still carries them). */
const undone = reactive(new Set<string>())

function setNotice(rowId: string, productId: string, value: CandidateNotice | null) {
  const current = { ...(notices[rowId] ?? {}) }
  if (value) current[productId] = value
  else delete current[productId]
  notices[rowId] = current
}

/** Rows as the selection sees them: dismissed here = dismissed; undone here = not dismissed. */
function effective(row: LinkSuggestion): LinkSuggestion {
  const local = notices[row.product.productId] ?? {}
  return {
    ...row,
    candidates: row.candidates.map((candidate) => {
      if (local[candidate.productId]?.state === 'dismissed') return { ...candidate, dismissed: { id: local[candidate.productId]!.id ?? '', byName: null, at: null } }
      if (candidate.dismissed && undone.has(candidate.dismissed.id)) return { ...candidate, dismissed: null }
      return candidate
    }),
  }
}
const shownRows = computed(() => rows.value.map(effective))

// ── Selection (survives filters and pages) ──
const choices = ref<LinkChoices>({})
const attention = ref<Record<string, string[]>>({})
const remembered = shallowRef(new Map<string, LinkSuggestion>())
watch(
  shownRows,
  (list) => {
    const next = new Map(remembered.value)
    for (const row of list) next.set(row.product.productId, row)
    remembered.value = next
  },
  { immediate: true },
)
const selectedRows = computed(() =>
  Object.keys(choices.value).flatMap((id) => {
    const row = remembered.value.get(id)
    return row ? [{ row, choice: choices.value[id]! }] : []
  }),
)
const selectedCount = computed(() => selectedRows.value.length)

function onToggle(row: LinkSuggestion) {
  const result = toggleRow(choices.value, row)
  choices.value = result.choices
  attention.value = { ...attention.value, [row.product.productId]: result.attention }
}
function onPick(row: LinkSuggestion, branchTenantId: string, productId: string) {
  choices.value = pickCandidate(choices.value, row, branchTenantId, productId)
  attention.value = { ...attention.value, [row.product.productId]: [] }
}
function selectExact() {
  choices.value = selectAllExact(shownRows.value, choices.value)
}
function clearSelection() {
  choices.value = {}
  attention.value = {}
}
/** Selected rows that still have an ambiguous branch without a choice (they link without it). */
const pendingChoices = computed(() => selectedRows.value.filter(({ row, choice }) => rowMissingChoices(row, choice).length > 0).length)

function dropCandidate(rowId: string, productId: string) {
  const choice = choices.value[rowId]
  if (!choice) return
  const next = Object.fromEntries(Object.entries(choice).filter(([, id]) => id !== productId))
  const all = { ...choices.value }
  if (Object.keys(next).length === 0) delete all[rowId]
  else all[rowId] = next
  choices.value = all
}

async function onDismiss(row: LinkSuggestion, candidate: LinkSuggestionCandidate) {
  const rowId = row.product.productId
  setNotice(rowId, candidate.productId, { state: 'busy' })
  try {
    const [result] = await productLinksApi.dismiss([
      { a: { tenantId: tenantId.value, productId: rowId }, b: { tenantId: candidate.tenantId, productId: candidate.productId } },
    ])
    const view = dismissalResultView(result ?? { status: 'SKIPPED', reason: 'NOT_FOUND' }, candidate.branchName)
    if (view.ok && result && result.status !== 'SKIPPED') {
      setNotice(rowId, candidate.productId, { state: 'dismissed', id: result.id, text: view.text })
      dropCandidate(rowId, candidate.productId)
      // Next visit reads fresh suggestions; this one keeps the row so «Deshacer» stays at hand.
      void queryClient.invalidateQueries({ queryKey: productQueryKeys.linkSuggestionsAll(tenantId.value), refetchType: 'none' })
      void queryClient.invalidateQueries({ queryKey: productQueryKeys.linkHistoryAll(tenantId.value), refetchType: 'none' })
    } else {
      setNotice(rowId, candidate.productId, { state: 'error', text: view.text })
    }
  } catch {
    setNotice(rowId, candidate.productId, { state: 'error', text: 'No se pudo guardar. Inténtalo de nuevo en un momento.' })
  }
}

async function onUndo(row: LinkSuggestion, candidate: LinkSuggestionCandidate, dismissalId: string) {
  const rowId = row.product.productId
  const before = notices[rowId]?.[candidate.productId]
  setNotice(rowId, candidate.productId, { ...(before ?? {}), state: 'undoing', id: dismissalId })
  try {
    await productLinksApi.undoDismissal(dismissalId)
    undone.add(dismissalId)
    setNotice(rowId, candidate.productId, null)
    void queryClient.invalidateQueries({ queryKey: productQueryKeys.linkHistoryAll(tenantId.value), refetchType: 'none' })
  } catch (error) {
    const status = (error as { response?: { status?: number } })?.response?.status
    if (status === 404) {
      // Already undone (or the product is gone): the same end state.
      undone.add(dismissalId)
      setNotice(rowId, candidate.productId, null)
      return
    }
    const text =
      status === 403
        ? `Te falta el permiso «Ver productos» en ${candidate.branchName}. No se deshizo.`
        : 'No se pudo deshacer. Inténtalo de nuevo en un momento.'
    setNotice(rowId, candidate.productId, { state: before?.state === 'dismissed' ? 'dismissed' : 'error', id: dismissalId, text })
  }
  void queryClient.invalidateQueries({ queryKey: productQueryKeys.linkSuggestionsAll(tenantId.value), refetchType: 'none' })
}

// ── «Vincular N» ──
const resultsOpen = ref(false)
async function refreshAfterLink() {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: productQueryKeys.paginated(tenantId.value) }),
    queryClient.invalidateQueries({ queryKey: productQueryKeys.linkedAll(tenantId.value) }),
    queryClient.invalidateQueries({ queryKey: productQueryKeys.linkSuggestionsAll(tenantId.value), refetchType: 'none' }),
  ])
}
const flow = useLinkExisting({ onLinked: () => void refreshAfterLink() })

async function startLink() {
  const groups = buildLinkGroups(selectedRows.value, tenantId.value)
  const inputs = selectedRows.value.flatMap(({ row, choice }) => {
    const [group] = buildLinkGroups([{ row, choice }], tenantId.value)
    return group ? [{ key: row.product.productId, productName: row.product.productName, group }] : []
  })
  if (groups.length === 0) return
  await flow.preview(inputs)
  if (flow.phase.value === 'confirm') resultsOpen.value = true
}

function noEditIn(entry: LinkEntry): string[] {
  return entry.group.members
    .filter((member) => member.tenantId !== tenantId.value)
    .filter((member) => branches.value.find((branch) => branch.tenantId === member.tenantId)?.canEdit === false)
    .map((member) => branchName(member.tenantId))
}

watch(resultsOpen, (open) => {
  if (open) return
  if (flow.phase.value === 'done') {
    // Linked (or already linked) rows leave the selection; the list refreshes without them.
    const gone = flow.entries.value.filter(
      (entry) => entry.result?.status === 'LINKED' || (entry.result?.status === 'SKIPPED' && entry.result.reason === 'ALREADY_LINKED'),
    )
    const next = { ...choices.value }
    for (const entry of gone) delete next[entry.key]
    choices.value = next
    void queryClient.invalidateQueries({ queryKey: productQueryKeys.linkSuggestionsAll(tenantId.value) })
  }
  flow.reset()
  paired.value = {}
})

// ── «Emparejar variantes» from a result ──
const pairingOpen = ref(false)
const pairing = ref<{ key: string; productId: string; productName: string; branches: PairingBranch[] } | null>(null)
const paired = ref<Record<string, string[]>>({})
function openPairing(entry: LinkEntry, pairTenantId: string) {
  const result = entry.result
  if (!result || result.status !== 'LINKED') return
  const here = entry.group.members.find((member) => member.tenantId === tenantId.value)
  if (!here) return
  pairing.value = {
    key: entry.key,
    productId: here.productId,
    productName: entry.productName,
    branches: [{ tenantId: pairTenantId, name: branchName(pairTenantId), model: pairingFromLinkResult(result.variantMatches, tenantId.value, pairTenantId) }],
  }
  pairingOpen.value = true
}
function onPaired(pairTenantId: string) {
  const key = pairing.value?.key
  if (!key) return
  paired.value = { ...paired.value, [key]: [...(paired.value[key] ?? []), pairTenantId] }
}

const linkLabel = computed(() => `Vincular ${selectedCount.value}`)
const selectionText = computed(() => (selectedCount.value === 1 ? '1 seleccionada' : `${selectedCount.value} seleccionadas`))
const noOtherBranch = computed(() => linkedBranches.branches.value !== null && branches.value.length === 0)
</script>

<template>
  <div class="link-page flex min-w-0 flex-col gap-4" :data-has-selection="selectedCount > 0 ? 'true' : undefined">
    <header class="hf-page-header">
      <div class="flex flex-col gap-1">
        <RouterLink to="/pos/products" class="link-back">
          <UIcon name="i-lucide-arrow-left" class="size-4" aria-hidden="true" />
          Productos
        </RouterLink>
        <h1 class="hf-page-title">Vincular con otras sucursales</h1>
        <p class="text-sm text-[var(--hf-muted)]">
          Encontramos productos que parecen ser el mismo en {{ currentBranchName }} y en otra sucursal. Revisa y vincula los que sí lo son.
        </p>
      </div>
    </header>

    <p class="link-reassure">
      <UIcon name="i-lucide-shield-check" class="mt-px size-4 shrink-0 text-[var(--hf-success)]" aria-hidden="true" />
      <span>
        <span class="font-semibold">Vincular no cambia ningún dato.</span>
        Cada sucursal conserva su precio, stock e historial; solo podrás aplicar cambios en las dos y ver dónde más existe. Nada se
        vincula hasta que lo confirmes.
      </span>
    </p>

    <EmptyState
      v-if="noOtherBranch"
      title="No hay otra sucursal"
      :description="`Solo perteneces a ${currentBranchName}, así que no hay con qué vincular.`"
    />

    <UCard v-else :ui="{ body: 'p-0 sm:p-0' }" class="hf-table-surface w-full min-w-0 overflow-hidden shadow-sm">
      <div class="link-toolbar">
        <UInput
          v-model="search"
          icon="i-lucide-search"
          placeholder="Buscar por nombre, SKU o código"
          aria-label="Buscar productos de esta sucursal"
          class="w-full sm:max-w-sm"
        />
        <div class="flex flex-col gap-2">
          <div v-if="branchChips.length > 1" class="flex flex-wrap items-center gap-2">
            <span id="link-branches-label" class="text-[13px] font-semibold text-[var(--hf-muted)]">Buscar en</span>
            <HfToggleChips v-model="tenantIds" :items="branchChips" labelledby="link-branches-label" clearable clear-label="Todas" />
          </div>
          <HfToggleChips v-model="options" :items="optionChips" label="Opciones de las sugerencias" />
        </div>
      </div>

      <div class="link-selectionbar" :data-docked="isPhone && selectedCount > 0 ? 'true' : undefined">
        <p class="text-[13px] text-[var(--hf-muted)]" aria-live="polite">
          <span class="font-semibold text-[var(--hf-ink)]">{{ selectionText }}</span>
          <template v-if="pendingChoices > 0"> · {{ pendingChoices === 1 ? '1 con una sucursal por elegir' : `${pendingChoices} con una sucursal por elegir` }}</template>
        </p>
        <div class="link-selectionbar__actions">
          <UButton
            label="Seleccionar todas las exactas"
            color="neutral"
            variant="outline"
            icon="i-lucide-list-checks"
            class="min-h-11 justify-center"
            :disabled="state !== 'ready'"
            @click="selectExact"
          />
          <UButton
            v-if="selectedCount > 0"
            label="Quitar selección"
            color="neutral"
            variant="ghost"
            class="min-h-11 justify-center"
            @click="clearSelection"
          />
          <UButton
            v-if="selectedCount > 0"
            :label="linkLabel"
            color="primary"
            icon="i-lucide-link"
            class="hf-primary-control justify-center"
            :loading="flow.phase.value === 'previewing'"
            @click="startLink"
          />
        </div>
        <p v-if="flow.error.value" class="link-error" role="alert">
          <UIcon name="i-lucide-circle-alert" class="mt-px size-4 shrink-0" aria-hidden="true" />
          {{ flow.error.value }}
        </p>
      </div>

      <div v-if="state === 'loading'" class="flex flex-col gap-2 p-4" aria-busy="true">
        <span class="sr-only">Buscando productos parecidos…</span>
        <USkeleton v-for="n in 3" :key="n" class="h-20 w-full" />
      </div>

      <EmptyState
        v-else-if="state === 'error'"
        kind="error"
        title="No se pudieron cargar las sugerencias"
        description="Inténtalo de nuevo en un momento."
        action-label="Reintentar"
        @action="suggestions.refetch()"
      />

      <EmptyState
        v-else-if="state === 'empty' && q"
        kind="no-match"
        :title="`Sin resultados para «${q}»`"
        :description="
          includePossible
            ? 'Prueba con otro nombre, SKU o código.'
            : 'Prueba con otro nombre, SKU o código, o activa «Incluir coincidencias por nombre».'
        "
      />

      <EmptyState
        v-else-if="state === 'empty'"
        title="No encontramos productos parecidos"
        :description="
          includePossible
            ? 'Ningún producto de esta sucursal coincide por código, SKU o nombre con uno sin vincular de otra sucursal.'
            : 'Ningún producto coincide por código de barras o SKU. Prueba «Incluir coincidencias por nombre».'
        "
      />

      <template v-else>
        <ul class="link-list" aria-label="Productos que parecen ser el mismo">
          <ProductLinkSuggestionRow
            v-for="row in shownRows"
            :key="row.product.productId"
            :row="row"
            :choice="choices[row.product.productId]"
            :attention="attention[row.product.productId] ?? []"
            :current-branch-name="currentBranchName"
            :notices="notices[row.product.productId]"
            :disabled="flow.phase.value === 'previewing'"
            @toggle="onToggle(row)"
            @pick="(branch, product) => onPick(row, branch, product)"
            @dismiss="(candidate) => onDismiss(row, candidate)"
            @undo="(candidate, id) => onUndo(row, candidate, id)"
          />
        </ul>
        <div v-if="hasMore" class="flex justify-center p-4">
          <UButton
            label="Cargar más"
            color="neutral"
            variant="outline"
            class="min-h-11 justify-center max-sm:w-full"
            :loading="loadingMore"
            @click="suggestions.fetchNextPage()"
          />
        </div>
        <p v-else class="p-4 text-center text-[13px] text-[var(--hf-muted)]">
          {{ rows.length === 1 ? '1 sugerencia' : `${rows.length} sugerencias` }}. Las que ya están vinculadas o descartaste no aparecen.
        </p>
      </template>
    </UCard>

    <ProductLinkResultsDialog
      v-model:open="resultsOpen"
      :phase="flow.phase.value"
      :entries="flow.entries.value"
      :will-link="flow.willLink.value"
      :current-tenant-id="tenantId"
      :current-branch-name="currentBranchName"
      :branch-name="branchName"
      :no-edit-in="noEditIn"
      :paired="paired"
      @confirm="flow.confirm()"
      @retry="flow.retry($event)"
      @pair="openPairing"
    />

    <ProductLinkedVariantPairingDialog
      v-if="pairing"
      v-model:open="pairingOpen"
      :product-id="pairing.productId"
      :product-name="pairing.productName"
      :current-branch-name="currentBranchName"
      :branches="pairing.branches"
      @saved="onPaired"
    />
  </div>
</template>

<style scoped>
.link-back {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 44px;
  align-self: flex-start;
  font-size: 13px;
  font-weight: 600;
  color: var(--hf-action);
}

.link-reassure {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  padding: 12px 16px;
  border: 1px solid var(--hf-border);
  border-radius: var(--hf-radius-card);
  background: var(--hf-surface);
  font-size: 13px;
  color: var(--hf-ink);
}

.link-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px 16px;
  padding: 16px;
  border-bottom: 1px solid var(--hf-border);
}

.link-selectionbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 16px;
  padding: 12px 16px;
  border-bottom: 1px solid var(--hf-border);
  background: var(--hf-surface);
}

.link-selectionbar__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.link-error {
  display: flex;
  flex-basis: 100%;
  align-items: flex-start;
  gap: 6px;
  font-size: 13px;
  font-weight: 500;
  color: var(--hf-danger);
}

.link-list {
  display: flex;
  flex-direction: column;
}

/* Phones (390): the selection bar docks at the bottom (system.md «Docked bulk bar»), its actions
 * as equal 44px columns with wrapping labels; the list leaves room for it. */
@media (max-width: 767px) {
  .link-toolbar {
    padding: 12px;
  }

  .link-selectionbar[data-docked='true'] {
    position: fixed;
    inset: auto 0 0 0;
    z-index: 30;
    padding: 12px 16px calc(12px + env(safe-area-inset-bottom));
    border-top: 1px solid var(--hf-border);
    border-bottom: 0;
    border-radius: var(--hf-radius-sheet, 16px) var(--hf-radius-sheet, 16px) 0 0;
    box-shadow: 0 -12px 32px color-mix(in srgb, var(--hf-ink) 16%, transparent);
  }

  .link-selectionbar__actions {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    width: 100%;
  }

  /* The single primary takes its own full-width row, last (system.md «Sticky mobile bar»). */
  .link-selectionbar__actions > :last-child:nth-child(odd) {
    grid-column: 1 / -1;
  }

  .link-selectionbar__actions :deep(button),
  .link-selectionbar__actions :deep(button span) {
    white-space: normal;
    overflow: visible;
    text-overflow: clip;
    text-align: center;
  }

  .link-page[data-has-selection='true'] {
    padding-bottom: 168px;
  }
}
</style>
