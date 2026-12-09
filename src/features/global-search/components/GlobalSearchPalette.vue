<script setup lang="ts">
/**
 * ODD global-search T3a — the shell palette (direction A · lista agrupada).
 *
 * One field, scope chips and one grouped listbox. Pages and actions are local
 * and permission-gated (hidden, never disabled); business data comes from a
 * pluggable remote source (the shell plugs GET /search, T3b). On the sale
 * screen, an empty field shows «En esta venta» first; product and customer rows
 * act on the sale through the screen's own handlers. With an empty field the
 * per-user server recents come first (T3c). Ctrl K, the sidebar search button
 * and the navbar «Buscar» button open it; focus returns to the trigger.
 */
import { computed, inject, nextTick, ref, toRef, useId, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useColorMode, useMediaQuery } from '@vueuse/core'
import { defineShortcuts } from '@nuxt/ui/runtime/composables/defineShortcuts.js'
import { useLocale } from '@nuxt/ui/runtime/composables/useLocale.js'
import { useRuntimeHook } from '@nuxt/ui/runtime/vue/stubs/base.js'
import { useGlobalSearch } from '../composables/useGlobalSearch'
import { useSearchAccess } from '../composables/useSearchAccess'
import { GLOBAL_SEARCH_CONTEXT_KEY } from '../context/searchContext'
import { buildPageEntries } from '../sources/pages'
import { buildActionEntries, type BranchOption } from '../sources/actions'
import { createStubRemoteSource } from '../remote/stubRemoteSource'
import type { GlobalSearchRecentsSource, GlobalSearchRemoteSource } from '../remote/remote.types'
import { requestSaleWithProduct } from '../context/saleIntent'
import { REMOTE_NOUNS, SCOPE_LABELS, joinSpanish } from '../scopes'
import GlobalSearchRow from './GlobalSearchRow.vue'
import '../styles/global-search.css'

const props = withDefaults(
  defineProps<{
    open: boolean
    branches?: readonly BranchOption[]
    currentBranchName?: string
    switchBranch?: (id: string) => void | Promise<void>
    toggleColorMode?: () => void
    remote?: GlobalSearchRemoteSource
    /** Per-user server recents (T3c); absent = no «Recientes». */
    recents?: GlobalSearchRecentsSource
    debounceMs?: number
  }>(),
  {
    branches: () => [],
    currentBranchName: '',
    switchBranch: () => {},
    toggleColorMode: () => {},
    remote: () => createStubRemoteSource(),
    recents: undefined,
    debounceMs: 150,
  },
)

const emit = defineEmits<{ 'update:open': [value: boolean] }>()

const openModel = computed({
  get: () => props.open,
  set: (value: boolean) => emit('update:open', value),
})

const router = useRouter()
const canAccess = useSearchAccess()
const registry = inject(GLOBAL_SEARCH_CONTEXT_KEY, null)
const colorMode = useColorMode()
const isPhone = useMediaQuery('(max-width: 639px)')
const { t } = useLocale()

function navigate(to: string) {
  void router.push(to)
}

/** «Vender ahora» (owner L6): the POS opens and runs its own new-tab + add flow. */
function sellNow(productId: string, variantId: string | null, presentationId?: string) {
  // Handoff 73 §5.2: a PRESENTATION hit sells that pack.
  requestSaleWithProduct(presentationId ? { productId, variantId, presentationId } : { productId, variantId })
  navigate('/pos/ventas/nueva')
}

const search = useGlobalSearch({
  open: openModel,
  pages: () => buildPageEntries(canAccess, navigate),
  actions: () =>
    buildActionEntries({
      canAccess,
      navigate,
      branches: props.branches,
      currentBranchName: props.currentBranchName,
      switchBranch: props.switchBranch,
      colorMode: colorMode.value === 'dark' ? 'dark' : 'light',
      toggleColorMode: props.toggleColorMode,
      createSale: registry?.current.value?.createSale ?? null,
    }),
  context: () => registry?.current.value ?? null,
  canAccess,
  remote: props.remote,
  recents: props.recents,
  sellNow,
  navigate,
  debounceMs: props.debounceMs,
})

const { query, scope, groups, activeOption, status, liveMessage, visibleScopes } = search

// ── Open / toggle ────────────────────────────────────────────────────────────
// Ctrl K / ⌘K toggles (it used to belong to UDashboardSearch), also from a field.
defineShortcuts({ meta_k: { usingInput: true, handler: () => (openModel.value = !openModel.value) } })
// The sidebar UDashboardSearchButton asks the dashboard group to toggle the search.
useRuntimeHook('dashboard:search:toggle', () => {
  openModel.value = !openModel.value
})

