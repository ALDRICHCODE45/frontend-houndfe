/**
 * PCA-5 — promotion alert preferences through the real
 * `/sistema/configuracion/notificaciones`.
 *
 * Plain Playwright checks (no responsive inventory/evidence surface IDs). The
 * redesigned settings page (design/notification-config/01, 04) shows every
 * module inline — no accordion — as a group of whole-row switches. The data-driven
 * Promociones group must expose both promotion alerts with their committed copy
 * while keeping the saved subset intact: enabling `PROMOTION_NEAR_CAPACITY` by
 * keyboard must not touch `TIME_OFF_REQUESTED` or `DELIVERY_NEXT_STOP`, and every
 * action keeps sharing the tenant recipients.
 */
import type { Page } from '@playwright/test'
import { expect, test, RESPONSIVE_ORIGIN } from '../fixtures/test'
import { seedAuthSession } from '../fixtures/auth'
import type { DeclaredRoute } from '../fixtures/network'
import { withAppShell } from '../fixtures/app-shell'
import { assertBoxesWithinOwner, assertDocumentNoHorizontalOverflow } from '../assertions/geometry'
import { assertKeyboardAction } from '../assertions/accessibility'
import { assertReadableContrast } from '../assertions/readability'
import {
  NOTIFICATION_CONFIG_PERMISSIONS,
  PROMOTION_CAPACITY_OWNER,
  PROMOTION_CAPACITY_VIEWPORTS,
} from '../fixtures/promotion-capacity-alerts'

const VIEW_ROUTE = '/sistema/configuracion/notificaciones'
const CONFIG_PATH = '/notification-config'
const SAVED_TOAST = 'Configuración de notificaciones guardada'

/** Enabled subset on read: LOW_STOCK + PROMOTION_EXPIRING only. */
const CONFIG = {
  enabled: true,
  recipients: ['e2e-user-1'],
  enabledActions: ['LOW_STOCK', 'PROMOTION_EXPIRING'],
}

const ASSIGNABLE_USERS = [{ id: 'e2e-user-1', name: 'Usuario E2E' }]

/** Exact 3-field PUT after keyboard-enabling PROMOTION_NEAR_CAPACITY. */
const PUT_BODY = {
  enabled: true,
  recipientUserIds: ['e2e-user-1'],
  enabledActions: ['LOW_STOCK', 'PROMOTION_EXPIRING', 'PROMOTION_NEAR_CAPACITY'],
}

const CONFIG_AFTER_SAVE = {
  enabled: true,
  recipients: ['e2e-user-1'],
  enabledActions: ['LOW_STOCK', 'PROMOTION_EXPIRING', 'PROMOTION_NEAR_CAPACITY'],
}

// The dashboard shell's unread-count poll is declared by withAppShell, so anything else stays a violation.
const ROUTES: readonly DeclaredRoute[] = withAppShell([
  // The mutation invalidates the config, so the read may repeat after the PUT.
  { method: 'GET', path: CONFIG_PATH, json: CONFIG },
  { method: 'GET', path: '/users/assignable', json: ASSIGNABLE_USERS },
  { method: 'PUT', path: CONFIG_PATH, body: PUT_BODY, json: CONFIG_AFTER_SAVE, count: 1 },
])

async function openNotifications(page: Page): Promise<void> {
  await page.goto(`${RESPONSIVE_ORIGIN}${VIEW_ROUTE}`)
  // The route component is lazy-loaded: wait for the «Acciones a notificar» group.
  await page.getByTestId('notifications-group-actions').waitFor()
}

