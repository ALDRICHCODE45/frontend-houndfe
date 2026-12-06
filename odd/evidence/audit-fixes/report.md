# T12 · Prueba rápida en navegador (audit-fixes, ola 1) — 2026-12-05

Entorno: preview :4173 (rama `fix/audit-wave-1`, sin reconstruir) contra el backend :3003 (`main` b695ecef, sin reiniciar). Desktop 1440×900; a 390×844 se revisaron login/reset, la lista de ventas, el detalle de una venta cancelada, el detalle de un cliente y el tablero, y ninguno se desborda. Usé usuarios «Audit» ya existentes; el único dato nuevo es el cliente «Audit Smoke Cliente 1». No hubo WhatsApp ni correos.

## Resultado: 11 de 12 revisiones pasan · 0 regresiones de la ola 1 · 3 hallazgos (1 Medio, 2 Bajo), todos anteriores a la ola

| # | Revisión | Resultado | Evidencia clave |
|---|---|---|---|
| 1 | Login, «¿Olvidaste tu contraseña?», reset con token falso | ✅ El token desaparece de la URL al cargar y no queda guardado en ningún lado; al enviar sale «El enlace no es válido o ya venció» | `01-reset-invalid-*.png` |
| 2 | Editor de roles en español + «Ver costos de productos» | ✅ Los 63 grupos de permisos están en español | `02-role-perms-*.png` |
| 3 | Ventas: caja preseleccionada, efectivo, folio, «Parcial», cancelar venta de mostrador entregada | ✅ «Audit Caja A» ya viene elegida al cobrar; folios A-202612-000028/000029; la 29 dice «Parcial»; la cancelación funciona, regresa el producto al inventario y deja un reembolso pendiente de $50 | `03-*.png` |
| 4 | Caja: movimientos y corte con enlaces a los folios | ✅ Los movimientos y el corte CC-000005 enlazan a las dos ventas | `04-*.png` |
| 5 | Clientes: borrar con deuda / archivar / restaurar / campos de dirección | ✅ No deja borrar y ofrece «Archivar»; archivar y restaurar funcionan; Etiqueta, Referencias y Teléfono de quien recibe se guardan y siguen ahí al recargar | `05-*.png` |
| 6 | Productos: margen sin IVA, Vendedor sin costo, archivar/restaurar | ✅ 42% / $72.33 sobre $199.90 (sin IVA); el Vendedor no ve costo ni en la pantalla ni en la API | `06-*.png` |
| 7 | Cotizaciones sin folio hasta el primer producto; fecha de la promo | ✅ No se crea nada hasta agregar el producto (entonces sale C-202612-000010); el 31 dic se queda en 31 dic | `07-*.png` |
| 8 | Envíos: pin en «Origen»; repartidor en una ruta ajena | ✅ El pin funciona (no lo guardé); con una ruta ajena el backend da 403 y la pantalla dice «No encontramos la ruta» | `08-*.png` |
| 9 | Compras: contacto del proveedor + PDF | ✅ El contacto se guarda y el PDF baja con proveedor, contacto, teléfono y correo | `09-*.png`, `09-orden-compra.pdf` |
| 10 | «WhatsApp de la sucursal»; categorías «Vales»/«Otro» | ✅ | `10-*.png` |
| 11 | Tablero: brutas, descuentos, devoluciones, netas y envío | ✅ $16,832.80 − $847.85 − $428.00 = $15,556.95; el envío ($839.18) va aparte | `11-*.png` |
| 12 | Qué id usa el DELETE de una lista de precios | ❌ SMOKE-01 | `12-*.png` |

## Hallazgos

- **SMOKE-01 · Medio · Funcional (ya existía).** En el producto, «Precios de venta» › «Eliminar…» manda `DELETE /price-lists/2be34cdd…`, que es el id del renglón de precio del producto, cuando debería mandar el id de la lista global (`746719ee…`). En el backend real terminaría en el error genérico «Error al eliminar lista», y como la llamada no tiene manejo de error, la falla también sale como error de página. El modal tampoco avisa que se borra la lista para todos los productos y sucursales. «Nombre para clientes» (D33) sí usa el id correcto. Está en `PriceListSection.vue:355` (`list.id` → `list.globalPriceListId`). Bloqueé la petición en el navegador, así que no se borró nada.
- **SMOKE-02 · Bajo · Permisos.** Una sesión iniciada antes de que el Manager recibiera `read:ProductCost` no ve el costo hasta volver a entrar, porque el refresh del token no actualiza los permisos guardados. Con un login nuevo se ve bien. Al desplegar D3, los gerentes tienen que cerrar sesión y volver a entrar.
- **SMOKE-03 · Bajo · Datos.** El corte muestra la venta cancelada A-202612-000028 como si fuera una venta cobrada (Reembolsos $0.00, sin la marca «Cancelada»). El efectivo cuadra porque el reembolso sigue pendiente, pero quien revisa el corte no se entera de que hay que reembolsar.

Otras observaciones que no son regresiones:
- La lista de quién recibe la entrega de efectivo muestra los roles en inglés («Cashier», «Manager»); depende de ROLES-18.
- El POS no ofrece «Vales» porque en dev no hay ningún método activo de esa categoría (falta correr el script D11).
- En la lista de ventas, la fila cancelada dice «Cancelada»; el reembolso pendiente se ve en el detalle, en Reembolsos y en el Tablero.

## Errores de consola
Hubo 5 y todos tienen explicación (`console-errors.json`): un 400 del token falso, un 403 del repartidor en la ruta ajena, y 3 que provoqué al bloquear peticiones en la revisión 12.

## No probado
Guardar el pin de origen; correos reales (recuperación de contraseña y orden de compra); cobro con Vales/Otro; el 409 del backend al borrar un cliente con deuda; tema oscuro; WhatsApp.

## Datos creados o modificados
El cliente «Audit Smoke Cliente 1» (`e8a71811…`, debe $30). Una sesión de Audit Caja A, ya cerrada con el corte CC-000005 (retiro de $570 al Super Admin). Las ventas A-202612-000028 (cancelada; **el reembolso de $50 sigue pendiente**) y A-202612-000029 (parcial). La cotización borrador C-202612-000010. Audit Producto 4 archivado y restaurado. Al proveedor Audit Proveedor 3 se le agregó el contacto. El detalle está en `report.json`.

Scripts: `scripts/server.mjs`, `scripts/do.mjs`. Red: `net.log` (tokens tachados).
