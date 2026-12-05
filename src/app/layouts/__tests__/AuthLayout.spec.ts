import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import AuthLayout from '../AuthLayout.vue'
import {
  SESSION_EXPIRED_NOTICE,
  clearSessionNotice,
  handleSessionExpired,
  useSessionNotice,
} from '@/app/composables/useSessionExpiry'

/** AUTH-RRHH-16: the login screen says why the session ended. */

enableAutoUnmount(afterEach)

async function mountAt(path: string) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/login', component: { render: () => null } },
      { path: '/select-tenant', component: { render: () => null } },
      { path: '/:pathMatch(.*)*', component: { render: () => null } },
    ],
  })
  await router.push(path)
  await router.isReady()
  const wrapper = mount(AuthLayout, {
    global: { plugins: [router] },
    slots: { default: '<form data-testid="login-form" />' },
  })
  return { wrapper, router }
}

async function expireSessionFrom(path: string) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/:pathMatch(.*)*', component: { render: () => null } }],
  })
  await router.push(path)
  await router.isReady()
  handleSessionExpired({ router, authStore: { accessToken: 'token', clearSession: () => {} } })
}

describe('AuthLayout — session notice', () => {
  beforeEach(() => clearSessionNotice())

  it('shows the expiry reason above the login form', async () => {
    await expireSessionFrom('/pos/ventas')
    const { wrapper } = await mountAt('/login')

    const notice = wrapper.get('[data-testid="session-notice"]')
    expect(notice.text()).toContain(SESSION_EXPIRED_NOTICE)
    expect(notice.attributes('role')).toBe('status')
    expect(wrapper.find('[data-testid="login-form"]').exists()).toBe(true)
  })

  it('shows nothing on a plain visit to the login', async () => {
    const { wrapper } = await mountAt('/login')

    expect(wrapper.find('[data-testid="session-notice"]').exists()).toBe(false)
  })

  it('drops the notice once the person moves past the login', async () => {
    await expireSessionFrom('/pos/ventas')
    const { wrapper, router } = await mountAt('/login')

    await router.push('/select-tenant')
    await wrapper.vm.$nextTick()

    expect(wrapper.find('[data-testid="session-notice"]').exists()).toBe(false)
    expect(useSessionNotice().value).toBeNull()
  })
})