// Dialog name: the appLocale fix («Buscar en el sistema»), with the same words as a fallback.
const dialogTitle = computed(() => {
  const value = t('dashboardSearch.title')
  return value && value !== 'dashboardSearch.title' ? value : 'Buscar en el sistema'
})
const dialogDescription = 'Busca productos, clientes, ventas, páginas o acciones.'

// ── Focus ────────────────────────────────────────────────────────────────────
const rootRef = ref<HTMLElement | null>(null)
const inputRef = ref<HTMLInputElement | null>(null)
let trigger: HTMLElement | null = null

watch(
  toRef(props, 'open'),
  (isOpen) => {
    if (isOpen && document.activeElement instanceof HTMLElement && document.activeElement !== document.body) {
      trigger = document.activeElement
    }
  },
  { flush: 'sync' },
)

// Focus goes to the field as soon as it mounts (also on phones, where the back button
// would otherwise be the first tabbable); the focus scope then keeps it there.
watch(
  inputRef,
  (el) => {
    el?.focus()
  },
  { flush: 'post' },
)

function onOpenAutoFocus(event: Event) {
  event.preventDefault()
  inputRef.value?.focus()
}

/** Back to the trigger, unless what the action opened already took focus. */
function restoreFocus() {
  const target = trigger
  trigger = null
  if (!target?.isConnected) return
  const active = document.activeElement
  const free =
    !active ||
    active === document.body ||
    !active.isConnected ||
    rootRef.value?.contains(active) ||
    active.closest('.hf-gs-dialog') !== null
  if (free) target.focus()
}

function onCloseAutoFocus(event: Event) {
  event.preventDefault()
  restoreFocus()
}

const contentProps = { onOpenAutoFocus, onCloseAutoFocus }

// ── Listbox ──────────────────────────────────────────────────────────────────
const listboxId = `gs-listbox-${useId()}`
const activeDomId = computed(() => activeOption.value?.domId)

watch(activeDomId, async (id) => {
  if (!id) return
  await nextTick()
  document.getElementById(id)?.scrollIntoView({ block: 'nearest' })
})

function onInput(event: Event) {
  query.value = (event.target as HTMLInputElement).value
}

function clearQuery() {
  query.value = ''
  inputRef.value?.focus()
}

function runGroupAction(action: { run: () => void | Promise<void> }) {
  void action.run()
  inputRef.value?.focus()
}

function pickScope(next: typeof scope.value) {
  search.setScope(next)
  inputRef.value?.focus()
}

const scopeLabel = computed(() => SCOPE_LABELS[scope.value])
const hasContext = computed(() => !!registry?.current.value)
const showTip = computed(() => query.value === '' && scope.value === 'all' && !isPhone.value)

const stateCopy = computed(() => {
  const label = scopeLabel.value
  const noun = label.toLowerCase()
  switch (status.value) {
    case 'unavailable':
      return {
        icon: 'i-lucide-clock',
        title:
          scope.value === 'folios'
            ? 'Pronto podrás buscar folios y guías aquí'
            : `Pronto podrás buscar ${noun} aquí`,
        body:
          scope.value === 'folios'
            ? 'Folios de venta (A-…), de cotización (C-…) y números de guía. Mientras tanto, ábrelos desde su página.'
            : 'Mientras tanto, ábrelos desde su página.',
      }
    case 'forbidden':
      return {
        icon: 'i-lucide-lock',
        title:
          scope.value === 'folios'
            ? 'No tienes acceso a ventas, pedidos ni cotizaciones'
            : `No tienes acceso a ${noun}`,
        body: 'Las páginas y acciones de tu perfil siguen disponibles en Todo.',
      }
    case 'prompt':
      return {
        icon: 'i-lucide-search',
        title: `Escribe al menos 2 letras para buscar en ${label}`,
        body: '',
      }
    case 'empty':
      return {
        icon: 'i-lucide-search-x',
        title: scope.value === 'all' ? `No encontramos «${search.text.value}»` : `No encontramos «${search.text.value}» en ${label}`,
        body:
          scope.value === 'all'
            ? 'Revisa la ortografía o busca otra palabra.'
            : 'Puede haber resultados en los demás tipos.',
      }
    default:
      return null
  }
})

const loadingLabel = computed(() => `Buscando ${joinSpanish(search.remoteScopes.value.map((r) => REMOTE_NOUNS[r]))}…`)

