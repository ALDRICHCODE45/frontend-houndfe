import { launch, login, adminCreds, shot, settle, mainText, BASE, token } from './lib.mjs'

const { browser, page } = await launch()
await login(page, adminCreds())
console.log('landing:', page.url())
const t = await token(page)
console.log('token found:', !!t)
for (const [id, path] of [
  ['q-list', '/pos/cotizaciones'],
  ['p-list', '/pos/promociones'],
  ['b-list', '/pos/pedidos-reposicion'],
]) {
  await page.goto(BASE + path)
  await settle(page, 2000)
  await shot(page, id)
  console.log('=====', path, page.url())
  console.log(await mainText(page, 3000))
}
await browser.close()
