import { withAdmin, go, shot, text, sleep } from './lib.mjs'
import fs from 'node:fs'

const url = fs.readFileSync('/tmp/houndfe-audit/productos/p4.txt', 'utf8').trim()
await withAdmin(async ({ page, log }) => {
  await page.goto(url + '/editorial'); await page.waitForLoadState('networkidle'); await sleep(1500)
  if (await page.getByRole('button', { name: 'Empezar ficha' }).count()) { await page.getByRole('button', { name: 'Empezar ficha' }).click(); await sleep(2500) }
  const long = 'A'.repeat(205)
  await page.locator('#editorial-title').fill(long); await sleep(500)
  console.log('title len after fill', (await page.locator('#editorial-title').inputValue()).length)
  await shot(page, '38-title-long')
  const t = await text(page)
  console.log('LONG', t.match(/\d+ de 200[^\n]*/)?.[0], t.match(/(máximo|demasiado|200 caracteres)[^\n]*/gi))
  // save with long title
  const resp = page.waitForResponse((r) => r.url().includes('/editorial/draft') && r.request().method() === 'PUT', { timeout: 6000 }).catch(() => null)
  const save = page.getByRole('button', { name: 'Guardar', exact: true })
  console.log('save disabled', await save.isDisabled().catch(() => 'n/a'))
  await save.click({ timeout: 3000 }).catch(() => console.log('save not clickable'))
  const r = await resp
  console.log('SAVE long', r ? r.status() : 'no request')
  await sleep(1000)
  await shot(page, '38-title-long-save')
  // whitespace title
  await page.locator('#editorial-title').fill('   ')
  const resp2 = page.waitForResponse((r) => r.url().includes('/editorial/draft') && r.request().method() === 'PUT', { timeout: 6000 }).catch(() => null)
  await save.click({ timeout: 3000 }).catch(() => console.log('save not clickable'))
  const r2 = await resp2
  console.log('SAVE blank', r2 ? r2.status() : 'no request')
  await sleep(1500)
  await shot(page, '38-title-blank-saved')
  const t2 = await text(page)
  console.log('AFTER BLANK', t2.slice(t2.indexOf('Contenido\n'), t2.indexOf('Contenido\n') + 400).replace(/\n/g, ' | '))
  console.log('publish disabled', await page.getByRole('button', { name: 'Publicar', exact: true }).isDisabled().catch(() => 'n/a'))
  // leave guard
  await page.locator('#editorial-title').fill('Cambio sin guardar')
  await page.getByRole('button', { name: 'Volver al producto' }).click(); await sleep(1000)
  await shot(page, '38-leave-guard')
  console.log('LEAVE', page.url(), (await text(page, '[role=dialog], [role=alertdialog]').catch(() => 'no dialog')).replace(/\n/g, ' | ').slice(0, 300))
  await page.keyboard.press('Escape'); await sleep(500)
  // discard draft
  await page.getByRole('button', { name: 'Descartar borrador' }).click(); await sleep(800)
  await shot(page, '38-discard-confirm')
  console.log('DISCARD', (await text(page, '[role=dialog], [role=alertdialog]').catch(async () => (await text(page)).slice(0, 300))).replace(/\n/g, ' | ').slice(0, 400))
})
