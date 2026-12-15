<script setup lang="ts">
import { computed } from 'vue'
import HfSectionCard from '@/core/shared/components/form/HfSectionCard.vue'
import SaleDetailTimeline from './SaleDetailTimeline.vue'
import SaleCommentInput from './SaleCommentInput.vue'
import type { SaleTimelineEvent } from '../interfaces/sale.types'
import type { SaleApprovalEvent } from '../utils/zeroPrice.utils'

// sale-detail-redesign WU-B: thin section wrapper that composes the existing
// Timeline + CommentInput children (T6c: the shared HfSectionCard; the composer
// sits under a hairline instead of a separate card footer). No new contracts; pass-through props only
// so the unified HISTORIAL card behaves identically to the previous
// UTabs #comentarios panel.
const props = defineProps<{
  timeline: SaleTimelineEvent[]
  currentUserId?: string | null
  commentsPending?: boolean
  onUpdateComment?: (commentId: string, payload: { body: string }) => Promise<unknown>
  onDeleteComment?: (commentId: string) => Promise<unknown>
  onSubmitComment: (payload: { body: string }) => Promise<unknown>
  /**
   * Optional teleport boundary marker forwarded to the owned comment
   * slideover. Absent by default, which preserves the previous `ui` value.
   */
  portalClass?: string
  /**
   * ODD owner-decisions-permissions T6 (handoff 59 §1 row 7): read:SaleComment. Without it the
   * COMMENT events and the composer are hidden (the server strips them too). Fails closed.
   */
  canReadComments?: boolean
  /** create:SaleComment (and read): shows the composer. Fails closed. */
  canCreateComments?: boolean
  /** UX audit 4.3: the line authorizations (gift, sold without price) shown in the history. */
  approvals?: SaleApprovalEvent[]
  /** ODD move-sale T3: why the composer is gone (a MOVED sale takes no comments, 422 SALE_MOVED). */
  commentsLockedReason?: string | null
}>()

const visibleTimeline = computed(() =>
  props.canReadComments ? props.timeline : props.timeline.filter((event) => event.type !== 'COMMENT'),
)
const showComposer = computed(() => props.canReadComments === true && props.canCreateComments === true)
</script>

<template>
  <HfSectionCard title="Historial">

    <SaleDetailTimeline
      :timeline="visibleTimeline"
      :current-user-id="currentUserId"
      :is-pending="commentsPending"
      :on-update-comment="onUpdateComment"
      :on-delete-comment="onDeleteComment"
      :approvals="approvals"
    />

    <!-- SaleCommentInput brings its own 12px top margin: 4 + 12 = 16px under the hairline. -->
    <p
      v-if="commentsLockedReason && canReadComments"
      class="mt-4 flex items-start gap-1.5 border-t border-(--hf-border) pt-3 text-[13px] text-(--hf-muted)"
      data-testid="sale-moved-comments-locked"
    >
      <UIcon name="i-lucide-lock" class="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
      <span>{{ commentsLockedReason }}</span>
    </p>
    <div v-else-if="showComposer" class="mt-4 border-t border-(--hf-border) pt-1">
      <SaleCommentInput
        :is-pending="commentsPending"
        :portal-class="portalClass"
        :on-submit="onSubmitComment"
      />
    </div>
  </HfSectionCard>
</template>