const footerHints = computed(() => {
  const entry = activeOption.value?.entry
  const hints: Array<{ keys: string[]; label: string }> = [
    { keys: ['↑', '↓'], label: 'moverse' },
    { keys: ['Enter'], label: entry?.enterLabel ?? 'abrir' },
  ]
  const primaryLabel = entry?.primary?.label.toLocaleLowerCase('es-MX')
  // The exact match already confirms its primary action on Enter: no second hint.
  if (primaryLabel && primaryLabel !== entry?.enterLabel) hints.push({ keys: ['Ctrl', '↵'], label: primaryLabel })
  hints.push({ keys: ['Tab'], label: 'filtrar' })
  if (scope.value !== 'all') hints.push({ keys: ['⌫'], label: 'quitar filtro' })
  if (hasContext.value) hints.push({ keys: ['F8'], label: 'cobrar' })
  hints.push({ keys: ['Esc'], label: 'cerrar' })
  return hints
})

// ── Phone: chips scroll with a visible affordance on the hidden side ─────────
const chipsRef = ref<HTMLElement | null>(null)
const chipsOverflow = ref({ start: false, end: false })

function measureChips() {
  const el = chipsRef.value
  if (!el) return
  chipsOverflow.value = {
    start: el.scrollLeft > 2,
    end: el.scrollLeft + el.clientWidth < el.scrollWidth - 2,
  }
}

watch([() => props.open, visibleScopes, isPhone], async () => {
  await nextTick()
  measureChips()
})

watch(scope, async () => {
  await nextTick()
  const pressed = chipsRef.value?.querySelector<HTMLElement>('[aria-pressed="true"]')
  // «#» has no chip: show the chips from the start.
  if (pressed) pressed.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  else chipsRef.value?.scrollTo?.({ left: 0 })
  measureChips()
})

function scrollChips(direction: 1 | -1) {
  chipsRef.value?.scrollBy?.({ left: direction * 160, behavior: 'smooth' })
}

const contentClass = computed(() =>
  [
    'hf-theme hf-ui hf-shell-portal hf-gs-dialog',
    isPhone.value
      ? 'hf-gs-dialog--phone'
      : 'max-w-[680px] top-[7dvh] -translate-y-0 h-[min(664px,86dvh)] max-h-[86dvh] sm:max-h-[86dvh] divide-y-0 ring-0',
  ].join(' '),
)
</script>

