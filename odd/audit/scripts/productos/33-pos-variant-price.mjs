import { session, userCreds, go, shot, text, sleep } from './lib.mjs'

const s = await session('gerente', userCreds('gerente'))
const { page, log } = s
try {
  await go(page, '/pos/ventas/nueva'); await sleep(1000)
  await page.locator('input[placeholder="Nombre, SKU o código"]').fill('Audit Producto 4'); await sleep(2000)
  await page.getByRole('button', { name: 'Ver variantes' }).first().click(); await sleep(1200)
  await shot(page, '33-pos-variants')
  console.log('VARIANTS', (await text(page, '[role=dialog]').catch(() => '')).replace(/\n/g, ' | ').slice(0, 800))
  await page.keyboard.press('Escape')
} catch (e) { console.log('ERROR', e.message.slice(0, 300)); await shot(page, '_error') } finally { console.log(log.join('\n')); await s.close() }
