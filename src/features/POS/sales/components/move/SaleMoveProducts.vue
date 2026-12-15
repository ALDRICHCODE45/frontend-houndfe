<script setup lang="ts">
/**
 * ODD move-sale T2 (S5, S6; doc 79 §3; boards 02-b and 04 «Productos»): each line in the destination.
 * Linked lines are used as they are, with the destination stock before → after (negative allowed,
 * said in words). A line not linked there asks — never chosen for the person — «Crear copia en …»
 * (linked copy without stock) or «Vincular con uno existente» with the candidates and why they match.
 * T3 item 8 (doc 79 §3.1): «Buscar uno de Norte» finds any product there that a link accepts, also
 * when no candidate came.
 * T4 (L10 M1, doc 79 §4/§11): a variant line links to a destination VARIANT (candidate or searched
 * row, sent as `targetVariantId`); two variants of one product are two choices.
 */
import StatusBadge from '@/core/shared/components/StatusBadge.vue'
import { computed } from 'vue'
import { HfRadioCards, type HfRadioCardItem } from '@/core/shared/components/selection'
import SaleMoveTargetSearch from './SaleMoveTargetSearch.vue'
import { matchReasonLabel } from '@/features/POS/products/utils/linkSuggestions'
import { formatCentsMXN } from '../../utils/currency.utils'
import { branchShortName, isVariantLine, signedCount, stockLine } from '../../utils/saleMove.utils'
import type { SaleMoveLine, SaleMoveLineChoice, SaleMoveProductCandidate } from '../../interfaces/sale-move.types'

const props = defineProps<{
  /** T3: a 409 CONFLICT said this part changed since the preview the person reviewed. */
  changed?: boolean
  lines: readonly SaleMoveLine[]
  choices: Readonly<Record<string, SaleMoveLineChoice>>
  targetName: string | null
  /** T3 item 8: for «Buscar uno de …» (null: no search, e.g. no destination yet). */
  saleId?: string | null
  targetTenantId?: string | null
}>()

const emit = defineEmits<{ choose: [lineId: string, choice: SaleMoveLineChoice] }>()

const short = computed(() => branchShortName(props.targetName))
const full = computed(() => props.targetName ?? 'la otra sucursal')
const readyCount = computed(
  () =>
    props.lines.filter((line) => {
      if (line.target.status === 'LINKED') return true
      const choice = props.choices[line.lineId]
      return choice && (choice.mode === 'COPY' || choice.targetProductId)
    }).length,
)

const lineName = (line: SaleMoveLine) => (line.variantName ? `${line.name} · ${line.variantName}` : line.name)
const quantityText = (line: SaleMoveLine) => `Cantidad: ${line.quantity}`

/** «Mismo SKU» → «mismo SKU»: only the first letter, so acronyms stay. */
const lowerFirst = (value: string) => value.charAt(0).toLowerCase() + value.slice(1)

const canSearch = computed(() => !!props.saleId && !!props.targetTenantId)

function candidateWords(candidates: readonly SaleMoveProductCandidate[]): string {
  if (candidates.length === 0) return canSearch.value ? `Sin coincidencias automáticas: búscalo en ${short.value}.` : `Sin coincidencias en ${short.value}.`
  const first = candidates[0]!
  const reasons = first.matchedBy.map((reason) => lowerFirst(matchReasonLabel(reason))).join(' y ')
  if (candidates.length === 1) return `1 coincidencia: «${first.name}»${reasons ? `, ${reasons}` : ''}.`
  return `${candidates.length} coincidencias en ${short.value}, por SKU, código de barras o nombre.`
}

function optionItems(line: SaleMoveLine): HfRadioCardItem[] {
  if (line.target.status !== 'NOT_LINKED') return []
  const items: HfRadioCardItem[] = []
  const { options, candidates } = line.target
  // Board 02-b: «Vincular» first when there is a match, «Copiar» otherwise.
  const ordered = candidates.length > 0 ? (['LINK_EXISTING', 'COPY'] as const) : (['COPY', 'LINK_EXISTING'] as const)
  for (const mode of ordered) {
    if (!options.includes(mode)) continue
    if (mode === 'COPY') {
      items.push({
        value: 'COPY',
        label: `Crear copia en ${short.value}`,
        description: `Crea una copia vinculada con el mismo precio y sin stock: quedará en ${signedCount(-line.quantity)}.`,
      })
    } else {
      items.push({
        value: 'LINK_EXISTING',
        label: 'Vincular con uno existente',
        description: candidateWords(candidates),
        disabled: candidates.length === 0 && !canSearch.value,
      })
    }
  }
  return items
}

