<script setup lang="ts">
/**
 * linked-customers T4 — «Posibles duplicados» (`/pos/customers/duplicados`; board 06; handoff 76
 * §5.4; S3, S4, S5). The pairs of this branch whose phone or e-mail matches a customer of another
 * branch, left in «Decidir después». Nothing links by itself: each pair is decided here.
 *
 * Tabs «Por revisar» (PENDING) and «Marcados como distintos» (DISTINCT, with «Deshacer»). Pending
 * pairs are grouped by the strength of the match (phone and e-mail · phone only · e-mail only) with
 * the reason in words; each offers «Son el mismo», «Son distintos», «Comparar» and «Abrir»; «Vincular
 * los N…» exists only for the exact group and always confirms. Pages of 50 by cursor («Cargar más»).
 * Deciding needs update:Customer; reading, read:Customer. The route is only for users with more than
 * one branch (S1). No count badge in the menu: the API has no count, and reading the inbox on every
 * screen would cost a request (only this page reads it).
 */
import { computed, ref } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import EmptyState from '@/core/shared/components/EmptyState.vue'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import CustomerDuplicatePairRow from '../components/linked/CustomerDuplicatePairRow.vue'
import CustomerDuplicatesBulkDialog from '../components/linked/CustomerDuplicatesBulkDialog.vue'
import { useDuplicatesInbox } from '../composables/useDuplicatesInbox'
import { useOpenCustomerInBranch } from '../composables/useOpenCustomerInBranch'
import type { InboxPair, InboxStatus } from '../interfaces/customer-links.types'
import { groupInboxPairs, inboxDoneText } from '../utils/duplicatesInbox'
import '../styles/clients-visual.css'

declare const useToast: () => {
  add: (options: { title: string; description?: string; color?: 'success' | 'error' | 'warning' | 'primary' | 'neutral' }) => void
}

const router = useRouter()
const toast = useToast()
const authStore = useAuthStore()
const canRead = computed(() => authStore.userCan('read', 'Customer'))
const canAnswer = computed(() => authStore.userCan('update', 'Customer'))
const branchName = computed(
  () => authStore.memberships?.find((tenant: { id: string }) => tenant.id === authStore.currentTenantId)?.name ?? 'esta sucursal',
)

const tab = ref<InboxStatus>('PENDING')
const inbox = useDuplicatesInbox(tab, canRead)
const groups = computed(() => groupInboxPairs(inbox.pairs.value))
const openCount = computed(() => inbox.pairs.value.filter((pair) => inbox.outcomes.get(pair.id)?.state !== 'done').length)
const countText = computed(() => {
  if (tab.value !== 'PENDING') return ''
  const count = openCount.value
  if (inbox.hasMore.value) return `Más de ${count} pares por revisar`
  return count === 1 ? '1 par por revisar' : `${count} pares por revisar`
})

const TABS: Array<{ value: InboxStatus; label: string }> = [
  { value: 'PENDING', label: 'Por revisar' },
  { value: 'DISTINCT', label: 'Marcados como distintos' },
]
function selectTab(value: InboxStatus) {
  if (tab.value === value) return
  tab.value = value
  void inbox.refetch()
}

// «Vincular los N…» (exact group only).
const bulkOpen = ref(false)
const bulkBusy = ref(false)
const bulkPairs = computed(() =>
  (groups.value.find((group) => group.kind === 'both')?.pairs ?? []).filter((pair) => inbox.outcomes.get(pair.id)?.state !== 'done'),
)
async function confirmBulk(selected: InboxPair[]) {
  if (selected.length === 0) return
  bulkBusy.value = true
  const { linked, failed } = await inbox.linkAll(selected)
  bulkBusy.value = false
  bulkOpen.value = false
  const word = (count: number) => (count === 1 ? '1 par' : `${count} pares`)
  if (failed.length === 0) {
    toast.add({ title: `Vinculaste ${word(linked)}`, description: 'Cada ficha ya dice «Mismo cliente que en …».', color: 'success' })
  } else {
    toast.add({
      title: linked > 0 ? `Vinculaste ${word(linked)}; ${word(failed.length)} no` : 'No se vinculó ningún par',
      description: 'Cada par dice por qué en la lista.',
      color: 'warning',
    })
  }
}

function openHere(pair: InboxPair) {
  void router.push({ name: 'pos-customer-detail', params: { id: pair.customer.customerId } })
}
const { openInBranch } = useOpenCustomerInBranch()
function openOther(pair: InboxPair) {
  if (!pair.other.customerId) return
  void openInBranch({ tenantId: pair.other.tenantId, customerId: pair.other.customerId }, { fromCustomerId: pair.customer.customerId })
}

