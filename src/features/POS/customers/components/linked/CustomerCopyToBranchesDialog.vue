<script setup lang="ts">
/**
 * linked-customers T2 (board 04 «Copiar a sucursales…», S2, S3, S4; handoff 76 §4.1, §5.2): one
 * dialog for one or many customers. Pick the branches (selectable rows; a branch without
 * «Crear clientes» stays visible, disabled, with the reason), what is copied (toggle chips per §4.1
 * group; «Lista de precios y forma de pago» off by default) and read in words that sales, balances
 * and credit are never copied. `onDuplicate: ASK`: a customer that already exists there with the
 * same phone or email is not duplicated — its row shows the candidates with «Vincular con este» or
 * «Crear otro». Results per customer and branch; «Reintentar» is idempotent.
 */
import { computed, reactive, ref, useId, watch } from 'vue'
import EmptyState from '@/core/shared/components/EmptyState.vue'
import HfSelectableRows from '@/core/shared/components/selection/HfSelectableRows.vue'
import HfToggleChips from '@/core/shared/components/selection/HfToggleChips.vue'
import { customerLinksApi, decisionErrorMessage } from '../../api/customer-links.api'
import { readCustomerMoved } from '@/features/POS/sales/utils/customerMovedError'
import {
  COPY_INCLUDE_GROUPS,
  type CopyInclude,
  type CopyIncludeGroup,
  type CopyOnDuplicate,
  type CustomerCopyItemOutcome,
  type CustomerCopyResult,
  type CustomerDuplicateCandidate,
  type LinkableCustomerBranch,
} from '../../interfaces/customer-links.types'
import { copyResultView, joinNames, matchedByShort } from '../../utils/linkedCustomers'

const props = defineProps<{
  customers: ReadonlyArray<{ id: string; fullName: string }>
  currentBranchName: string
  /**
   * ODD move-user-customer T4 (board 05 caso 2): «Copiar a Norte y vincular» opens it with that
   * branch chosen; one where the person cannot create customers is dropped once the list arrives.
   */
  preselect?: readonly string[]
}>()

const open = defineModel<boolean>('open', { default: false })
const emit = defineEmits<{ copied: [] }>()

/** §4.1: at most 200 customers per request. */
const ITEMS_PER_CALL = 200

const uid = useId()
const branches = ref<LinkableCustomerBranch[] | null>(null)
const branchesLoading = ref(false)
const branchesError = ref(false)
const selected = ref<string[]>([])
const groups = ref<CopyIncludeGroup[]>([])
const selectError = ref('')
const submitting = ref(false)
const submitError = ref('')
const outcomes = ref<CustomerCopyItemOutcome[] | null>(null)
const rowBusy = reactive<Record<string, boolean>>({})
const rowError = reactive<Record<string, string>>({})
let loadRequest = 0

/** §4.1 defaults: everything except the commercial group. */
const DEFAULT_GROUPS: CopyIncludeGroup[] = ['data', 'fiscal', 'notes', 'addresses', 'pets']
const GROUP_ITEMS = [
  { value: 'data', label: 'Teléfono y correo' },
  { value: 'fiscal', label: 'Datos fiscales' },
  { value: 'notes', label: 'Notas' },
  { value: 'addresses', label: 'Direcciones' },
  { value: 'pets', label: 'Mascotas' },
  { value: 'commercial', label: 'Lista de precios y forma de pago' },
]

async function loadBranches() {
  const current = ++loadRequest
  branchesLoading.value = true
  branchesError.value = false
  try {
    const items = await customerLinksApi.listBranches()
    if (current === loadRequest) {
      branches.value = items
      selected.value = selected.value.filter((tenantId) => items.some((branch) => branch.tenantId === tenantId && branch.canCreate))
    }
  } catch {
    if (current === loadRequest) {
      branches.value = null
      branchesError.value = true
    }
  } finally {
    if (current === loadRequest) branchesLoading.value = false
  }
}

watch(
  open,
  (isOpen) => {
    if (!isOpen) return
    selected.value = [...(props.preselect ?? [])]
    groups.value = [...DEFAULT_GROUPS]
    selectError.value = ''
    submitError.value = ''
    outcomes.value = null
    for (const key of Object.keys(rowBusy)) delete rowBusy[key]
    for (const key of Object.keys(rowError)) delete rowError[key]
    void loadBranches()
  },
  { immediate: true },
)

