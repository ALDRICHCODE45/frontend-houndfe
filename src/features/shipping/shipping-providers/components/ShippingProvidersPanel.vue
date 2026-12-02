<script setup lang="ts">
/**
 * ShippingProvidersPanel — the «Proveedores» tab of Envíos (ODD
 * pos-orders-shipping S5, design 06 «Pestaña nueva Proveedores», backend
 * handoff 34 §1). Read-only: credentials live in the server .env, so there are
 * no credential fields and nothing to save. One card per provider with status,
 * environment, balance (asked with `withBalance=true`), tracking webhook and
 * capabilities; the server warnings in Spanish above the cards, and
 * «Revisar conexión» to ask again. The view shows the tab only with read:Shipment.
 */
import { computed } from 'vue'
import EmptyState from '@/core/shared/components/EmptyState.vue'
import StatusBadge from '@/core/shared/components/StatusBadge.vue'
import { readApiErrorEnvelope } from '@/core/shared/utils/api-error-envelope'
import { formatCentsMXN } from '@/core/shared/utils/currency.utils'
import { useShippingProviders } from '../composables/useShippingProviders'
import type { ShippingProviderInfo } from '../interfaces/shipping-providers.types'
import {
  balanceErrorText,
  capabilityLabels,
  environmentLabel,
  providerName,
  providerWarning,
} from '../utils/providerStatus'

defineProps<{ canUpdateOrigin?: boolean }>()
const emit = defineEmits<{ 'open-origin': [] }>()

const { query } = useShippingProviders({ withBalance: true, canRead: () => true })

const providers = computed(() => query.data.value?.providers ?? [])
const warnings = computed(() => (query.data.value?.warnings ?? []).map(providerWarning))
const forbidden = computed(() => query.isError.value && readApiErrorEnvelope(query.error.value).status === 403)
const checkedAt = computed(() => {
  const at = query.dataUpdatedAt.value
  if (!at) return null
  return new Intl.DateTimeFormat('es-MX', { hour: '2-digit', minute: '2-digit' }).format(new Date(at))
})

interface ProviderRow {
  label: string
  value: string
  note?: string
  tone?: 'muted' | 'warning'
}

function initials(code: string): string {
  return providerName(code)
    .split(/\s+/)
    .map((word) => word[0] ?? '')
    .join('')
    .slice(0, 2)
    .toUpperCase()
}

function balanceRow(info: ShippingProviderInfo): ProviderRow {
  if (info.balance) {
    const amount = info.balance.currency === 'MXN'
      ? formatCentsMXN(info.balance.amountCents)
      : `${(info.balance.amountCents / 100).toFixed(2)} ${info.balance.currency}`
    return { label: 'Saldo', value: amount }
  }
  if (info.balanceError) return { label: 'Saldo', value: 'No disponible', note: balanceErrorText(info.balanceError), tone: 'warning' }
  return { label: 'Saldo', value: 'No disponible', note: 'El proveedor no informó el saldo; no significa saldo cero.', tone: 'muted' }
}

function rows(info: ShippingProviderInfo): ProviderRow[] {
  return [
    { label: 'Ambiente', value: environmentLabel(info.environment) },
    balanceRow(info),
    { label: 'Webhook de rastreo', value: info.webhookConfigured ? 'Configurado' : 'Sin configurar' },
  ]
}
</script>

