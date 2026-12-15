<script setup lang="ts">
/**
 * S7 (doc 80 §3.4; board 07 states 1–2, board 08 state 8): «Te movieron a Sucursal Norte».
 * The switch is `POST /auth/refresh { refreshToken, targetTenantId }` (backend decision
 * 2026-12-15), so it also works when the access token already expired. `movedTo: null` (no branch
 * left) says so and only offers going to log in, where the login says why.
 *
 * No ✕ and no «Cancelar»: in the old branch there is nothing left to do. «Continuar en …» switches
 * (one click = one request) and reloads; a failure says so and offers «Reintentar» or «Cerrar
 * sesión» (board 07 «No pudimos llevarte a Norte»).
 */
import { computed, nextTick, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { authApi } from '../api/auth.api'
import { authStorage } from '../services/auth-storage'
import { MOVED_NOWHERE_NOTICE_QUERY } from './movedNowhere'
import { useAuthStore } from '../stores/useAuthStore'
import { markVoluntaryLogout } from '@/app/composables/useSessionExpiry'
import { activeMembershipMovedRef, settleMembershipMoved, type MembershipMovedInfo } from '../services/membership-moved'
import { movedNoticeText, shortBranch, useMembershipMovedSwitch } from './useMembershipMovedSwitch'
import { useSingleInstance } from './useSingleInstance'

const props = defineProps<{ info: MembershipMovedInfo }>()
const emit = defineEmits<{ close: [] }>()

const shown = useSingleInstance('membership-moved')
const auth = useAuthStore()
const router = useRouter()

const originName = () =>
  (auth.memberships as Array<{ id: string; name: string }> | undefined)?.find((tenant) => tenant.id === auth.currentTenantId)?.name
  ?? auth.currentTenant?.name
  ?? null

/** Review R4-003: the move reported last (a chain of moves) wins over the one that opened the notice. */
const info = computed<MembershipMovedInfo>(() => activeMembershipMovedRef.value ?? props.info)

const flow = useMembershipMovedSwitch(() => info.value, {
  switchTenant: (tenantId) => {
    const refreshToken = authStorage.getRefreshToken()
    if (!refreshToken) return Promise.reject(new Error('No refresh token'))
    return authApi.refreshToTenant(refreshToken, tenantId)
  },
  applyTokens: (access, refresh) => auth.setSessionFromTokens(access, refresh),
  refreshProfile: () => auth.fetchMe(),
  originName,
  // The same view again; from /403 (nothing left in the old branch) the start page of the new one.
  reload: () => (window.location.pathname === '/403' ? window.location.assign('/') : window.location.reload()),
  storage: typeof window !== 'undefined' ? window.sessionStorage : null,
})
const { phase } = flow

const nowhere = computed(() => info.value.tenantId === null)
const destination = computed(() => info.value.tenantName ?? `Sucursal ${shortBranch(null)}`)
const destinationShort = computed(() => shortBranch(info.value.tenantName))
const text = computed(() => movedNoticeText(info.value))
const loggingOut = ref(false)
const failureEl = ref<HTMLElement | null>(null)

watch(phase, async (value) => {
  if (value !== 'failed') return
  await nextTick()
  failureEl.value?.focus()
})

async function logout(query?: Record<string, string>) {
  if (loggingOut.value) return
  loggingOut.value = true
  const done = markVoluntaryLogout()
  try {
    await auth.logout()
  } finally {
    done()
    settleMembershipMoved()
    emit('close')
    await router.replace(query ? { path: '/login', query } : { path: '/login' }).catch(() => undefined)
  }
}
</script>

<template>
  <UModal
    v-if="shown"
    :open="true"
    :dismissible="false"
    :close="false"
    :title="nowhere ? 'Ya no estás en ninguna sucursal' : `Te movieron a ${destination}`"
    :ui="{ overlay: 'z-[110]', content: 'hf-theme hf-ui hf-form-overlay z-[111] sm:max-w-md' }"
  >
    <template #description>
      <span v-if="nowhere" data-testid="membership-moved-text">
        {{ info.movedByName ? `${info.movedByName} te quitó de esta sucursal y` : 'Te quitaron de esta sucursal y' }} no tienes otra.
        Pide a quien administra los usuarios que te agregue a una.
      </span>
      <span v-else data-testid="membership-moved-text">{{ text }}</span>
    </template>

    <template #body>
      <div class="flex flex-col gap-3 text-sm" data-testid="membership-moved-dialog">
        <!-- «Continuar» reloads and «Ir a iniciar sesión» ends the session: unsaved changes do not survive. -->
        <p v-if="phase !== 'failed' || nowhere" class="text-[var(--hf-muted)]">
          Lo que ya guardaste se conserva. Los cambios sin guardar en esta pantalla se pierden al {{ nowhere ? 'salir' : 'continuar' }}.
        </p>
        <p v-if="phase === 'switching'" role="status" class="flex items-center gap-2 text-[var(--hf-ink)]">
          <UIcon name="i-lucide-loader-circle" class="size-4 motion-safe:animate-spin" aria-hidden="true" />
          Cambiando a {{ destination }}…
        </p>
        <div
          v-if="phase === 'failed' && !nowhere"
          ref="failureEl"
          tabindex="-1"
          role="alert"
          class="flex items-start gap-2 rounded-[var(--hf-radius-card)] border border-[var(--hf-border)] bg-[var(--hf-danger-soft)] px-3 py-2.5 text-[var(--hf-ink)]"
          data-testid="membership-moved-failed"
        >
          <UIcon name="i-lucide-circle-alert" class="mt-0.5 size-4 shrink-0 text-[var(--hf-danger)]" aria-hidden="true" />
          <span>
            <b class="block text-[var(--hf-heading)]">No pudimos llevarte a {{ destinationShort }}</b>
            Revisa tu conexión e inténtalo de nuevo. Tu cuenta ya está en {{ destinationShort }}; no se perdió nada.
          </span>
        </div>
      </div>
    </template>

    <template #footer>
      <div v-if="nowhere" class="flex w-full flex-col gap-2 sm:flex-row sm:justify-end sm:gap-3">
        <UButton
          class="hf-primary-control min-h-11 w-full justify-center sm:w-auto"
          :loading="loggingOut"
          data-testid="membership-moved-login"
          @click="logout({ notice: MOVED_NOWHERE_NOTICE_QUERY })"
        >
          Ir a iniciar sesión
        </UButton>
      </div>
      <div v-else class="flex w-full flex-col gap-2 sm:flex-row sm:justify-end sm:gap-3">
        <UButton
          v-if="phase === 'failed'"
          color="neutral"
          variant="outline"
          class="min-h-11 w-full justify-center sm:w-auto"
          :loading="loggingOut"
          data-testid="membership-moved-logout"
          @click="logout()"
        >
          Cerrar sesión
        </UButton>
        <UButton
          class="hf-primary-control min-h-11 w-full justify-center sm:w-auto"
          :loading="phase === 'switching'"
          :disabled="phase === 'switching' || loggingOut"
          data-testid="membership-moved-continue"
          @click="flow.continueToDestination()"
        >
          {{ phase === 'failed' ? 'Reintentar' : `Continuar en ${destination}` }}
        </UButton>
      </div>
    </template>
  </UModal>
</template>
