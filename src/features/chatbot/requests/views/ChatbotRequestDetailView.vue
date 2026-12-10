<script setup lang="ts">
/**
 * ChatbotRequestDetailView — `/chatbot/solicitudes/:id` (email deep link), read side (T2.U3).
 *
 * Composition surface: reads the request and its audit, decides which state to show (loading,
 * error, 404, forbidden or the page) and lays the parts out inside `DetailPageFrame`; the
 * customer, decision, audit and rail live in `RequestDetail*` components. Section gates use the
 * permission the backend documents (`read:CustomerPhone`, `read:ChatbotConversation`); the action
 * buttons only follow `allowedActions` / `deniedActions` — the view never decides them.
 *
 * Commands (claim, release, reassign, resolve, cancel, merge, link) live in `RequestCommandHost`
 * (T2.U4): the action panels emit `action`, the view hands it to the host, which sends the command
 * or opens its form and shows the conflict notice above «Qué hacer».
 */
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import DetailPageFrame from '@/core/shared/components/DetailPageFrame.vue'
import EmptyState from '@/core/shared/components/EmptyState.vue'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import RequestCommandHost from '../components/RequestCommandHost.vue'
import RequestDetailActionPanel from '../components/RequestDetailActionPanel.vue'
import RequestDetailAudit from '../components/RequestDetailAudit.vue'
import RequestDetailClosedNotice from '../components/RequestDetailClosedNotice.vue'
import RequestDetailConversation from '../components/RequestDetailConversation.vue'
import RequestDetailCustomerCard from '../components/RequestDetailCustomerCard.vue'
import RequestDetailDecision from '../components/RequestDetailDecision.vue'
import RequestDetailDeliveries from '../components/RequestDetailDeliveries.vue'
import RequestDetailHeader from '../components/RequestDetailHeader.vue'
import RequestDetailNeeds from '../components/RequestDetailNeeds.vue'
import RequestDetailReply from '../components/RequestDetailReply.vue'
import RequestDetailSchedule from '../components/RequestDetailSchedule.vue'
import RequestDetailOtherOpen from '../components/RequestDetailOtherOpen.vue'
import RequestDetailSessionPanel from '../components/RequestDetailSessionPanel.vue'
import RequestDetailSkeleton from '../components/RequestDetailSkeleton.vue'
import RequestDetailSlaPanel from '../components/RequestDetailSlaPanel.vue'
import { useRequestAccess } from '../composables/useRequestAccess'
import { useRequestAudit } from '../composables/useRequestAudit'
import { useRequestDetail } from '../composables/useRequestDetail'
import type { ChatbotRequestAction } from '../interfaces/chatbot-request.types'
import { gateRequestActions } from '../utils/cancellation'
import { isAttendee } from '../utils/live-session'
import { readRequestError } from '../utils/requestErrors'
import '../styles/chatbot-request-detail.css'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const { canRead } = useRequestAccess()

const requestId = computed(() => String(route.params.id ?? ''))
const currentUserId = computed(() => auth.user?.id ?? null)

const { detail, isError, isNotFound, error, refetch } = useRequestDetail(requestId)

/** The folio of the context sale: the receipt decision names it, or the customer's recent orders list it. */
const contextSaleFolio = computed<string | null>(() => {
  const d = detail.value
  const saleId = d?.context?.saleId
  if (!d || !saleId) return null
  if (
    d.decision?.subtype === 'TRANSFER_RECEIPT' &&
    d.decision.saleId === saleId &&
    d.decision.saleFolio
  ) {
    return d.decision.saleFolio
  }
  return d.customer?.recentOrders?.find((order) => order.saleId === saleId)?.folio ?? null
})

// ─── Section gates ────────────────────────────────────────────────────────────
const canSeePhone = computed(() => auth.userCan('read', 'CustomerPhone'))
const canReadConversation = computed(() => auth.userCan('read', 'ChatbotConversation'))
/** Handoff 20 §5: the attendee reads their own live session even without `read:ChatbotConversation`. */
const attendee = computed(() =>
  detail.value ? isAttendee(detail.value, currentUserId.value) : false,
)
const canSeeConversation = computed(() => canReadConversation.value || attendee.value)
const limitedParts = computed(() => {
  const missing: string[] = []
  if (!canSeePhone.value) missing.push('teléfono completo')
  if (!canSeeConversation.value) missing.push('conversación')
  return missing
})

