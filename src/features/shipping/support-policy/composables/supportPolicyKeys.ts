/** Query keys of the shipping support policy, one branch per tenant (the endpoints read the tenant from the session). */
export const supportPolicyKeys = {
  all: ['shipping-support-policy'] as const,
  policy: (tenantId: string) => ['shipping-support-policy', tenantId, 'policy'] as const,
  versions: (tenantId: string) => ['shipping-support-policy', tenantId, 'versions'] as const,
  preview: (tenantId: string, body: unknown) => ['shipping-support-policy', tenantId, 'preview', body] as const,
  report: (tenantId: string, query: unknown) => ['shipping-support-policy', tenantId, 'report', query] as const,
}
