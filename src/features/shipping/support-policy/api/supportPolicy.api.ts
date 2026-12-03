// supportPolicy.api.ts — /shipping/support-policy (handoff 40, slice 1). The
// tenant comes from the session; bodies go out as built by utils/policyDraft.

import { http } from '@/core/shared/api/http'
import type {
  PublishSupportPolicyBody,
  PublishSupportPolicyResponse,
  SupportPolicyVersion,
  SupportPolicyView,
  SupportPreviewBody,
  SupportPreviewResult,
} from '../interfaces/support-policy.types'

const BASE = '/shipping/support-policy'

/** The active policy (read:ShippingSupport). */
async function getPolicy(): Promise<SupportPolicyView> {
  const { data } = await http.get<SupportPolicyView>(BASE)
  return data
}

/** Publishes a new version (manage:ShippingSupport); 409 when `expectedVersion` is stale. */
async function publish(body: PublishSupportPolicyBody): Promise<PublishSupportPolicyResponse> {
  const { data } = await http.put<PublishSupportPolicyResponse>(BASE, body)
  return data
}

/** Newest first; the backend caps `limit` at 100. */
async function listVersions(limit = 20): Promise<SupportPolicyVersion[]> {
  const { data } = await http.get<{ items: SupportPolicyVersion[] }>(`${BASE}/versions`, { params: { limit } })
  return data.items
}

/** «¿Cuánto apoyo daría?» — with `policy` it evaluates the draft, without it the active version. */
async function preview(body: SupportPreviewBody, signal?: AbortSignal): Promise<SupportPreviewResult> {
  const { data } = await http.post<SupportPreviewResult>(`${BASE}/preview`, body, { signal })
  return data
}

export const supportPolicyApi = { getPolicy, publish, listVersions, preview }
