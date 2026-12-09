await L.login(page)
if (page.url().includes('select-tenant')) { await page.getByText('Sucursal Centro').click(); await page.getByRole('button',{name:'Continuar'}).click(); await L.settle(page) }
return page.url()