for (const viewport of PROMOTION_CAPACITY_VIEWPORTS) {
  test.describe(`${viewport.key} promotion alert preferences`, () => {
    test.use({ declaredRoutes: { routes: ROUTES } })

    test.afterEach(async ({ strictNetwork }) => {
      expect(strictNetwork.violations(), 'strict network must stay clean').toEqual([])
    })

    test('shows the Promociones group inline and saves only the near-capacity alert enabled by keyboard', async ({
      page,
      strictNetwork,
    }) => {
      await page.setViewportSize(viewport)
      await seedAuthSession(page, { permissions: NOTIFICATION_CONFIG_PERMISSIONS })
      await openNotifications(page)

      const owner = page.locator(PROMOTION_CAPACITY_OWNER)
      // The Promociones module is an inline, named group of switch rows: nothing to expand first.
      const promotions = page.getByRole('group', { name: 'Promociones' })
      await expect(promotions).toBeVisible()
      await expect(promotions.getByRole('button', { expanded: false })).toHaveCount(0)

      const expiringRow = promotions.getByTestId('action-row-promotion-expiring')
      const nearRow = promotions.getByTestId('action-row-promotion-near-capacity')
      await expect(expiringRow).toBeVisible()
      await expect(nearRow).toBeVisible()
      const expiringSwitch = expiringRow.getByRole('switch', { name: 'Vencimiento próximo' })
      const nearSwitch = nearRow.getByRole('switch', { name: 'Cerca del límite' })

      // Independent initial states straight from the enabled subset; the group counts them.
      await expect(expiringRow).toHaveAttribute('data-checked', 'true')
      await expect(nearRow).toHaveAttribute('data-checked', 'false')
      await expect(expiringSwitch).toHaveAttribute('aria-checked', 'true')
      await expect(nearSwitch).toHaveAttribute('aria-checked', 'false')
      await expect(page.getByTestId('module-all-promotions')).toContainText('1 de 2')

      // Committed copy: 7-day expiry, upward 80% threshold, unlimited exclusion,
      // and an asynchronous email delivery note on both promotion alerts. Each is
      // the switch's accessible description, so it is read with the switch.
      await expect(expiringSwitch).toHaveAccessibleDescription(/próximos 7 días/)
      await expect(expiringSwitch).toHaveAccessibleDescription(/entrega es asíncrona/)
      await expect(nearSwitch).toHaveAccessibleDescription(/menos del 80%/)
      await expect(nearSwitch).toHaveAccessibleDescription(/alcanzar o superar/)
      await expect(nearSwitch).toHaveAccessibleDescription(/promociones sin límite no generan esta alerta/)
      await expect(nearSwitch).toHaveAccessibleDescription(/entrega es asíncrona/)

      // Both alerts keep sharing the single tenant recipient list.
      const recipients = page.getByRole('listbox', { name: 'Usuarios a notificar' })
      await expect(recipients.getByRole('option', { name: 'Usuario E2E', exact: true })).toHaveAttribute('aria-selected', 'true')

      const enabled = await assertKeyboardAction(nearSwitch, {
        key: 'Enter',
        verify: async () => (await nearRow.getAttribute('data-checked')) === 'true',
      })
      expect(enabled.status, enabled.failure?.message).toBe('pass')
      await expect(nearSwitch).toHaveAttribute('aria-checked', 'true')
      await expect(expiringRow).toHaveAttribute('data-checked', 'true')
      await expect(page.getByTestId('module-all-promotions')).toContainText('2 de 2')

      const overflow = await assertDocumentNoHorizontalOverflow(page)
      expect(overflow.status, overflow.failure?.message).toBe('pass')
      const containment = await assertBoxesWithinOwner(owner, { expiringRow, nearRow })
      expect(containment.status, containment.failure?.message).toBe('pass')

      const nearLabel = nearRow.locator('.hf-switch-row__label')
      await assertReadableContrast(nearLabel, 'light', { label: 'near-capacity alert label' })
      await assertReadableContrast(nearLabel, 'dark', { label: 'near-capacity alert label' })

      await page.getByRole('button', { name: 'Guardar cambios' }).click()
      await expect(page.getByText(SAVED_TOAST, { exact: true })).toBeVisible()

      const puts = strictNetwork.requests().filter((request) => request.method === 'PUT')
      expect(puts).toHaveLength(1)
      expect(puts[0]?.body).toEqual(PUT_BODY)
      const enabledActions = (puts[0]?.body as { enabledActions: string[] }).enabledActions
      expect(enabledActions).toEqual(['LOW_STOCK', 'PROMOTION_EXPIRING', 'PROMOTION_NEAR_CAPACITY'])
      expect(enabledActions).not.toContain('TIME_OFF_REQUESTED')
      expect(enabledActions).not.toContain('DELIVERY_NEXT_STOP')
      expect(puts[0]?.body).toMatchObject({ recipientUserIds: ['e2e-user-1'] })

      expect(strictNetwork.violations()).toEqual([])
    })
  })
}
