await L.login(page, L.adminCreds()); await page.getByText('Sucursal Centro').click(); await page.getByRole('button',{name:'Continuar'}).click(); await L.settle(page,2000);
return page.url()
