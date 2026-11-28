import type { Locator, Page } from '@playwright/test'
import {
  stampEvidenceSurface,
  uniqueAnchor,
  type ResponsiveTargetAdapter,
} from './types'

/**
 * HY-04 is the notification settings screen in rows (design/notification-config/01, 04): «Estado» (the master
 * whole-row switch), «Usuarios a notificar» (a multi-select listbox with a search) and «Acciones a notificar»
 * (one group of whole-row switches per module), then the shared save bar. The former accordion, recipient
 * popup and chips no longer exist.
 */
export const HY04_SAVE_BAR = '.nc-save-bar'

type NotificationActions = { masterToggle: Locator; recipientSearch: Locator; recipientOption: Locator; staleRemove: Locator; save: Locator }
type NotificationStates = { actionsGroup: Locator; actionRows: Locator; recipients: Locator; footer: Locator }

export const HY04_NOTIFICATIONS: ResponsiveTargetAdapter<NotificationActions, NotificationStates> = {
  surfaceId: 'HY-04', archetype: 'HY', route: '/sistema/configuracion/notificaciones', containerOwner: 'dashboard-panel',
  strategy: 'stacked-list', fixtureId: 'notifications-config',
  essentialFields: ['notification action', 'enabled state', 'assigned recipients', 'save action'],
  supportedStates: ['loading', 'success', 'error-4xx', 'error-5xx'], preferenceKeys: [], risks: ['R3', 'R5', 'R6', 'R7', 'R8'],
  exclusions: [
    { assertionId: 'scroll-extremes', reason: 'HY-04 is a stacked no-horizontal-scroll settings matrix', followUp: 'Keep no-horizontal-scroll geometry monitored in future responsive passes' },
    { assertionId: 'sticky-pinned-alignment', reason: 'HY-04 has no table header or pinned column', followUp: 'No follow-up unless presentation changes' },
    { assertionId: 'preference-compatibility', reason: 'HY-04 stores no table/card preference', followUp: 'No follow-up unless a preference is introduced' },
    { assertionId: 'overlay-lifecycle', reason: 'HY-04 opens no overlay: recipients are an inline listbox and actions are inline switch rows', followUp: 'No follow-up unless an overlay is introduced' },
  ],
  stateDrivers: {
    loading: { scenario: 'loading', status: 'ready' }, success: { scenario: 'success', status: 'ready' },
    error: { scenario: 'error-5xx', status: 'ready', note: 'The error state renders notifications-error (role="alert") with a Reintentar retry.' },
    'error-4xx': { scenario: 'error-4xx', status: 'ready', note: 'Same error state and retry as error-5xx.' },
  },
  async resolve(page: Page) {
    const anchor = await uniqueAnchor(page.getByTestId('notifications-group-actions'), 'HY-04 actions group owner')
    await stampEvidenceSurface(anchor, 'HY-04')
    const recipients = await uniqueAnchor(page.getByRole('listbox', { name: 'Usuarios a notificar' }), 'HY-04 recipients listbox')
    return {
      target: HY04_NOTIFICATIONS, anchor, mode: 'stacked', preferences: HY04_NOTIFICATIONS.preferenceKeys,
      actions: {
        masterToggle: await uniqueAnchor(page.getByTestId('master-toggle').getByRole('switch'), 'HY-04 master switch'),
        recipientSearch: await uniqueAnchor(page.getByRole('searchbox', { name: 'Buscar usuarios' }), 'HY-04 recipient search'),
        recipientOption: recipients.getByRole('option'),
        staleRemove: page.locator('[data-testid^="recipient-stale-"]').getByRole('button'),
        save: await uniqueAnchor(page.getByRole('button', { name: 'Guardar cambios' }), 'HY-04 save action'),
      },
      states: {
        actionsGroup: anchor,
        actionRows: anchor.locator('[data-testid^="action-row-"]'), recipients,
        footer: await uniqueAnchor(page.locator(HY04_SAVE_BAR), 'HY-04 sticky save bar'),
      },
    }
  },
}