/**
 * Handoff 74 §4.2 / §11: a CANCELLATION never shows «Cancelar solicitud» nor «Unir», and «Resolver»
 * needs `approve:SaleCancellation` too. Every other subtype keeps exactly what the server listed.
 */
const actions = computed(() =>
  detail.value
    ? gateRequestActions(
        detail.value,
        auth.userCan('approve', 'SaleCancellation') && auth.userCan('update', 'ChatbotRequest'),
      )
    : { allowed: [], denied: [] },
)

// ─── States ───────────────────────────────────────────────────────────────────
const isForbidden = computed(
  () => !canRead.value || (isError.value && readRequestError(error.value).status === 403),
)
type PageState = 'forbidden' | 'not-found' | 'content' | 'loading' | 'error'
const pageState = computed<PageState>(() => {
  if (isForbidden.value) return 'forbidden'
  if (isNotFound.value) return 'not-found'
  if (detail.value) return 'content'
  if (isError.value) return 'error'
  return 'loading'
})

function goToInbox(): void {
  void router.push({ name: 'chatbot-requests' })
}

// ─── Audit: the detail carries the latest events; «Ver más eventos» pages the rest ──
const auditExpanded = ref(false)
const audit = useRequestAudit(requestId, { enabled: auditExpanded })

const auditEvents = computed(() =>
  auditExpanded.value && audit.events.value.length > 0
    ? audit.events.value
    : (detail.value?.audit ?? []),
)
const auditHasMore = computed(() =>
  auditExpanded.value
    ? audit.hasNextPage.value || audit.isLoading.value
    : (detail.value?.auditNextCursor ?? null) !== null,
)

function onMoreAudit(): void {
  if (!auditExpanded.value) auditExpanded.value = true
  else void audit.fetchNextPage()
}

// ─── Actions: the host sends the command or opens its form ───────────────────
const commands = ref<InstanceType<typeof RequestCommandHost> | null>(null)
const pendingAction = ref<ChatbotRequestAction | null>(null)
/** Below 768 px the live chat is a full-screen view opened from a card or the bar (design 04). */
const chatOpen = ref(false)
// The view is reused across /chatbot/solicitudes/:id: the full-screen chat opened on one request
// must not stay open (showing another request's thread) when the route moves to the next one.
watch(requestId, () => {
  chatOpen.value = false
})
/** The window the composer uses (server overrides included); the rail says the same. */
const liveWindow = ref<{ closed: boolean; closesAt: number | null } | null>(null)

function onAction(action: ChatbotRequestAction): void {
  // SEND_MESSAGE is not a command: «Abrir conversación» of the mobile bar opens the chat.
  if (action === 'SEND_MESSAGE') {
    chatOpen.value = true
    return
  }
  commands.value?.start(action)
}
</script>