const loadingMore = computed(() => inbox.isFetchingNextPage.value)
const moreFailed = computed(() => inbox.isFetchNextPageError.value)
</script>

<template>
  <div class="flex w-full min-w-0 flex-col gap-6 md:px-10">
    <section class="hf-theme hf-ui clients-visual flex w-full min-w-0 flex-col gap-6" aria-labelledby="duplicates-title">
      <header class="hf-page-header">
        <nav class="duplicates-crumb" aria-label="Ruta">
          <UIcon name="i-lucide-arrow-left" class="size-3.5 md:hidden" aria-hidden="true" />
          <RouterLink to="/pos/customers">Clientes</RouterLink>
          <UIcon name="i-lucide-chevron-right" class="size-3.5 max-md:hidden" aria-hidden="true" />
          <span aria-current="page" class="max-md:hidden">Posibles duplicados</span>
        </nav>
        <h1 id="duplicates-title" class="hf-page-title">Posibles duplicados</h1>
        <p class="hf-page-subtitle">
          Clientes de {{ branchName }} con el mismo teléfono o correo que un cliente de otra sucursal. Nada se vincula solo: tú decides cada par.
        </p>
      </header>

      <EmptyState
        v-if="!canRead"
        kind="forbidden"
        title="No puedes ver clientes"
        description="Pide el permiso «Ver clientes» a quien administra tu negocio."
      />

      <div v-else class="hf-table-surface duplicates-surface">
        <div class="duplicates-tabs" role="tablist" aria-label="Posibles duplicados">
          <button
            v-for="item in TABS"
            :id="`duplicates-tab-${item.value}`"
            :key="item.value"
            type="button"
            role="tab"
            class="duplicates-tab"
            :aria-selected="tab === item.value"
            :aria-controls="`duplicates-panel-${item.value}`"
            :tabindex="tab === item.value ? 0 : -1"
            @click="selectTab(item.value)"
          >
            {{ item.label }}
          </button>
        </div>

        <div :id="`duplicates-panel-${tab}`" role="tabpanel" :aria-labelledby="`duplicates-tab-${tab}`" class="duplicates-panel">
          <p v-if="canAnswer === false && inbox.pairs.value.length > 0" class="duplicates-readonly" data-testid="duplicates-readonly">
            <UIcon name="i-lucide-lock" class="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            Para decidir hace falta el permiso «Editar clientes».
          </p>

          <div v-if="inbox.state.value === 'loading'" class="flex flex-col gap-3 p-4" aria-busy="true" aria-live="polite">
            <span class="sr-only">Buscando posibles duplicados…</span>
            <USkeleton v-for="n in 3" :key="n" class="h-16 w-full" />
          </div>

          <EmptyState
            v-else-if="inbox.state.value === 'error'"
            kind="error"
            :title="tab === 'PENDING' ? 'No se pudieron cargar los posibles duplicados' : 'No se pudieron cargar los marcados como distintos'"
            description="Inténtalo de nuevo en un momento."
            action-label="Reintentar"
            :action-loading="inbox.isFetching.value"
            @action="inbox.refetch()"
          />

          <EmptyState
            v-else-if="inbox.state.value === 'empty' && tab === 'PENDING'"
            icon="i-lucide-users"
            title="No hay posibles duplicados"
            :description="`Aquí aparecen los clientes de ${branchName} con el mismo teléfono o correo que uno de otra sucursal, para que decidas si son la misma persona.`"
          />

          <EmptyState
            v-else-if="inbox.state.value === 'empty'"
            icon="i-lucide-user-x"
            title="Ningún par marcado como distinto"
            description="Cuando digas que dos clientes son personas distintas, aparecen aquí y puedes deshacerlo."
          />

          <EmptyState
            v-else-if="inbox.state.value === 'done'"
            icon="i-lucide-circle-check"
            :title="`Revisaste ${inbox.pairs.value.length === 1 ? 'el par' : `los ${inbox.pairs.value.length} pares`}`"
            :description="inboxDoneText(inbox.counts)"
            action-label="Ver marcados como distintos"
            @action="selectTab('DISTINCT')"
          />

          <template v-else>
            <p v-if="countText" class="duplicates-count" role="status">{{ countText }}</p>

            <template v-if="tab === 'PENDING'">
              <section v-for="group in groups" :key="group.kind" class="duplicates-group" :aria-labelledby="`duplicates-group-${group.kind}`">
                <div class="duplicates-group__head">
                  <div class="min-w-0">
                    <h2 :id="`duplicates-group-${group.kind}`" class="duplicates-group__title">
                      {{ group.title }} · <span class="hf-figure">{{ group.pairs.length }}</span>
                    </h2>
                    <p class="duplicates-group__hint">{{ group.hint }}</p>
                  </div>
                  <UButton
                    v-if="group.kind === 'both' && canAnswer && bulkPairs.length > 1"
                    color="neutral"
                    variant="outline"
                    icon="i-lucide-link"
                    class="min-h-11 justify-center max-sm:w-full"
                    :label="`Vincular los ${bulkPairs.length}…`"
                    data-testid="duplicates-bulk"
                    @click="bulkOpen = true"
                  />
                </div>
                <ul class="duplicates-list">
                  <CustomerDuplicatePairRow
                    v-for="pair in group.pairs"
                    :key="pair.id"
                    :pair="pair"
                    :here-name="branchName"
                    :outcome="inbox.outcomes.get(pair.id) ?? null"
                    :can-answer="canAnswer"
                    mode="PENDING"
                    @resolve="inbox.resolve(pair, $event)"
                    @retry="inbox.retry(pair)"
                    @open="openHere(pair)"
                    @open-other="openOther(pair)"
                  />
                </ul>
              </section>
            </template>

            <template v-else>
              <ul class="duplicates-list">
                <CustomerDuplicatePairRow
                  v-for="pair in inbox.pairs.value"
                  :key="pair.id"
                  :pair="pair"
                  :here-name="branchName"
                  :outcome="inbox.outcomes.get(pair.id) ?? null"
                  :can-answer="canAnswer"
                  mode="DISTINCT"
                  @undo="inbox.undo(pair)"
                  @retry="inbox.retry(pair)"
                />
              </ul>
              <p class="duplicates-foot">
                <UIcon name="i-lucide-info" class="mt-px size-3.5 shrink-0" aria-hidden="true" />
                «Deshacer» lo regresa a «Por revisar» si vuelven a coincidir; no vincula nada.
              </p>
            </template>

            <div v-if="inbox.hasMore.value" class="flex flex-col gap-2 p-4">
              <p v-if="moreFailed" class="flex items-start gap-1.5 text-[13px] font-medium text-[var(--hf-danger)]" role="alert">
                <UIcon name="i-lucide-circle-alert" class="mt-px size-4 shrink-0" aria-hidden="true" />
                No se pudieron cargar más pares.
              </p>
              <UButton
                color="neutral"
                variant="outline"
                class="min-h-11 w-full justify-center"
                :label="moreFailed ? 'Reintentar' : 'Cargar más'"
                :loading="loadingMore"
                @click="inbox.fetchNextPage()"
              />
            </div>
          </template>
        </div>
      </div>
    </section>

    <CustomerDuplicatesBulkDialog v-if="bulkOpen" v-model:open="bulkOpen" :pairs="bulkPairs" :busy="bulkBusy" @confirm="confirmBulk" />
  </div>