const list = computed(() => branches.value ?? [])
const branchName = (tenantId: string) => list.value.find((branch) => branch.tenantId === tenantId)?.name ?? 'otra sucursal'
const rows = computed(() =>
  list.value.map((branch) => ({
    value: branch.tenantId,
    label: branch.name,
    description: branch.canCreate ? 'Puedes crear clientes aquí' : `Te falta el permiso «Crear clientes» en ${branch.name}.`,
    disabled: !branch.canCreate,
  })),
)
const creatable = computed(() => list.value.filter((branch) => branch.canCreate).length)
const countLabel = (count: number) => `${count} de ${creatable.value} ${creatable.value === 1 ? 'sucursal' : 'sucursales'}`

const single = computed(() => props.customers.length === 1)
const title = computed(() =>
  single.value ? `Copiar a ${props.customers[0]?.fullName ?? 'este cliente'} a otras sucursales` : `Copiar ${props.customers.length} clientes a otras sucursales`,
)
const description = computed(() => {
  const names = props.customers.map((customer) => customer.fullName)
  const shown = names.length > 3 ? `${names.slice(0, 3).join(', ')} y ${names.length - 3} más` : joinNames(names)
  const linked = single.value
    ? `La copia queda vinculada: su ficha dirá «Mismo cliente que en ${props.currentBranchName}».`
    : `Cada copia queda vinculada: su ficha dirá «Mismo cliente que en ${props.currentBranchName}».`
  return single.value ? linked : `${shown}. ${linked}`
})
const submitLabel = computed(() => {
  const count = selected.value.length
  if (count === 0) return 'Copiar'
  return count === 1 ? 'Copiar a 1 sucursal' : `Copiar a ${count} sucursales`
})
const preview = computed(() => {
  const count = selected.value.length
  if (count === 0) return ''
  const total = count * props.customers.length
  const where = joinNames(selected.value.map(branchName))
  const first = total === 1 ? `Se creará 1 cliente en ${where}.` : `Se crearán hasta ${total} clientes en ${where}.`
  return `${first} Si allí ya hay uno con el mismo teléfono o correo, no se duplica: te preguntamos qué hacer.`
})

watch(selected, () => {
  if (selected.value.length > 0) selectError.value = ''
})

const include = computed<CopyInclude>(
  () => Object.fromEntries(COPY_INCLUDE_GROUPS.map((group) => [group, groups.value.includes(group)])) as CopyInclude,
)
/** Retries send what was asked, per branch. */
const askedInclude = ref<CopyInclude | null>(null)

async function submit() {
  if (submitting.value) return
  if (selected.value.length === 0) {
    selectError.value = 'Elige al menos una sucursal.'
    return
  }
  // The branches' list order, not the click order.
  const order = list.value.map((branch) => branch.tenantId).filter((id) => selected.value.includes(id))
  const asked = include.value
  const items = props.customers.map((customer) => ({
    sourceCustomerId: customer.id,
    targets: order.map((tenantId) => ({ tenantId, include: asked, onDuplicate: 'ASK' as const })),
  }))
  submitting.value = true
  submitError.value = ''
  try {
    const result: CustomerCopyItemOutcome[] = []
    for (let start = 0; start < items.length; start += ITEMS_PER_CALL) {
      result.push(...(await customerLinksApi.copy(items.slice(start, start + ITEMS_PER_CALL))))
    }
    askedInclude.value = asked
    outcomes.value = result
    if (result.some((item) => item.results.some((entry) => entry.status === 'CREATED' || entry.status === 'LINKED'))) emit('copied')
  } catch (error) {
    // ODD move-user-customer T4 (backend after 80335f2c): a moved customer is not copied from here.
    const moved = readCustomerMoved(error)
    submitError.value = moved
      ? `Este cliente se movió a ${moved.branchName ?? 'otra sucursal'}: ya no se copia desde aquí. Trabaja con su ficha de allá.`
      : 'No se pudo copiar. Inténtalo de nuevo en un momento; reintentar no duplica nada.'
  } finally {
    submitting.value = false
  }
}

const customerName = (id: string) => props.customers.find((customer) => customer.id === id)?.fullName ?? 'Cliente'
const rowKey = (customerId: string, tenantId: string) => `${customerId}:${tenantId}`

const ICONS = { success: 'i-lucide-circle-check', warning: 'i-lucide-triangle-alert', danger: 'i-lucide-circle-x', neutral: 'i-lucide-circle-minus' } as const
const TONE_CLASS = {
  success: 'text-[var(--hf-success)]',
  warning: 'text-[var(--hf-warning)]',
  danger: 'text-[var(--hf-danger)]',
  neutral: 'text-[var(--hf-muted)]',
} as const

