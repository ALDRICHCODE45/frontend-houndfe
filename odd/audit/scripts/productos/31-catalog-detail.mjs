import { launch, shot, text, sleep, BASE } from './lib.mjs'

for (const vp of [{ width: 1440, height: 900, tag: '' }, { width: 390, height: 844, tag: '-390' }]) {
  const { browser, page, log } = await launch(vp)
  try {
    await page.goto(`${BASE}/catalogo/centro`); await page.waitForLoadState('networkidle'); await sleep(1500)
    await shot(page, '31-catalog-grid' + vp.tag)
    const card = page.locator('article, li, div').filter({ hasText: /^Royal Canin\s*Audit Producto 1/ }).first()
    await page.getByText('Audit Producto 1', { exact: true }).first().click(); await sleep(2000)
    await shot(page, '31-p1-detail' + vp.tag)
    console.log(vp.tag, 'URL', page.url())
    console.log('DETAIL', (await text(page, '[role=dialog]').catch(() => text(page))).slice(0, 1500))
    if (!vp.tag) {
      const zoom = page.getByRole('button', { name: /Ampliar imagen/ })
      console.log('zoom buttons', await zoom.allInnerTexts(), await zoom.count())
      if (await zoom.count()) { await zoom.first().click(); await sleep(1000); await shot(page, '31-p1-zoom'); await page.keyboard.press('Escape'); await sleep(500) }
      await page.keyboard.press('Escape'); await sleep(800)
      await page.getByText('Audit Producto 4', { exact: true }).first().click(); await sleep(2000)
      await shot(page, '31-p4-detail')
      console.log('P4 DETAIL', (await text(page, '[role=dialog]').catch(() => text(page))).slice(0, 1200))
    }
  } catch (e) { console.log('ERROR', e.message.slice(0, 300)); await shot(page, '_error') } finally { console.log(log.join('\n')); await browser.close() }
}
