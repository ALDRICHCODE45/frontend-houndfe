// TAG=before node run.mjs admin 11-stock-snapshot.mjs -> stock + kardex of the products used in orders
const PRODUCTS = (process.env.PRODUCTS || 'Acondicionador de Agua 250 ml|Peine Antipulgas Metálico').split('|')
export default async ({ page, BASE, settle, shot, text }) => {
  const tag = process.env.TAG || 'snap'
  for (const name of PRODUCTS) {
    await page.goto(BASE + '/pos/products'); await settle(page, 1500)
    await page.getByPlaceholder(/Buscar/).first().fill(name); await settle(page, 1500)
    await page.getByText(name, { exact: true }).first().click(); await settle(page, 2000)
    const side = await text(page, 'body', 40000)
    const m = side.match(/Costo\n(.*)\nMargen\n(.*)\nStock\n(.*)/)
    console.log(`== ${name}`, page.url().split('/').pop(), m ? `costo=${m[1]} margen=${m[2]} stock=${m[3]}` : 'no-side')
    await page.getByText('Inventario', { exact: true }).first().click(); await settle(page, 2000)
    const inv = await text(page, 'body', 40000)
    const i = inv.indexOf('Inventario', inv.indexOf('Contenido'))
    console.log(inv.slice(i, i + 2500).replace(/\n/g, ' | '))
    await shot(page, `11-stock-${tag}-${name.split(' ')[0]}`, { fullPage: true })
  }
}