const resultGroups = computed(() =>
  (outcomes.value ?? []).map((item) => ({
    item,
    name: customerName(item.sourceCustomerId),
    rows: item.results.map((result) => ({ result, name: branchName(result.tenantId), view: copyResultView(result, branchName(result.tenantId)) })),
  })),
)
const resultSummary = computed(() => {
  const all = resultGroups.value.flatMap((group) => group.rows)
  const created = all.filter((row) => row.result.status === 'CREATED').length
  const linked = all.filter((row) => row.result.status === 'LINKED').length
  const already = all.filter((row) => row.result.status === 'SKIPPED' && row.result.reason === 'ALREADY_LINKED').length
  const ask = all.filter((row) => row.result.status === 'SKIPPED' && (row.result.reason === 'POSSIBLE_DUPLICATE' || row.result.reason === 'AMBIGUOUS_DUPLICATE')).length
  const pending = all.length - created - linked - already - ask
  const parts: string[] = []
  if (created > 0) parts.push(created === 1 ? 'Se creó 1 cliente' : `Se crearon ${created} clientes`)
  if (linked > 0) parts.push(linked === 1 ? '1 se vinculó con uno que ya existía' : `${linked} se vincularon con los que ya existían`)
  if (already > 0) parts.push(already === 1 ? '1 ya estaba vinculado' : `${already} ya estaban vinculados`)
  if (ask > 0) parts.push(ask === 1 ? '1 ya existe allí: dinos qué hacer' : `${ask} ya existen allí: dinos qué hacer`)
  if (pending > 0) parts.push(pending === 1 ? '1 por revisar' : `${pending} por revisar`)
  if (parts.length === 0) return 'No se creó ningún cliente.'
  const sentence = parts.join(', ')
  return `${sentence.charAt(0).toUpperCase()}${sentence.slice(1)}.`
})

function replaceResult(customerId: string, next: CustomerCopyResult) {
  outcomes.value = (outcomes.value ?? []).map((outcome) =>
    outcome.sourceCustomerId === customerId
      ? { ...outcome, results: outcome.results.map((entry) => (entry.tenantId === next.tenantId ? next : entry)) }
      : outcome,
  )
}

async function runRow(customerId: string, tenantId: string, work: () => Promise<CustomerCopyResult | null>) {
  const key = rowKey(customerId, tenantId)
  if (rowBusy[key]) return
  rowBusy[key] = true
  delete rowError[key]
  try {
    const next = await work()
    if (!next) {
      rowError[key] = `No se pudo: ${customerName(customerId)} ya no está en ${props.currentBranchName}.`
      return
    }
    replaceResult(customerId, next)
    if (next.status === 'CREATED' || next.status === 'LINKED') emit('copied')
  } catch (error) {
    rowError[key] = decisionErrorMessage(error)
  } finally {
    rowBusy[key] = false
  }
}

/** The same branch again, with another `onDuplicate` (§4.1; idempotent). */
function copyAgain(customerId: string, tenantId: string, onDuplicate: CopyOnDuplicate) {
  return runRow(customerId, tenantId, async () => {
    const [item] = await customerLinksApi.copy([
      { sourceCustomerId: customerId, targets: [{ tenantId, include: askedInclude.value ?? include.value, onDuplicate }] },
    ])
    if (!item || item.error) return null
    return item.results.find((entry) => entry.tenantId === tenantId) ?? null
  })
}

/** «Vincular con este»: a visible candidate is linked by id (§5.2 SAME); a hidden one only alone (LINK). */
function linkWith(customerId: string, tenantId: string, candidate: CustomerDuplicateCandidate) {
  if (!candidate.customerId) return copyAgain(customerId, tenantId, 'LINK')
  const otherId = candidate.customerId
  return runRow(customerId, tenantId, async () => {
    await customerLinksApi.decide({ customerId, other: { tenantId, customerId: otherId }, answer: 'SAME' })
    return { tenantId, status: 'LINKED', customerId: otherId }
  })
}

const canLinkCandidate = (result: CustomerCopyResult, candidate: CustomerDuplicateCandidate) =>
  result.status === 'SKIPPED' && (candidate.customerId !== null || result.candidates.length === 1)
</script>