</template>

<style scoped>
.duplicates-crumb {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  color: var(--hf-muted);
}

.duplicates-crumb a {
  color: var(--hf-action);
  font-weight: 500;
}

.duplicates-surface {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

/* system.md «Saved views» geometry: 44px tabs, the active one 600 with a 2px action underline. */
.duplicates-tabs {
  display: flex;
  gap: 4px;
  padding: 0 12px;
  border-bottom: 1px solid var(--hf-border);
  overflow-x: auto;
}

.duplicates-tab {
  min-height: 44px;
  padding: 0 12px;
  border-bottom: 2px solid transparent;
  color: var(--hf-muted);
  font-size: 14px;
  font-weight: 500;
  white-space: nowrap;
  cursor: pointer;
}

.duplicates-tab[aria-selected='true'] {
  border-bottom-color: var(--hf-action);
  color: var(--hf-heading);
  font-weight: 600;
}

.duplicates-tab:focus-visible {
  outline: 2px solid var(--hf-focus);
  outline-offset: -2px;
  border-radius: var(--hf-radius-control);
}

.duplicates-count {
  padding: 12px 16px 0;
  color: var(--hf-muted);
  font-size: 13px;
}

.duplicates-readonly {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  padding: 10px 16px;
  border-bottom: 1px solid var(--hf-border);
  color: var(--hf-muted);
  font-size: 13px;
}

.duplicates-group + .duplicates-group {
  border-top: 1px solid var(--hf-border);
}

.duplicates-group__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 16px;
  padding: 14px 16px 10px;
  background: var(--hf-table-head, var(--hf-surface-muted));
  border-bottom: 1px solid var(--hf-border);
}

.duplicates-group__title {
  color: var(--hf-heading);
  font-size: 15px;
  font-weight: 600;
}

.duplicates-group__hint {
  color: var(--hf-muted);
  font-size: 13px;
}

.duplicates-list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.duplicates-foot {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  padding: 12px 16px;
  border-top: 1px solid var(--hf-border);
  color: var(--hf-muted);
  font-size: 12px;
}
</style>
