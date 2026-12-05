// Checks what «Crear usuario» with an existing email did to the existing user (Audit Cashier, audit-roles-1).
import { launch, adminCreds, apiGet, BASE, shot } from './lib.mjs'

const { browser, page, asLogin } = await launch({ as: 'admin' })
await asLogin(adminCreds())
const r = await apiGet(page, '/admin/users/fb47e064-166d-4503-b080-583e0e42da69')
console.log('Audit Cashier detail', r.status, JSON.stringify(r.body))
const del = await apiGet(page, '/admin/users?limit=100&search=audit-admin')
console.log('list audit-admin', JSON.stringify(del.body).slice(0, 1200))
await page.goto(BASE + '/admin/users')
await page.waitForLoadState('networkidle')
await page.getByPlaceholder(/Buscar/).first().fill('audit-roles-1')
await page.waitForTimeout(1500)
await shot(page, 'u-dup-existing-user-roles', { fullPage: false })
await browser.close()

// Does the password typed in the duplicate form now open the existing account?
const b2 = await launch({})
await b2.page.goto(BASE + '/login')
await b2.page.getByLabel(/correo|email/i).first().fill('nocheblanca92+audit-roles-1@gmail.com')
await b2.page.getByLabel(/contraseña/i).first().fill('Aud!t-duplicado-1')
const resp = b2.page.waitForResponse((x) => x.url().includes('/auth/') && x.request().method() === 'POST')
await b2.page.getByRole('button', { name: /iniciar sesión|entrar|ingresar/i }).first().click()
const rr = await resp
console.log('login with duplicate-form password →', rr.status())
await b2.page.waitForTimeout(3000)
console.log('url', b2.page.url())
await shot(b2.page, 'u-dup-login-attempt', { fullPage: false })
await b2.browser.close()
