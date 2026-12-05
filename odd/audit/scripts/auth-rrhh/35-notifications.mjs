// Bell panel: filters, item click target, «Preferencias», gear icon. No «Marcar todas como leídas».
import { session, shot, BASE, text, sleep, adminCreds } from './lib.mjs'

const S = await session('admin', adminCreds())
const { page, log } = S
const out = (...a) => console.log(...a)
await page.goto(`${BASE}/dashboard`); await page.waitForLoadState('networkidle'); await sleep(1000)
const bell = page.getByRole('button', { name: /^Notificaciones/ })
out('bell label', await bell.getAttribute('aria-label'))
await bell.click(); await sleep(1500)
const panel = page.getByRole('dialog').last()
await panel.getByRole('button', { name: 'Sin leer' }).click(); await sleep(1200)
await shot(page, 'notif-02-unread')
out('UNREAD:', (await panel.innerText()).replace(/\n{2,}/g, '\n').slice(0, 500))
await panel.getByRole('button', { name: 'Todas', exact: true }).click(); await sleep(1000)
// scroll to bottom: pagination / load more?
await panel.locator('ul, [role=list]').first().evaluate((el) => el.scrollTo(0, el.scrollHeight)).catch(() => {})
await sleep(1500)
out('items count', await panel.locator('li, [role=listitem], article').count())
out('icons in header', await panel.locator('button').evaluateAll((els) => els.slice(0, 4).map((e) => e.getAttribute('aria-label') || e.innerText.trim())))
// click the first item (backorder notification preferred: no WhatsApp risk, just navigation)
const item = panel.getByText(/Pedido por reposición apartado/).first()
if (await item.count()) {
  await item.click(); await sleep(2000)
  out('after click backorder notif ->', page.url())
  await shot(page, 'notif-03-click-target')
}
await page.goto(`${BASE}/dashboard`); await page.waitForLoadState('networkidle'); await sleep(800)
await page.getByRole('button', { name: /^Notificaciones/ }).click(); await sleep(1200)
await page.getByRole('dialog').last().getByRole('button', { name: 'Preferencias' }).click().catch(() => page.getByRole('dialog').last().getByText('Preferencias').click()); await sleep(1500)
out('Preferencias ->', page.url())
await page.goto(`${BASE}/dashboard`); await page.waitForLoadState('networkidle'); await sleep(800)
await page.getByRole('button', { name: /^Notificaciones/ }).click(); await sleep(1200)
await page.getByRole('dialog').last().locator('button').first().click().catch(() => {}); await sleep(1500)
out('gear ->', page.url())
await shot(page, 'notif-04-gear-target')
out('LOG', log.join('\n'))
await S.close()