/** T4 (M1): a candidate is a product, or one variant of it: the radio value names both. */
const candidateKey = (candidate: Pick<SaleMoveProductCandidate, 'productId' | 'variantId'>) =>
  candidate.variantId ? `${candidate.productId}:${candidate.variantId}` : candidate.productId

function choiceKey(choice: SaleMoveLineChoice | undefined): string | null {
  if (!choice?.targetProductId) return null
  return candidateKey({ productId: choice.targetProductId, variantId: choice.targetVariantId ?? null })
}

function candidateItems(line: SaleMoveLine): HfRadioCardItem[] {
  if (line.target.status !== 'NOT_LINKED') return []
  return line.target.candidates.map((candidate) => ({
    value: candidateKey(candidate),
    label: candidate.name,
    description: [candidate.sku ? `SKU ${candidate.sku}` : null, candidate.barcode ? `Código ${candidate.barcode}` : null, candidate.linked ? 'Ya está vinculado con otras sucursales' : null]
      .filter(Boolean)
      .join(' · '),
  }))
}

function candidateOf(line: SaleMoveLine, key: string): SaleMoveProductCandidate | undefined {
  return line.target.status === 'NOT_LINKED' ? line.target.candidates.find((candidate) => candidateKey(candidate) === key) : undefined
}

/** The choice a candidate makes: its product and, for a variant line, its variant. */
function candidateChoice(candidate: SaleMoveProductCandidate): SaleMoveLineChoice {
  return candidate.variantId
    ? { mode: 'LINK_EXISTING', targetProductId: candidate.productId, targetVariantId: candidate.variantId }
    : { mode: 'LINK_EXISTING', targetProductId: candidate.productId }
}

function resolvedTitle(line: SaleMoveLine): string {
  const choice = props.choices[line.lineId]
  if (!choice) return `Este producto no está en ${full.value}. Elige qué hacer:`
  if (choice.mode === 'COPY') return `En ${full.value}: crear una copia, sin stock`
  const key = choiceKey(choice)
  const candidate = key ? candidateOf(line, key) : undefined
  const name = candidate?.name ?? (choice.targetProductId ? choice.targetName : null)
  return name ? `En ${full.value}: vincular con «${name}»` : `Elige el producto de ${full.value} para vincular:`
}

function chooseMode(line: SaleMoveLine, mode: string) {
  const current = props.choices[line.lineId]
  if (mode === 'COPY') emit('choose', line.lineId, { mode: 'COPY', targetProductId: null })
  else if (mode === 'LINK_EXISTING') {
    const candidates = line.target.status === 'NOT_LINKED' ? line.target.candidates : []
    if (current?.mode === 'LINK_EXISTING' && current.targetProductId) emit('choose', line.lineId, current)
    else if (candidates.length === 1) emit('choose', line.lineId, candidateChoice(candidates[0]!))
    else emit('choose', line.lineId, { mode: 'LINK_EXISTING', targetProductId: null })
  }
}

function chooseCandidate(line: SaleMoveLine, key: string) {
  const candidate = candidateOf(line, key)
  if (candidate) emit('choose', line.lineId, candidateChoice(candidate))
}

function chooseFound(line: SaleMoveLine, product: { productId: string; variantId: string | null; name: string }) {
  const candidate = candidateOf(line, candidateKey(product))
  if (candidate) {
    emit('choose', line.lineId, candidateChoice(candidate))
    return
  }
  emit('choose', line.lineId, {
    mode: 'LINK_EXISTING',
    targetProductId: product.productId,
    ...(product.variantId ? { targetVariantId: product.variantId } : {}),
    targetName: product.name,
  })
}
</script>

