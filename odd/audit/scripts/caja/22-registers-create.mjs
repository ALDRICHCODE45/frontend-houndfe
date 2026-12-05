// Supervisor: create registers + validation + row actions.
import { launch, userCreds, shot, BASE, apiGet } from './lib.mjs'
const { browser, page, log, asLogin } = await launch({ as: 'supervisor' })
await asLogin(userCreds('supervisor'))
await page.goto(BASE + '/pos/caja')
await page.waitForLoadState('networkidle')
await page.getByText('Administrar cajas').first().click()
await page.waitForTimeout(800)
const input = page.getByLabel('Nombre de la nueva caja')
const create = page.getByRole('button', { name: 'Crear caja' })
const region = page.locator('section, div', { has: input }).last()
const say = async (label) => {
  await page.waitForTimeout(1200)
  const blk = await input.locator('xpath=ancestor::*[.//button[normalize-space()="Crear caja"]][1]').innerText().catch(() => '')
  console.log(`--- ${label}:`, blk.slice(0, 400).replace(/\n+/g, ' | '))
}
// 1. empty
await create.click()
await say('empty submit')
await input.scrollIntoViewIfNeeded()
await shot(page, 'c-register-empty', { fullPage: false })
// 2. whitespace only
await input.fill('   ')
await create.click()
await say('spaces submit')
// 3. duplicate existing name
await input.fill('Caja Principal')
await create.click()
await say('duplicate submit')
await shot(page, 'c-register-duplicate', { fullPage: false })
// 4. create audit registers
for (const n of ['Audit Caja A', 'Audit Caja B', 'Audit Caja Temp']) {
  const regs = (await apiGet(page, '/cash-registers')).body.items
  if (regs.some((r) => r.name === n)) { console.log('exists', n); continue }
  await input.fill(n)
  await create.click()
  await say('create ' + n)
}
await shot(page, 'c-register-created', { fullPage: false })
const regs = (await apiGet(page, '/cash-registers')).body.items
console.log(regs.filter((r) => r.name.startsWith('Audit')).map((r) => `${r.name} ${r.id} active=${r.isActive}`).join('\n'))
// 5. row actions of Audit Caja Temp
const row = page.locator('tr', { hasText: 'Audit Caja Temp' }).first()
await row.scrollIntoViewIfNeeded()
await row.locator('button').last().click()
await page.waitForTimeout(500)
const menu = await page.locator('[role="menu"]').last().innerText().catch(() => '(no menu)')
console.log('--- row menu:', menu.replace(/\n/g, ' | '))
await shot(page, 'c-register-rowmenu', { fullPage: false })
console.log(log.filter((l) => !l.includes('console.warning')).join('\n'))
await browser.close()