<template>
  <UModal
    v-model:open="openModel"
    :title="dialogTitle"
    :description="dialogDescription"
    :fullscreen="isPhone"
    :close="false"
    :content="contentProps"
    :ui="{ content: contentClass, overlay: 'hf-gs-overlay' }"
    @after:leave="restoreFocus"
  >
    <template #content>
      <div ref="rootRef" class="gs" :class="{ 'gs--phone': isPhone }">
        <div class="gs-head">
          <div class="gs-in">
            <UButton
              v-if="isPhone"
              icon="i-lucide-arrow-left"
              color="neutral"
              variant="ghost"
              class="gs-back"
              aria-label="Cerrar buscador"
              @click="search.close()"
            />
            <UIcon v-else name="i-lucide-search" class="gs-in-icon size-5" aria-hidden="true" />
            <span v-if="scope === 'folios'" data-slot="gs-token" class="gs-token">
              <UIcon name="i-lucide-hash" class="size-3.5" aria-hidden="true" />
              {{ scopeLabel }}
              <button type="button" :aria-label="`Quitar filtro ${scopeLabel}`" @click="pickScope('all')">
                <UIcon name="i-lucide-x" class="size-3.5" aria-hidden="true" />
              </button>
            </span>
            <input
              ref="inputRef"
              :value="query"
              type="text"
              class="gs-field"
              role="combobox"
              aria-label="Buscar productos, clientes, ventas, páginas o acciones"
              aria-expanded="true"
              aria-haspopup="listbox"
              aria-autocomplete="list"
              :aria-controls="listboxId"
              :aria-activedescendant="activeDomId"
              :placeholder="isPhone ? 'Busca productos, clientes…' : 'Busca productos, clientes, ventas, páginas o acciones'"
              autocomplete="off"
              autocorrect="off"
              spellcheck="false"
              enterkeyhint="go"
              @input="onInput"
              @keydown="search.onKeydown"
            />
            <UButton
              v-if="query"
              icon="i-lucide-x"
              color="neutral"
              variant="ghost"
              class="gs-clear"
              aria-label="Borrar búsqueda"
              @click="clearQuery"
            />
            <kbd v-if="!isPhone" class="gs-kbd gs-esc" aria-hidden="true">Esc</kbd>
          </div>

          <div class="gs-scope-wrap" :class="{ 'is-start': chipsOverflow.start, 'is-end': chipsOverflow.end }">
            <div ref="chipsRef" class="gs-scope" role="group" aria-label="Filtrar resultados" @scroll.passive="measureChips">
              <button
                v-for="s in visibleScopes"
                :key="s"
                type="button"
                class="gs-chip"
                :aria-pressed="scope === s ? 'true' : 'false'"
                tabindex="-1"
                @click="pickScope(s)"
              >
                <UIcon v-if="scope === s" name="i-lucide-check" class="size-3.5" aria-hidden="true" />
                {{ SCOPE_LABELS[s] }}
              </button>
            </div>
            <button
              v-if="chipsOverflow.start"
              type="button"
              class="gs-scope-fade gs-scope-fade--start"
              tabindex="-1"
              aria-hidden="true"
              @click="scrollChips(-1)"
            >
              <UIcon name="i-lucide-chevron-left" class="size-4" />
            </button>
            <button
              v-if="chipsOverflow.end"
              type="button"
              class="gs-scope-fade gs-scope-fade--end"
              tabindex="-1"
              aria-hidden="true"
              @click="scrollChips(1)"
            >
              <UIcon name="i-lucide-chevron-right" class="size-4" />
            </button>
          </div>

          <p v-if="showTip" class="gs-tip">
            <UIcon name="i-lucide-info" class="size-3.5 shrink-0" aria-hidden="true" />
            <span>
              Escribe <kbd class="gs-kbd">&gt;</kbd> para acciones · <kbd class="gs-kbd">#</kbd> para folios y guías ·
              <kbd class="gs-kbd">Tab</kbd> para filtrar
            </span>
          </p>
        </div>

        <span class="sr-only" role="status" aria-live="polite">{{ liveMessage }}</span>

        <div class="gs-body">
          <div v-if="status === 'error'" class="gs-err" role="alert">
            <UIcon name="i-lucide-wifi-off" class="size-4 shrink-0" aria-hidden="true" />
            <span class="grow">
              <b>No pudimos buscar {{ joinSpanish(search.remoteScopes.value.map((r) => REMOTE_NOUNS[r])) }}</b><br />
              Revisa tu conexión e intenta de nuevo. Las páginas y acciones siguen funcionando.
            </span>
            <UButton color="neutral" variant="outline" size="sm" icon="i-lucide-refresh-cw" @click="search.retry()">
              Reintentar
            </UButton>
          </div>

          <div v-if="stateCopy" data-slot="gs-state" class="gs-empty">
            <UIcon :name="stateCopy.icon" class="size-6" aria-hidden="true" />
            <h3>{{ stateCopy.title }}</h3>
            <p v-if="stateCopy.body">{{ stateCopy.body }}</p>
          </div>

          <div :id="listboxId" role="listbox" aria-label="Resultados" class="gs-list">
            <div
              v-for="group in groups"
              :key="group.id"
              role="group"
              class="gs-grp"
              :class="{ 'gs-grp--context': group.id === 'context' }"
              :aria-labelledby="group.domId"
            >
              <div class="gs-gh" role="presentation">
                <span :id="group.domId">{{ group.label }}</span>
                <button
                  v-if="group.action"
                  type="button"
                  data-slot="gs-group-action"
                  class="gs-gh-action"
                  tabindex="-1"
                  :aria-label="group.action.ariaLabel"
                  @click="runGroupAction(group.action)"
                >
                  {{ group.action.label }}
                </button>
              </div>
              <GlobalSearchRow
                v-for="option in group.options"
                :key="option.domId"
                :option="option"
                :active="option.domId === activeDomId"
                :phone="isPhone"
                @select="search.runOption(option)"
                @primary="search.runPrimary(option)"
                @hover="search.setActiveIndex(search.options.value.indexOf(option))"
              />
            </div>
          </div>

          <div v-if="status === 'loading'" class="gs-grp gs-loading" aria-hidden="true">
            <div class="gs-gh">
              <span>{{ loadingLabel }}</span>
            </div>
            <div v-for="i in 3" :key="i" class="gs-r gs-r--skeleton">
              <span class="gs-sk gs-sk--tile" />
              <span class="gs-t">
                <span class="gs-sk" style="width: 62%; height: 12px" />
                <span class="gs-sk" style="width: 40%; height: 10px" />
              </span>
            </div>
          </div>
        </div>

        <div v-if="!isPhone" data-slot="gs-footer" class="gs-ft">
          <span v-for="hint in footerHints" :key="hint.label" class="gs-hint">
            <kbd v-for="k in hint.keys" :key="k" class="gs-kbd">
              <template v-if="k === '⌫'">
                <UIcon name="i-lucide-delete" class="size-3.5" aria-hidden="true" /><span class="sr-only">Retroceso</span>
              </template>
              <template v-else>{{ k }}</template>
            </kbd>
            <span>{{ hint.label }}</span>
          </span>
        </div>
      </div>
    </template>
  </UModal>
</template>
