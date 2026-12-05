// Supervisor: «Administrar cajas» → create «Audit Caja A» / «Audit Caja B», validation, rename, deactivate checks.
import { launch, userCreds, shot, text, BASE } from './lib.mjs'
const { browser, page, log, asLogin } = await launch({ as: 'supervisor' })
await asLogin(userCreds('supervisor'))
await page.goto(BASE + '/pos/caja')
await page.waitForLoadState('networkidle')
await page.getByRole('button', { name: 'Administrar cajas' }).first().click().catch(async () => page.getByText('Administrar cajas').first().click())
await page.waitForTimeout(1200)
await shot(page, 'c-registers-admin')
console.log(await text(page))
console.log(log.filter((l) => !l.includes('console.warning')).join('\n'))
await browser.close()
