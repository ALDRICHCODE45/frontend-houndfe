// Explore /admin/users create form (nothing saved).
import { launch, ensureSession, adminCreds, shot, settle, BASE } from './lib.mjs'

const { browser, context, page } = await launch({ state: 'admin', log: false })
await ensureSession(page, context, adminCreds(), 'admin')
await page.goto(BASE + '/admin/users')
await settle(page, 2500)
const t = await page.locator('body').innerText()
console.log(t.slice(t.lastIndexOf('Super Admin') + 12, t.lastIndexOf('Super Admin') + 2500).replace(/\n+/g, ' | '))
const btns = await page.locator('button').evaluateAll(bs => bs.map(b => (b.innerText || b.getAttribute('aria-label') || '').trim()).filter(Boolean))
console.log('BTNS', JSON.stringify(btns.slice(-30)))
await page.getByRole('button', { name: /Nuevo usuario|Crear usuario|Agregar usuario|Invitar/i }).first().click()
await settle(page, 1500)
await shot(page, 'users-create-form')
const d = page.locator('[role=dialog]').last()
console.log('FORM', (await d.innerText()).replace(/\n+/g, ' | ').slice(0, 2000))
const ins = await d.locator('input, select, button[role=combobox]').evaluateAll(es => es.map(e => `${e.tagName} type=${e.type} name=${e.name} ph=${e.placeholder} aria=${e.getAttribute('aria-label')} text=${(e.innerText || '').slice(0, 30)}`))
console.log(ins.join('\n'))
await browser.close()