<template>
  <section id="sale-move-products" class="sale-move-sec" aria-labelledby="sale-move-products-title" data-testid="sale-move-products">
    <div class="sale-move-sech">
      <span class="sale-move-secnum" aria-hidden="true">2</span>
      <h3 id="sale-move-products-title">Productos en {{ full }}</h3>
      <StatusBadge v-if="changed" label="Cambió" tone="warning" aria-prefix="Sección:" data-testid="sale-move-changed" />
      <span class="sale-move-count"><b>{{ readyCount }} de {{ lines.length }}</b> listos</span>
    </div>
    <p class="sale-move-d">Los vinculados se usan tal cual. Precios y descuentos se conservan como se cobraron.</p>

    <div class="sale-move-lines">
      <div class="sale-move-lnh" aria-hidden="true">
        <span>Producto</span>
        <span class="sale-move-r">Total</span>
        <span class="sale-move-r">En {{ short }}</span>
      </div>

      <div
        v-for="line in lines"
        :id="`sale-move-line-${line.lineId}`"
        :key="line.lineId"
        class="sale-move-lnw"
        :data-pending="line.target.status === 'NOT_LINKED' && !choices[line.lineId] ? 'true' : 'false'"
        data-testid="sale-move-line"
      >
        <div class="sale-move-ln">
          <span>
            <span class="sale-move-nm">{{ lineName(line) }}</span>
            <span class="sale-move-sub">{{ quantityText(line) }}</span>
            <span
              v-if="line.target.status === 'LINKED' && stockLine(line.target, targetName).warning"
              class="sale-move-hint--warn"
              role="status"
            >
              <UIcon name="i-lucide-package-x" class="size-3.5" aria-hidden="true" />
              <span>{{ stockLine(line.target, targetName).warning }}</span>
            </span>
            <span
              v-else-if="choices[line.lineId]?.mode === 'COPY'"
              class="sale-move-hint--warn"
              role="status"
            >
              <UIcon name="i-lucide-package-x" class="size-3.5" aria-hidden="true" />
              <span>La copia empieza sin stock: quedará en {{ signedCount(-line.quantity) }}. Se permite y queda el aviso en el kardex.</span>
            </span>
          </span>
          <span class="sale-move-amt">{{ formatCentsMXN(line.totalCents) }}</span>
          <span class="sale-move-dst">
            <template v-if="line.target.status === 'LINKED'">
              <StatusBadge label="Vinculado" tone="success" :aria-prefix="`En ${short}:`" />
              <span
                class="sale-move-stk"
                :data-tone="line.target.negativeWarning ? 'warning' : undefined"
                :aria-label="stockLine(line.target, targetName).label"
                :title="stockLine(line.target, targetName).label"
              >{{ stockLine(line.target, targetName).text }}</span>
            </template>
            <template v-else-if="!choices[line.lineId]">
              <StatusBadge label="Falta elegir" tone="warning" :aria-prefix="`En ${short}:`" />
              <span class="sale-move-stk">No está en {{ short }}</span>
            </template>
            <template v-else-if="choices[line.lineId]!.mode === 'COPY'">
              <StatusBadge label="Se copia" tone="info" :aria-prefix="`En ${short}:`" />
              <span class="sale-move-stk" data-tone="warning" :aria-label="`Stock en ${short}: 0, quedará en ${signedCount(-line.quantity)}`">Stock 0 → {{ signedCount(-line.quantity) }}</span>
            </template>
            <template v-else>
              <StatusBadge :label="choices[line.lineId]!.targetProductId ? 'Se vincula' : 'Falta elegir'" :tone="choices[line.lineId]!.targetProductId ? 'info' : 'warning'" :aria-prefix="`En ${short}:`" />
            </template>
          </span>
        </div>

        <div v-if="line.target.status === 'NOT_LINKED'" class="sale-move-rsv" role="group" :aria-labelledby="`sale-move-rsv-${line.lineId}`">
          <h4 :id="`sale-move-rsv-${line.lineId}`">{{ resolvedTitle(line) }}</h4>
          <HfRadioCards
            :items="optionItems(line)"
            :model-value="choices[line.lineId]?.mode ?? null"
            :label="`Qué hacer con ${lineName(line)} en ${short}`"
            selected-label=""
            @update:model-value="chooseMode(line, $event)"
          />
          <template v-if="choices[line.lineId]?.mode === 'LINK_EXISTING'">
            <HfRadioCards
              v-if="line.target.candidates.length > 0"
              :items="candidateItems(line)"
              :model-value="choiceKey(choices[line.lineId])"
              :label="`Producto de ${short} para vincular`"
              selected-label=""
              @update:model-value="chooseCandidate(line, $event)"
            >
              <template #preview="{ item }">
                <span class="sale-move-reasons">
                  <span v-for="reason in candidateOf(line, item.value)?.matchedBy ?? []" :key="reason" class="sale-move-chip">{{ matchReasonLabel(reason) }}</span>
                </span>
              </template>
            </HfRadioCards>
            <SaleMoveTargetSearch
              v-if="canSearch"
              :sale-id="saleId!"
              :target-tenant-id="targetTenantId!"
              :target-name="targetName"
              :line-name="lineName(line)"
              :variant-line="isVariantLine(line)"
              @pick="chooseFound(line, $event)"
            />
            <p class="sale-move-hint">Se vinculan para siempre: al editar uno te preguntaremos si aplicar el cambio en el otro.</p>
          </template>
        </div>
      </div>
    </div>
  </section>
</template>
