import { launch, shot, adminCreds, BASE, text, sleep, PRIV } from './lib.mjs'

const { browser, context, page, log } = await launch()
const creds = adminCreds()
const out = (...a) => console.log(...a)

await page.goto(`${BASE}/login`)
await page.waitForLoadState('networkidle')
await shot(page, 'login-01-initial')
out('URL', page.url())

// empty submit
await page.getByRole('button', { name: 'Ingresar' }).click()
await sleep(800)
await shot(page, 'login-02-empty')
out('EMPTY:', (await text(page)).slice(0, 600))

// invalid email format
await page.getByLabel('Correo electrónico').fill('noesuncorreo')
await page.getByLabel('Contraseña', { exact: true }).fill('x')
await page.getByRole('button', { name: 'Ingresar' }).click()
await sleep(800)
await shot(page, 'login-03-bad-format')
out('BADFORMAT:', (await text(page)).slice(0, 600))

// unknown email
await page.getByLabel('Correo electrónico').fill('nocheblanca92+audit-auth-rrhh-0@gmail.com')
await page.getByLabel('Contraseña', { exact: true }).fill('Whatever123!')
await page.getByRole('button', { name: 'Ingresar' }).click()
await sleep(2500)
await shot(page, 'login-04-unknown-email')
out('UNKNOWN:', (await text(page)).slice(0, 600))

// wrong password
await page.getByLabel('Correo electrónico').fill(creds.email)
await page.getByLabel('Contraseña', { exact: true }).fill('WrongPass999!')
await page.getByRole('button', { name: 'Ingresar' }).click()
await sleep(2500)
await shot(page, 'login-05-wrong-password')
out('WRONGPW:', (await text(page)).slice(0, 600))

// show/hide
const pw = page.getByLabel('Contraseña', { exact: true })
out('type before', await pw.getAttribute('type'))
await page.getByRole('button', { name: 'Mostrar contraseña' }).click()
out('type after show', await pw.getAttribute('type'))
await shot(page, 'login-06-shown')
await page.getByRole('button', { name: 'Ocultar contraseña' }).click()
out('type after hide', await pw.getAttribute('type'))

// keyboard: Enter submits? Tab order
await page.getByLabel('Correo electrónico').focus()
const order = []
for (let i = 0; i < 5; i++) {
  await page.keyboard.press('Tab')
  order.push(await page.evaluate(() => { const e = document.activeElement; return `${e.tagName}:${e.getAttribute('aria-label') || e.getAttribute('name') || e.textContent?.trim().slice(0, 20)}` }))
}
out('TAB ORDER', order)

// valid
await pw.fill(creds.password)
await page.keyboard.press('Enter')
await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 }).catch(() => {})
await page.waitForLoadState('networkidle').catch(() => {})
await sleep(1500)
out('AFTER LOGIN URL', page.url())
await shot(page, 'login-07-after-login')
out('AFTER:', (await text(page)).slice(0, 800))
const ls = await page.evaluate(() => Object.keys(localStorage))
out('LS keys', ls)
await context.storageState({ path: `${PRIV}/admin-state.json` })
out('LOG', log.join('\n'))
await browser.close()
