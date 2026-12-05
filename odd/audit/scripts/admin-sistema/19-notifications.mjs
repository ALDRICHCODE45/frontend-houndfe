// Notificaciones: read UI, search users, add Audit Admin Cajero (+audit email) as recipient, toggle an action,
// master switch, save → reload → verify, then RESTORE the original config in the same run (finally).
import { launch, adminCreds, shot, BASE, apiGet, traceWrites } from './lib.mjs'

const { browser, page, log, asLogin } = await launch({ as: 'admin' })
traceWrites(page, /3003\/notification-config/)
await asLogin(adminCreds())
const original = (await apiGet(page, '/notification-config')).body
console.log('ORIGINAL', JSON.stringify(original))
const go = async () => { await page.goto(BASE + '/sistema/configuracion/notificaciones'); await page.waitForLoadState('networkidle'); await page.waitForTimeout(1200) }
const bodyT = async () => (await page.locator('body').innerText()).replace(/\s+/g, ' ')
const bar = async () => (await bodyT()).match(/(Sin cambios|Cambios sin guardar|Guardado|Guardando)[^]*?Guardar cambios/)?.[0]
try {
  await go()
  const t = await bodyT()
  console.log('has «Audit Admin Borrar» (inactive user) in list?', t.includes('Audit Admin Borrar'), '| emails shown?', /@/.test(t.slice(t.indexOf('Usuarios a notificar'), t.indexOf('Acciones a notificar'))))
  console.log('test/send button?', await page.getByRole('button', { name: /prueba|probar|test/i }).count())
  const search = page.getByPlaceholder(/Buscar usuarios/)
  await search.fill('admin cajero'); await page.waitForTimeout(800)
  console.log('search «admin cajero» →', (await bodyT()).match(/Buscar usuarios.(.*?)seleccionados/)?.[1])
  await search.fill('audit-admin'); await page.waitForTimeout(800)
  console.log('search by email →', (await bodyT()).match(/Buscar usuarios.(.*?)seleccionados/)?.[1])
  await shot(page, 'n-search-email', { fullPage: false })
  await search.fill('Audit Admin Cajero'); await page.waitForTimeout(800)
  await page.getByText('Audit Admin Cajero', { exact: true }).first().click(); await page.waitForTimeout(500)
  await search.fill('')
  console.log('summary after select:', (await bodyT()).match(/Se envían[^.]*\./)?.[0], '|', await bar())
  // toggle «Cerca del límite»
  await page.getByText('Cerca del límite', { exact: true }).click(); await page.waitForTimeout(500)
  console.log('after toggle action:', (await bodyT()).match(/(\d+ de 5 activadas)/)?.[0], (await bodyT()).match(/Se envían[^.]*\./)?.[0])
  await shot(page, 'n-dirty', { fullPage: false })
  // master off
  await page.getByText('Notificaciones por correo', { exact: true }).click(); await page.waitForTimeout(600)
  console.log('master off:', (await bodyT()).match(/Estado(.*?)Usuarios a notificar/)?.[1])
  await shot(page, 'n-master-off', { fullPage: true })
  await page.getByText('Notificaciones por correo', { exact: true }).click(); await page.waitForTimeout(600)
  // navigate away with unsaved changes?
  await page.getByRole('button', { name: 'Guardar cambios' }).click(); await page.waitForTimeout(2000)
  console.log('after save:', await bar())
  await shot(page, 'n-saved', { fullPage: false })
  await go()
  const now = (await apiGet(page, '/notification-config')).body
  console.log('PERSISTED', JSON.stringify(now))
  console.log('reload summary', (await bodyT()).match(/Se envían[^.]*\./)?.[0])
  // unsaved-changes guard
  await page.getByText('Cerca del límite', { exact: true }).click(); await page.waitForTimeout(400)
  page.once('dialog', (d) => { console.log('BROWSER DIALOG:', d.message()); d.dismiss() })
  await page.getByRole('link', { name: /Punto de venta/ }).first().click().catch(async () => { await page.goto(BASE + '/sistema/punto-de-venta') })
  await page.waitForTimeout(1500)
  console.log('navigated away with unsaved change → url', page.url(), '| leave-confirm shown?', await page.locator('[role="dialog"], [role="alertdialog"]').count())
  await shot(page, 'n-leave-unsaved', { fullPage: false })
} finally {
  // RESTORE via the UI: rebuild original selection
  await go()
  const cur = (await apiGet(page, '/notification-config')).body
  const users = (await apiGet(page, '/admin/users?limit=100')).body.data
  const nameOf = (id) => users.find((u) => u.id === id)?.name
  for (const id of cur.recipients.filter((x) => !original.recipients.includes(x))) { await page.getByText(nameOf(id), { exact: true }).first().click(); await page.waitForTimeout(300) }
  for (const id of original.recipients.filter((x) => !cur.recipients.includes(x))) { await page.getByText(nameOf(id), { exact: true }).first().click(); await page.waitForTimeout(300) }
  const labels = { LOW_STOCK: 'Bajo inventario', TIME_OFF_REQUESTED: 'Solicitud de validación', DELIVERY_NEXT_STOP: 'Próxima parada', PROMOTION_EXPIRING: 'Vencimiento próximo', PROMOTION_NEAR_CAPACITY: 'Cerca del límite' }
  const all = Object.keys(labels)
  for (const a of all) if (cur.enabledActions.includes(a) !== original.enabledActions.includes(a)) { const l = labels[a] ?? a; await page.getByText(l, { exact: true }).first().click(); await page.waitForTimeout(300) }
  if (cur.enabled !== original.enabled) await page.getByText('Notificaciones por correo', { exact: true }).click()
  if (await page.getByRole('button', { name: 'Guardar cambios' }).isEnabled()) { await page.getByRole('button', { name: 'Guardar cambios' }).click(); await page.waitForTimeout(2000) }
  const after = (await apiGet(page, '/notification-config')).body
  const norm = (o) => JSON.stringify({ e: o.enabled, r: [...o.recipients].sort(), a: [...o.enabledActions].sort() })
  console.log('RESTORED →', JSON.stringify(after), norm(after) === norm(original) ? 'OK' : 'MISMATCH!')
}
console.log('\n--- LOG\n' + log.join('\n'))
await browser.close()
