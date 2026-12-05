export default async ({ page, BASE, settle, shot, text }) => {
  page.on('response', r => { if (r.status() === 403) console.log('[403]', r.request().method(), r.url().replace(/\?.*/, '')) })
  await page.goto(BASE + '/pos/products'); await settle(page, 3000)
  console.log('url', page.url())
  await shot(page, '28-landing-products')
  console.log((await text(page, 'body')).replace(/\n/g, ' | ').slice(0, 900))
}