<template>
  <DetailPageFrame
    class="hf-theme hf-ui chatbot-request-detail"
    scroll-testid="request-detail-scroll"
  >
    <template #header>
      <RequestDetailHeader
        v-if="detail && pageState === 'content'"
        :request="detail"
        :current-user-id="currentUserId"
      />
      <header v-else class="rd-header">
        <div class="rd-header__row">
          <RouterLink
            data-testid="back-to-inbox"
            class="rd-back"
            :to="{ name: 'chatbot-requests' }"
            aria-label="Volver a Solicitudes"
          >
            <UIcon name="i-lucide-arrow-left" aria-hidden="true" />
          </RouterLink>
          <h1 class="rd-title">Solicitud</h1>
        </div>
      </header>
    </template>

    <div class="rd-page">
      <RequestDetailSkeleton v-if="pageState === 'loading'" />

      <EmptyState
        v-else-if="pageState === 'forbidden'"
        kind="forbidden"
        title="No tienes permiso para ver esta solicitud"
        description="Pide a un administrador el permiso «Ver solicitudes del chatbot»."
      />

      <EmptyState
        v-else-if="pageState === 'not-found'"
        title="Esta solicitud ya no existe"
        description="Puede que el enlace esté mal o que sea de otra sucursal."
        action-label="Volver a Solicitudes"
        action-icon="i-lucide-arrow-left"
        action-test-id="detail-not-found-back"
        @action="goToInbox"
      />

      <EmptyState
        v-else-if="pageState === 'error'"
        kind="error"
        title="No pudimos cargar la solicitud"
        description="Aquí solo se lee, no se perdió nada. Revisa tu conexión e inténtalo de nuevo."
        action-label="Reintentar"
        action-test-id="detail-error-retry"
        @action="refetch()"
      />

      <div v-else-if="detail" class="rd-grid">
        <div class="rd-main">
          <RequestDetailClosedNotice :request="detail" :current-user-id="currentUserId" />

          <RequestDetailSchedule :request="detail" @action="onAction" />

          <div
            v-if="limitedParts.length"
            class="rd-alert rd-alert--info"
            role="note"
            data-testid="limited-view"
          >
            <UIcon name="i-lucide-lock" aria-hidden="true" />
            <div>
              <strong>Vista limitada por tu rol</strong>
              Sin {{ limitedParts.join(' ni ') }}. El resumen y las acciones permitidas siguen
              disponibles.
            </div>
          </div>

          <div class="rd-two">
            <RequestDetailCustomerCard
              :customer="detail.customer"
              :phone-restricted="!canSeePhone"
            />
            <RequestDetailNeeds
              :needs="detail.needs"
              :context="detail.context"
              :sale-folio="contextSaleFolio"
              :decision="detail.decision"
            />
          </div>

          <RequestDetailDecision v-if="detail.decision" :request="detail" />
          <RequestDetailReply
            v-if="detail.reply"
            :reply="detail.reply"
            :deliveries="detail.deliveries"
            :current-user-id="currentUserId"
          />
          <RequestDetailConversation
            v-if="canSeeConversation"
            v-model:mobile-open="chatOpen"
            :request-id="detail.id"
            :detail="detail"
            :current-user-id="currentUserId"
            @action="onAction"
            @window-state="liveWindow = $event"
          />
          <RequestDetailOtherOpen
            :requests="detail.otherOpenRequests"
            :current-user-id="currentUserId"
          />
          <RequestDetailDeliveries
            v-if="detail.deliveries.length > 0"
            :deliveries="detail.deliveries"
          />
          <RequestDetailAudit
            :events="auditEvents"
            :has-more="auditHasMore"
            :loading-more="audit.isLoading.value || audit.isFetchingNextPage.value"
            :current-user-id="currentUserId"
            @more="onMoreAudit"
          />
        </div>

        <aside class="rd-rail" aria-label="Tiempo y acciones">
          <RequestDetailSlaPanel :request="detail" :current-user-id="currentUserId" />
          <RequestCommandHost
            ref="commands"
            v-model:pending-action="pendingAction"
            :detail="detail"
            @refresh="refetch()"
          />
          <section class="rd-panel rd-rail__actions" aria-labelledby="rd-actions-title">
            <h2 id="rd-actions-title">Qué hacer</h2>
            <RequestDetailActionPanel
              :allowed="actions.allowed"
              :denied="actions.denied"
              :assignee="detail.assignee"
              :status="detail.status"
              :version="detail.version"
              :current-user-id="currentUserId"
              :pending-action="pendingAction"
              @action="onAction"
            />
          </section>
          <RequestDetailSessionPanel
            :detail="detail"
            :current-user-id="currentUserId"
            :window="canSeeConversation ? liveWindow : null"
          />
        </aside>
      </div>
    </div>

    <template #footer>
      <div v-if="detail && pageState === 'content'" class="rd-footer">
        <RequestDetailActionPanel
          variant="bar"
          :allowed="actions.allowed"
          :denied="actions.denied"
          :assignee="detail.assignee"
          :status="detail.status"
          :version="detail.version"
          :current-user-id="currentUserId"
          :pending-action="pendingAction"
          @action="onAction"
        />
      </div>
    </template>
  </DetailPageFrame>
</template>
