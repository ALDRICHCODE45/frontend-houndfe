import { withAdmin, go, shot, text, sleep } from './lib.mjs'
import fs from 'node:fs'

const url = fs.readFileSync('/tmp/houndfe-audit/productos/p1.txt', 'utf8').trim()
const dir = '/tmp/houndfe-audit/productos/img'
fs.mkdirSync(dir, { recursive: true })

await withAdmin(async ({ page, context }) => {
  // generate fixture images
  const gen = await context.newPage()
  for (const [n, color, label] of [[1, '#1d4ed8', 'AUDIT 1'], [2, '#b45309', 'AUDIT 2']]) {
    await gen.setContent(`<div style="width:800px;height:800px;background:${color};color:white;font:bold 90px sans-serif;display:flex;align-items:center;justify-content:center">${label}</div>`)
    await gen.locator('div').screenshot({ path: `${dir}/audit-${n}.png` })
  }
  fs.writeFileSync(`${dir}/no-imagen.txt`, 'esto no es una imagen')
  fs.writeFileSync(`${dir}/grande.jpg`, Buffer.alloc(11 * 1024 * 1024, 7))
  await gen.close()

  await page.goto(url); await page.waitForLoadState('networkidle'); await sleep(800)
  await page.getByRole('button', { name: 'Presentaciones', exact: true }).click(); await sleep(800)
  await page.getByText('Imágenes', { exact: true }).first().scrollIntoViewIfNeeded()
  const input = { setInputFiles: async (f) => {
    const fc = page.waitForEvent('filechooser', { timeout: 8000 })
    await page.getByRole('button', { name: /Subir fotos|Agregar fotos|Subir/ }).first().click()
    const ch = await fc
    console.log('chooser multiple', ch.isMultiple())
    await ch.setFiles(f)
  } }
  // invalid: txt
  await input.setInputFiles(`${dir}/no-imagen.txt`); await sleep(2000)
  await shot(page, '18-img-txt')
  let t = await text(page); console.log('TXT', t.slice(t.indexOf('Imágenes'), t.indexOf('Imágenes') + 400).replace(/\n/g, ' | '))
  // too big
  await input.setInputFiles(`${dir}/grande.jpg`); await sleep(2500)
  await shot(page, '18-img-big')
  t = await text(page); console.log('BIG', t.slice(t.indexOf('Imágenes'), t.indexOf('Imágenes') + 500).replace(/\n/g, ' | '))
  // valid
  await input.setInputFiles([`${dir}/audit-1.png`, `${dir}/audit-2.png`]); await sleep(5000)
  await page.waitForLoadState('networkidle').catch(() => {})
  await shot(page, '18-img-uploaded')
  t = await text(page); console.log('OK', t.slice(t.indexOf('Imágenes'), t.indexOf('Imágenes') + 500).replace(/\n/g, ' | '))
  const btns = await page.locator('button:visible').evaluateAll((els) => els.map((e) => (e.getAttribute('aria-label') || e.innerText || '').trim().slice(0, 60)).filter((b) => /imagen|foto|principal|ampliar|eliminar/i.test(b)))
  console.log('IMG BTNS', JSON.stringify(btns))
})