<template>
  <UModal
    v-model:open="open"
    class="hf-dialog"
    :title="outcomes ? 'Resultado de la copia' : title"
    :description="outcomes ? `Desde ${currentBranchName}` : description"
    :dismissible="!submitting"
    :content="{ class: 'hf-theme hf-ui sm:max-w-xl' }"
    :ui="{ header: 'shrink-0 pe-14 sm:pe-14' }"
  >
    <template #body>
      <div v-if="outcomes" class="flex flex-col gap-4" data-testid="customer-copy-results">
        <p class="text-sm text-[var(--hf-ink)]" role="status">{{ resultSummary }}</p>
        <section v-for="group in resultGroups" :key="group.item.sourceCustomerId" class="flex flex-col gap-2">
          <h3 v-if="customers.length > 1" class="font-semibold text-[var(--hf-heading)]">{{ group.name }}</h3>
          <p v-if="group.item.error" class="flex items-start gap-1.5 text-[13px] text-[var(--hf-muted)]" data-testid="customer-copy-result">
            <UIcon name="i-lucide-circle-minus" class="mt-px size-4 shrink-0" aria-hidden="true" />
            Ya no está en {{ currentBranchName }}: no se copió.
          </p>
          <ul v-else class="flex flex-col divide-y divide-[var(--hf-border)] rounded-[var(--hf-radius-card)] border border-[var(--hf-border)]">
            <li
              v-for="row in group.rows"
              :key="row.result.tenantId"
              class="grid grid-cols-[20px_minmax(0,1fr)] gap-x-3 p-3"
              data-testid="customer-copy-result"
              :data-customer="group.item.sourceCustomerId"
              :data-tenant="row.result.tenantId"
              :data-status="row.result.status"
            >
              <UIcon :name="ICONS[row.view.tone]" class="mt-0.5 size-5" :class="TONE_CLASS[row.view.tone]" aria-hidden="true" />
              <div class="flex min-w-0 flex-col gap-1">
                <p class="flex flex-wrap items-center gap-2 font-semibold text-[var(--hf-heading)]">
                  {{ row.name }} <span class="hf-status-badge" :data-tone="row.view.tone">{{ row.view.badge }}</span>
                </p>
                <p class="text-[13px] text-[var(--hf-ink)]">{{ row.view.text }}</p>

                <!-- POSSIBLE / AMBIGUOUS duplicate: who is there and the two ways out. -->
                <template v-if="row.result.status === 'SKIPPED' && row.result.candidates.length">
                  <ul class="mt-1 flex flex-col gap-2">
                    <li
                      v-for="(candidate, index) in row.result.candidates"
                      :key="candidate.customerId ?? `${candidate.customerName}-${index}`"
                      class="flex flex-wrap items-center gap-2 text-[13px]"
                      data-testid="customer-copy-candidate"
                    >
                      <span class="min-w-0 flex-1">
                        <span class="font-semibold text-[var(--hf-heading)]">{{ candidate.customerName }}</span>
                        <span v-if="candidate.matchedBy.length" class="text-[var(--hf-muted)]"> · {{ matchedByShort(candidate.matchedBy) }}</span>
                        <span v-if="!candidate.customerId" class="block text-xs text-[var(--hf-muted)]">Solo ves el nombre: no puedes ver los clientes de {{ row.name }}.</span>
                      </span>
                      <UButton
                        v-if="canLinkCandidate(row.result, candidate)"
                        variant="outline"
                        color="neutral"
                        class="min-h-11 justify-center max-sm:w-full"
                        icon="i-lucide-link"
                        label="Vincular con este"
                        :aria-label="`Vincular con ${candidate.customerName} de ${row.name}`"
                        :loading="rowBusy[rowKey(group.item.sourceCustomerId, row.result.tenantId)]"
                        @click="linkWith(group.item.sourceCustomerId, row.result.tenantId, candidate)"
                      />
                    </li>
                  </ul>
                  <UButton
                    variant="ghost"
                    color="neutral"
                    class="mt-1 min-h-11 justify-center self-start max-sm:w-full"
                    icon="i-lucide-user-plus"
                    label="Crear otro (son distintos)"
                    :aria-label="`Crear otro cliente en ${row.name}: son personas distintas`"
                    :disabled="rowBusy[rowKey(group.item.sourceCustomerId, row.result.tenantId)]"
                    @click="copyAgain(group.item.sourceCustomerId, row.result.tenantId, 'CREATE')"
                  />
                </template>

                <UButton
                  v-if="row.view.retry"
                  variant="outline"
                  color="neutral"
                  class="mt-1 min-h-11 justify-center self-start max-sm:w-full"
                  icon="i-lucide-refresh-cw"
                  :label="`Reintentar en ${row.name}`"
                  :loading="rowBusy[rowKey(group.item.sourceCustomerId, row.result.tenantId)]"
                  @click="copyAgain(group.item.sourceCustomerId, row.result.tenantId, 'ASK')"
                />
                <p
                  v-if="rowError[rowKey(group.item.sourceCustomerId, row.result.tenantId)]"
                  class="flex items-start gap-1.5 text-[13px] font-medium text-[var(--hf-danger)]"
                  role="alert"
                >
                  <UIcon name="i-lucide-circle-alert" class="mt-px size-4 shrink-0" aria-hidden="true" />
                  {{ rowError[rowKey(group.item.sourceCustomerId, row.result.tenantId)] }}
                </p>
              </div>
            </li>
          </ul>
        </section>
        <p class="flex items-start gap-1.5 text-xs text-[var(--hf-muted)]">
          <UIcon name="i-lucide-info" class="mt-px size-3.5 shrink-0" aria-hidden="true" />
          Lo que ya se creó se queda. En {{ currentBranchName }} no cambió nada. Reintentar nunca duplica un cliente.
        </p>
      </div>

      <div v-else-if="branchesLoading && !branches" class="flex flex-col gap-2" aria-busy="true">
        <p class="text-sm text-[var(--hf-muted)]">Buscando tus sucursales…</p>
        <USkeleton v-for="n in 2" :key="n" class="h-12 w-full" />
      </div>

      <EmptyState
        v-else-if="branchesError"
        kind="error"
        title="No se pudieron cargar tus sucursales"
        description="Inténtalo de nuevo en un momento."
        action-label="Reintentar"
        @action="loadBranches()"
      />

      <EmptyState
        v-else-if="list.length === 0"
        title="No hay otra sucursal"
        :description="`Solo perteneces a ${currentBranchName}, así que no hay a dónde copiar.`"
      />

      <form v-else :id="`${uid}-form`" class="flex flex-col gap-5" data-testid="customer-copy-form" @submit.prevent="submit">
        <section class="flex flex-col gap-2">
          <h3 :id="`${uid}-branches`" class="text-sm font-semibold text-[var(--hf-heading)]">A qué sucursales</h3>
          <HfSelectableRows
            v-model="selected"
            :items="rows"
            :labelledby="`${uid}-branches`"
            :count-label="countLabel"
            :error="selectError || undefined"
          />
        </section>

        <section class="flex flex-col gap-2">
          <h3 :id="`${uid}-what`" class="text-sm font-semibold text-[var(--hf-heading)]">Qué se copia</h3>
          <HfToggleChips v-model="groups" :items="GROUP_ITEMS" :labelledby="`${uid}-what`" />
          <p class="text-[13px] text-[var(--hf-muted)]">El nombre siempre se copia. Direcciones y mascotas se copian como nuevas en cada sucursal.</p>
        </section>

        <p
          class="flex items-start gap-2 rounded-[var(--hf-radius-card)] border border-[var(--hf-border)] bg-[var(--hf-surface-muted)] px-3 py-2.5 text-[13px] text-[var(--hf-ink)]"
          data-testid="customer-copy-never"
        >
          <UIcon name="i-lucide-wallet" class="mt-px size-4 shrink-0 text-[var(--hf-muted)]" aria-hidden="true" />
          <span>
            <span class="font-semibold text-[var(--hf-heading)]">Nunca se copian ventas, cobros, saldo a favor, crédito ni deuda.</span>
            En cada sucursal el cliente empieza sin compras y en $0.00.
          </span>
        </p>

        <p v-if="preview" class="flex items-start gap-1.5 text-[13px] text-[var(--hf-ink)]" aria-live="polite">
          <UIcon name="i-lucide-info" class="mt-px size-4 shrink-0 text-[var(--hf-muted)]" aria-hidden="true" />
          {{ preview }}
        </p>
        <p v-if="submitError" class="flex items-start gap-1.5 text-[13px] font-medium text-[var(--hf-danger)]" role="alert">
          <UIcon name="i-lucide-circle-alert" class="mt-px size-4 shrink-0" aria-hidden="true" />
          {{ submitError }}
        </p>
      </form>
    </template>

    <template #footer>
      <div class="flex w-full justify-end gap-3">
        <template v-if="outcomes">
          <UButton label="Listo" color="primary" class="hf-primary-control justify-center" @click="open = false" />
        </template>
        <template v-else>
          <UButton label="Cancelar" color="neutral" variant="outline" class="justify-center" :disabled="submitting" @click="open = false" />
          <UButton
            v-if="list.length > 0"
            :label="submitLabel"
            type="submit"
            :form="`${uid}-form`"
            color="primary"
            class="hf-primary-control justify-center"
            :loading="submitting"
            data-testid="customer-copy-submit"
          />
        </template>
      </div>
    </template>
  </UModal>
</template>
