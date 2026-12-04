/** Tenant-scoped: a branch switch never reuses another branch's settings. */
export const posSettingsKeys = {
  detail: (tenantId: string) => ['pos-settings', tenantId] as const,
}
