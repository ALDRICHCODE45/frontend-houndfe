<script setup lang="ts">
/**
 * ProfileView — «Mi perfil» (route `profile`, `/perfil`; any authenticated user, no permission).
 *
 * design/notifications/02-panel-lateral «Preferencias /perfil» and its mobile frame. Composition
 * surface only: the account block (name and email from the session, read-only) and the
 * notifications block (server preferences as switch rows + the per-device browser permission).
 * Anyone signed in can change their own password (D23, handoff 51 §1). With
 * `validate:PriceOverride`, `approve:ReservedStockOverride` or `approve:CreditLimitOverride`
 * (permissions, never a role) it also shows the manager's own approval PIN block (handoff 44 §3,
 * 70 §8.2, 72 §5.2; customer-credit T2).
 */
import { computed } from 'vue'
import { useAuthStore } from '@/features/auth/stores/useAuthStore'
import ProfileAccountSection from '../components/ProfileAccountSection.vue'
import NotificationPreferencesSection from '../components/NotificationPreferencesSection.vue'
import ApprovalPinSection from '../components/ApprovalPinSection.vue'
import ChangePasswordSection from '../components/ChangePasswordSection.vue'
import { useBrowserNotificationPermission } from '../composables/useBrowserNotificationPermission'
import { useNotificationPreferences } from '../composables/useNotificationPreferences'
import { canSetApprovalPin } from '../utils/approvalPin'
import '../styles/profile.css'

const auth = useAuthStore()
const name = computed(() => auth.user?.name ?? '')
const email = computed(() => auth.user?.email ?? '')
const canApprove = computed(() => canSetApprovalPin(auth.userCan))

const preferences = useNotificationPreferences()
const browser = useBrowserNotificationPermission()
</script>

<template>
  <div class="hf-theme hf-ui profile-visual mx-auto flex w-full min-w-0 flex-col gap-6 md:px-6 lg:px-10">
    <header class="hf-page-header">
      <h1 id="profile-title" class="hf-page-title">Mi perfil</h1>
      <p class="hf-page-subtitle">Tus datos, tu contraseña y cómo quieres que te avisemos.</p>
    </header>

    <ProfileAccountSection :name="name" :email="email" />

    <ChangePasswordSection />

    <ApprovalPinSection v-if="canApprove" />

    <NotificationPreferencesSection
      :preferences="preferences.preferences.value"
      :is-loading="preferences.isLoading.value"
      :is-error="preferences.isError.value"
      :saving="preferences.saving"
      :failed="preferences.failed"
      :browser-state="browser.state.value"
      @toggle="preferences.toggle"
      @retry="preferences.refetch()"
      @request-browser="browser.request()"
    />
  </div>
</template>
