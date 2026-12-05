export default async ({ page, BASE, settle, shot, text }) => {
  const tag = process.env.TAG || 'before'
  await page.goto(BASE + '/pos/pedidos-reposicion'); await settle(page, 2500)
  await shot(page, `29-backorders-${tag}`)
  console.log((await text(page, 'body')).replace(/\n/g, ' | ').slice(0, 2500))
}