<template>
  <section class="providers-panel" aria-labelledby="shipping-providers-title">
    <div class="providers-panel__head">
      <h2 id="shipping-providers-title" class="providers-panel__title">Proveedores de envío</h2>
      <UButton
        v-if="query.data.value"
        color="neutral"
        variant="outline"
        icon="i-lucide-refresh-cw"
        class="providers-panel__refresh"
        data-testid="providers-refresh"
        :loading="query.isFetching.value"
        @click="query.refetch()"
      >
        Revisar conexión
      </UButton>
    </div>

    <div v-if="query.isLoading.value" data-testid="providers-loading" class="providers-panel__cards" aria-busy="true">
      <div v-for="n in 2" :key="n" class="provider-card">
        <USkeleton class="h-5 w-40" />
        <USkeleton class="h-4 w-full" />
        <USkeleton class="h-4 w-2/3" />
      </div>
    </div>

    <EmptyState
      v-else-if="forbidden"
      kind="forbidden"
      title="No tienes permiso para ver los proveedores"
      description="Pide que asignen el permiso read:Shipment a tu rol en Admin → Roles."
    />

    <EmptyState
      v-else-if="query.isError.value"
      kind="error"
      title="No se pudieron cargar los proveedores"
      action-label="Reintentar"
      action-test-id="providers-retry"
      :action-loading="query.isFetching.value"
      @action="query.refetch()"
    />

    <EmptyState
      v-else-if="providers.length === 0"
      title="Sin proveedores de envío"
      description="El servidor no reportó proveedores."
    />

    <template v-else>
      <ul v-if="warnings.length > 0" class="providers-warnings" data-testid="providers-warnings">
        <li v-for="warning in warnings" :key="warning.code" class="providers-warning" role="status">
          <UIcon name="i-lucide-triangle-alert" class="providers-warning__icon" aria-hidden="true" />
          <span class="providers-warning__text">
            <strong>{{ warning.title }}</strong> · {{ warning.detail }}
          </span>
          <UButton
            v-if="warning.code === 'ORIGIN_CONTACT_EMAIL_MISSING' && canUpdateOrigin"
            size="sm"
            color="neutral"
            variant="outline"
            data-testid="providers-open-origin"
            @click="emit('open-origin')"
          >
            Completar origen
          </UButton>
        </li>
      </ul>

      <div class="providers-panel__cards">
        <article
          v-for="info in providers"
          :key="info.provider"
          class="provider-card"
          :data-testid="`provider-card-${info.provider}`"
          :aria-labelledby="`provider-${info.provider}-name`"
        >
          <header class="provider-card__head">
            <span class="provider-card__avatar" aria-hidden="true">{{ initials(info.provider) }}</span>
            <div class="provider-card__heading">
              <h3 :id="`provider-${info.provider}-name`" class="provider-card__name">{{ providerName(info.provider) }}</h3>
              <p v-if="checkedAt" class="provider-card__checked">Revisado a las {{ checkedAt }}</p>
            </div>
            <StatusBadge
              :label="info.status === 'connected' ? 'Conectado' : 'No configurado'"
              :tone="info.status === 'connected' ? 'success' : 'neutral'"
            />
          </header>

          <template v-if="info.status === 'connected'">
            <dl class="provider-card__rows">
              <div v-for="row in rows(info)" :key="row.label" class="provider-card__row">
                <dt>{{ row.label }}</dt>
                <dd>
                  <span class="provider-card__value" :class="{ 'hf-figure': row.label === 'Saldo' }">{{ row.value }}</span>
                  <span v-if="row.note" class="provider-card__note" :data-tone="row.tone">{{ row.note }}</span>
                </dd>
              </div>
              <div v-if="capabilityLabels(info.capabilities).length > 0" class="provider-card__row">
                <dt>Funciones</dt>
                <dd class="provider-card__value">{{ capabilityLabels(info.capabilities).join(' · ') }}</dd>
              </div>
            </dl>
            <p v-if="info.environment === 'staging'" class="provider-card__hint">
              <UIcon name="i-lucide-info" class="provider-card__hint-icon" aria-hidden="true" />
              En pruebas las guías no son reales. Para producción, cambia las credenciales en el servidor.
            </p>
          </template>
          <p v-else class="provider-card__hint">
            <UIcon name="i-lucide-info" class="provider-card__hint-icon" aria-hidden="true" />
            Falta la clave de API en el servidor. Mientras tanto, la venta no cotiza con {{ providerName(info.provider) }}.
          </p>
        </article>
      </div>

      <p class="providers-panel__footnote">Las credenciales de cada proveedor se configuran en el servidor, no en esta pantalla.</p>
    </template>
  </section>
</template>

<style scoped>
.providers-panel { display: grid; gap: 16px; min-width: 0; }
.providers-panel__head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; min-height: 44px; }
.providers-panel__title { color: var(--hf-heading); font-size: 16px; font-weight: 600; }
.providers-panel__refresh { min-height: 44px; }
.providers-panel__cards { display: grid; gap: 16px; }
.providers-panel__footnote { color: var(--hf-muted); font-size: 13px; }

.providers-warnings { display: grid; gap: 8px; }
.providers-warning { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 8px; border-radius: 12px; background: var(--hf-warning-soft); padding: 12px 16px; color: var(--hf-ink); font-size: 13px; }
.providers-warning__icon { flex: none; width: 14px; height: 14px; margin-top: 2px; color: var(--hf-warning); }
.providers-warning__text { flex: 1 1 240px; min-width: 0; }
.providers-warning__text strong { color: var(--hf-warning); font-weight: 600; }

.provider-card { display: grid; align-content: start; gap: 16px; min-width: 0; border: 1px solid var(--hf-border); border-radius: 12px; background: var(--hf-surface); padding: 24px; }
.provider-card__head { display: flex; align-items: center; gap: 12px; }
.provider-card__avatar { display: grid; flex: none; place-items: center; width: 40px; height: 40px; border-radius: 8px; background: var(--hf-surface-muted); color: var(--hf-heading); font-size: 13px; font-weight: 600; }
.provider-card__heading { flex: 1; min-width: 0; }
.provider-card__name { color: var(--hf-heading); font-size: 15px; font-weight: 600; }
.provider-card__checked { color: var(--hf-muted); font-size: 12px; }
.provider-card__rows { display: grid; gap: 12px; }
.provider-card__row { display: grid; gap: 2px; min-width: 0; }
.provider-card__row dt { color: var(--hf-muted); font-size: 13px; }
.provider-card__row dd { display: flex; flex-wrap: wrap; align-items: baseline; gap: 6px; }
.provider-card__value { overflow-wrap: anywhere; color: var(--hf-ink); font-size: 14px; }
.provider-card__note { color: var(--hf-muted); font-size: 12px; }
.provider-card__note[data-tone='warning'] { color: var(--hf-warning); font-weight: 600; }
.provider-card__hint { display: flex; align-items: flex-start; gap: 6px; color: var(--hf-muted); font-size: 12px; line-height: 1.4; }
.provider-card__hint-icon { flex: none; width: 14px; height: 14px; margin-top: 1px; }

@media (min-width: 768px) {
  .providers-panel__cards { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 767px) {
  .provider-card { padding: 16px; }
}
</style>
