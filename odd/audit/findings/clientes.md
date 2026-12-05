# Auditoría · Clientes (POS)

- **Área:** `clientes`
- **Pantallas cubiertas:** `/pos/customers` (lista: vistas guardadas, búsqueda por nombre, teléfono, correo y mascota, 25 filtros, orden, columnas, paginación y su memoria, totales del filtro, tarjetas en móvil, selección y acciones masivas «Estados de cuenta PDF» y «Exportar CSV»); alta y edición de cliente (pestañas «Datos básicos», «Datos de facturación», «Mascotas»; teléfono, correo, lista de precios, «Cliente de confianza», notas; direcciones con mapa y pin); `/pos/customers/:id` (encabezado, indicadores, pestañas Resumen · Ventas · Cobros y recibos · Mascotas · Cotizaciones · Datos y direcciones; «Cobrar todo» con comprobante; «Estado de cuenta»; «Escribir por WhatsApp»; «Nueva venta»; «Eliminar…»); mascotas (alta, edición, aviso de nombre repetido, archivar, restaurar, borrar datos); eliminar cliente y qué pasa con sus ventas; aviso de dirección cambiada o eliminada en la venta; redirección `/pos/clientes/:id`.
- **Usuarios usados:** Super Admin (alta y edición, acciones masivas, eliminación); **Audit Vendedor Clientes** (rol propio: vende y cobra, ve y edita clientes, sin borrar clientes y sin exportar; hizo las dos ventas con deuda y el «Cobrar todo» con su caja «Audit Caja Clientes»); **Audit Clientes Sin Ventas** (rol propio: administra clientes sin permiso de ventas).
- **Entorno:** preview :4173 contra la API :3003 (base de desarrollo), Sucursal Centro; escritorio 1440×900, móvil 390×844 (lista, selección, ficha, cobros), tema claro y una revisión en oscuro (ficha y alta).
- **Fecha:** 2026-12-05 (09:26–10:02 hora de CDMX).

## Resumen

| Severidad | Cantidad |
|---|---|
| Crítico | 1 |
| Alto | 1 |
| Medio | 7 |
| Bajo | 10 |
| **Total** | **19** |

**Lo que funciona bien**
- Filtros y totales cuadran. «Con deuda: Sí» + «Monto de deuda desde $1,000» da 6 clientes y $10,831.30 (3 × $1,599.00 + $1,428.00 + $1,648.00 + $2,958.30). Los chips «Filtrando por…» se quitan uno a uno y la URL guarda los filtros.
- Las 5 vistas guardadas cargan su filtro y su orden y ya no quedan «sin guardar» al elegirlas (el fallo L14 está resuelto). «Nuevos este mes» usa medianoche de CDMX.
- La búsqueda encuentra por correo, por teléfono (con y sin espacios) y por nombre de mascota («Bruno» → «Bruno (mascota de …)»). Sin resultados muestra «Ningún resultado para «zzzzqq»» y «Limpiar filtros».
- El tamaño de página y la página se conservan al recargar. Las columnas elegidas también.
- Permisos correctos. Sin permiso de ventas no hay columnas de dinero, ni vistas de deuda, ni indicadores, ni pestañas Ventas o Cobros (abrir `?tab=ventas` por URL cae en Resumen), ni casillas de selección. Sin permiso de borrar no aparece «Eliminar…» en la ficha ni «Eliminar datos de la mascota». Sin permiso de exportar, la barra masiva solo ofrece «Estados de cuenta PDF». No hubo respuestas 403 en ninguno de estos casos.
- Mascotas: validaciones claras («Escribe el nombre de la mascota.», «Indica qué especie es.», «La fecha no puede ser futura.»), aviso suave «Ya hay otra mascota llamada Audit Firulais · Se guardó de todos modos.», archivar con motivo, restaurar y borrar con una confirmación que ofrece «Archivar en su lugar».
- Direcciones: el pin queda guardado («Con ubicación»), vuelve a aparecer al reabrir y la venta lo muestra en el selector de dirección. Si después cambias o borras la dirección, la venta lo avisa: «El cliente cambió esta dirección después de la venta.» / «El cliente eliminó esta dirección después de la venta.».
- La lista de precios del cliente (Mayoreo) se aplica sola al asignarlo en la venta.
- «Cobrar todo»: reparte por vencimiento más viejo primero y la última venta queda parcial. Si con tarjeta se paga de más, lo frena con «El pago supera la deuda. El excedente solo puede salir como cambio del efectivo entregado.». Comprobante de cobro en ticket y A4. Indicadores, pestañas y estado de cuenta se actualizan solos.
- Estado de cuenta (PDF individual y ZIP masivo) con montos correctos. El CSV trae las 28 columnas, BOM UTF-8 y CP protegido (`="03100"`). Más de 50 clientes desactiva «Estados de cuenta PDF» con «Máximo 50 clientes por descarga».
- «Escribir por WhatsApp» solo abre `https://wa.me/525599112201`, sin mensaje escrito (verificado bloqueando la página; no se envió nada).
- `/pos/clientes/:id?tab=mascotas` redirige a `/pos/customers/:id?tab=mascotas`. Un ID que no existe muestra «Cliente no encontrado».
- En 390 px no hay desplazamiento lateral en lista, ficha ni cobros. Las tarjetas muestran la deuda vencida. La selección en móvil funciona. El modo oscuro se lee bien.

**Cuentas verificadas**

| Operación | Esperado | Mostrado |
|---|---|---|
| Venta A-202612-000020 (lista Mayoreo): $1,139.00 − promoción $100.00 | Total $1,039.00; efectivo $400.00 → deuda $639.00, vence 15/12/2026 | Igual ✓ |
| Venta A-202612-000021: $169.00 (Mayoreo), efectivo $69.00 | Deuda $100.00, vencimiento por defecto 20/12/2026 (15 días) | Igual ✓ |
| Indicadores tras las dos ventas | Deuda $739.00 · Total comprado $1,208.00 · 2 ventas · Ticket promedio $604.00 | Igual ✓ |
| «Cobrar todo» con tarjeta débito $300.00 + efectivo $400.00 | A-…20 recibe $639.00 (pagada), A-…21 recibe $61.00 (queda $39.00), cambio $0.00 | Igual ✓ (vista previa, resultado, comprobante y «Cobros y recibos») |
| Estado de cuenta de diciembre | 2 ventas · $1,208.00 · pagado $1,169.00 · saldo $39.00; pagos $400 + $69 + $339 + $300 + $61 = $1,169.00 | Igual ✓ |
| Total del filtro de la lista tras borrar al cliente con deuda | Baja $39.00 | $12,127.60 → $12,088.60 ✓ (ver CLIENTES-01) |

## Hallazgos

### CLIENTES-01 · Se puede borrar un cliente que debe dinero; sus ventas pasan a «Público en general» y la deuda queda sin dueño
- **Severidad:** Crítico
- **Tipo:** Datos / Funcional
- **Dónde:** `/pos/customers/:id` → ⋮ «Más acciones del cliente» → «Eliminar…» (y lo mismo desde el ⋮ de la fila en la lista)
- **Pasos para reproducir:**
  1. Como Super Admin abre la ficha de un cliente con deuda abierta (Audit Cliente 1 Auditoría debía $39.00 en A-202612-000021).
  2. ⋮ → «Eliminar…» → «Eliminar».
  3. Abre la venta A-202612-000021 en `/pos/ventas`.
- **Qué debería hacer:** avisar que el cliente tiene ventas y deuda abierta, y bloquear el borrado o pedir una decisión explícita. La deuda tiene que seguir a nombre de alguien para cobrarla y que salga en su estado de cuenta (criterio de negocio: customer-collection.md S4–S5 y handoff 29 §3 tratan la deuda por cliente). Las mascotas ya se archivan en lugar de borrarse (customer-pets.md S2), pero el cliente no.
- **Qué hace:** la confirmación solo dice «¿Quieres eliminar al cliente Audit Cliente 1 Auditoría?». El borrado se hace (DELETE 204). Las dos ventas quedan como «Público en general» y la API devuelve `customer: null`. La venta #21 sigue con **deuda $39.00** y estado «Impaga», pero ya no hay cliente a quien cobrar, ni «Cobrar todo», ni estado de cuenta. El «Total del filtro» de la lista baja $39.00 aunque el dinero se sigue debiendo. No se puede deshacer.
- **Evidencia:** `shots/clientes/100-delete-confirm-withsales.png`, `shots/clientes/101-delete-withsales-result.png`, `shots/clientes/102-sale-after-customer-deleted.png`, `shots/clientes/103-sales-list-after-delete.png`
- **Responsable probable:** Backend (permite borrar un cliente con ventas y deuda abierta) + Frontend (confirmación sin consecuencias). La regla final la decide el owner (bloquear, archivar o reasignar).

### CLIENTES-02 · «Guardar cambios» y «Crear cliente» no hacen nada si estás en «Datos de facturación» o «Mascotas»
- **Severidad:** Alto
- **Tipo:** Funcional
- **Dónde:** editor de cliente («Nuevo cliente» y «Editar cliente», desde la lista o desde la ficha) → pestañas «Datos de facturación» o «Mascotas» → botón del pie
- **Pasos para reproducir:**
  1. Abre «Editar cliente» y cambia algo en «Datos básicos» (apellido, teléfono, lista de precios).
  2. Pasa a «Datos de facturación» y llena Razón social, CP fiscal, R.F.C., régimen y dirección de facturación.
  3. Pulsa «Guardar cambios» (o «Crear cliente» si es un alta).
- **Qué debería hacer:** guardar todo, en cualquier pestaña, o decir qué falta (criterio UX; clients-overlays-visual.md S3 pide conservar el guardado del formulario).
- **Qué hace:** no pasa nada. No sale ninguna petición, no hay mensaje y el panel sigue abierto. Probado 4 veces con R.F.C. válido y no válido y con estado de facturación. Al volver a «Datos básicos» y pulsar el mismo botón, sí guarda todo (PATCH 200 con los datos fiscales). En el alta pasa igual: «Crear cliente» desde «Datos de facturación» no crea nada. Lo vio también el auditor de envíos (su captura `shots/envios/49-cliente-rfc-no-guarda.png`). Causa observada: el botón apunta al formulario `edit-customer-form`, que solo existe en la pestaña «Datos básicos».
- **Evidencia:** `shots/clientes/28-save-rfc-abc.png`, `shots/clientes/30-billing-after-save-top.png`, `shots/clientes/31-after-estado-save.png`, `shots/clientes/33-create-from-billing-tab.png`, `shots/clientes/32-saved-from-basic.png`
- **Responsable probable:** Frontend (`CustomerUpsertSlideover`: el formulario solo se monta en la primera pestaña).

### CLIENTES-03 · Teléfono, código postal y RFC se guardan sin revisar el formato
- **Severidad:** Medio
- **Tipo:** Datos
- **Dónde:** editor de cliente → «Teléfono»; «Añadir dirección» → «Código postal»; «Datos de facturación» → «R.F.C.»
- **Pasos para reproducir:**
  1. «Crear cliente» con nombre y teléfono «12345» → «Crear cliente».
  2. En una dirección escribe código postal «03A» → «Añadir dirección».
  3. En facturación escribe R.F.C. «ABC» y guarda desde «Datos básicos».
- **Qué debería hacer:** un teléfono de México con lada +52 tiene 10 dígitos, un código postal tiene 5 dígitos y un RFC tiene 12 o 13 caracteres. Hay que avisar antes de guardar (criterio UX). El correo inválido ya se avisa («Ingresa un correo electrónico válido»).
- **Qué hace:** los tres se guardan: teléfono «+52 12345», dirección «CP 03A», RFC «ABC». Ese RFC sale tal cual en el CSV exportado. Un CP mal escrito rompe las zonas de reparto, que se buscan por código postal. Un teléfono corto rompe el enlace de WhatsApp.
- **Evidencia:** `shots/clientes/19-create-phone-12345.png`, `shots/clientes/26-edit-after-address.png`, `shots/clientes/34-create-rfc-abc.png`
- **Responsable probable:** Frontend (validación del formulario) + Backend (los acepta la API).

### CLIENTES-04 · «Quitar dirección» borra al instante sin preguntar, y las direcciones se guardan aparte del resto del formulario
- **Severidad:** Medio
- **Tipo:** UX/UI / Datos
- **Dónde:** «Editar cliente» → «Direcciones» → ⋮ de la dirección → «Quitar dirección» / «Añadir dirección» / «Editar»
- **Pasos para reproducir:**
  1. Abre «Editar cliente» de un cliente con una dirección.
  2. ⋮ de la dirección → «Quitar dirección».
  3. Pulsa «Cancelar» en el editor del cliente.
- **Qué debería hacer:** pedir confirmación antes de borrar, como en mascotas («Esta acción no se puede deshacer…»). O dejarlo pendiente hasta «Guardar cambios», para que «Cancelar» lo deshaga (criterio UX).
- **Qué hace:** la dirección desaparece en el acto (DELETE 204), sin confirmación, y «Cancelar» no la recupera. Igual con «Añadir dirección» y «Editar dirección»: se guardan en el momento, mientras el nombre, el teléfono o la lista de precios del mismo panel esperan a «Guardar cambios». Quien cancela pierde unas cosas y otras no.
- **Evidencia:** `shots/clientes/96-address-remove-confirm.png` (ya sin dirección y sin diálogo), `shots/clientes/26-edit-after-address.png`
- **Responsable probable:** Frontend.

### CLIENTES-05 · La búsqueda no encuentra el teléfono tal como se ve en la lista, ni nombres escritos sin acento
- **Severidad:** Medio
- **Tipo:** Funcional / UX
- **Dónde:** `/pos/customers` → «Buscar clientes o mascotas…»
- **Pasos para reproducir:**
  1. Copia el teléfono como aparece en la fila: «+52 55 1234 9901».
  2. Pégalo en la búsqueda.
  3. Busca «Hector Dominguez» (sin acentos).
- **Qué debería hacer:** encontrar a Irene Domínguez Ochoa por su teléfono escrito como lo muestra la propia pantalla, y encontrar a Héctor Domínguez aunque se escriba sin acentos, como ya pasa con las mascotas (criterio UX; handoff 27 §4 deja los campos propios sensibles a acentos).
- **Qué hace:** «+52 55 1234 9901» → «Ningún resultado» («5512349901», «55 1234 9901» y «1234 9901» sí lo encuentran). «Hector Dominguez» → ningún resultado. «Dominguez» encuentra 2 clientes (por el correo), «Domínguez» encuentra 3.
- **Evidencia:** `shots/clientes/07-search-phone-formatted.png`, `shots/clientes/08-search-no-accent.png`
- **Responsable probable:** Backend (búsqueda de `/customers/listing`).

### CLIENTES-06 · «Nueva venta» desde la ficha muestra un código interno en lugar de «Mayoreo»
- **Severidad:** Medio
- **Tipo:** UX/UI
- **Dónde:** `/pos/customers/:id` → «Nueva venta» → selector de lista de precios del carrito
- **Pasos para reproducir:**
  1. Como Audit Vendedor Clientes abre la ficha de un cliente con lista Mayoreo.
  2. Pulsa «Nueva venta».
- **Qué debería hacer:** abrir la venta con el cliente y su lista «Mayoreo» por nombre (criterio UX).
- **Qué hace:** abre la pestaña de venta con el cliente, pero el selector de lista dice «afc925de-…» (el identificador interno). Al recargar la página aparece «Mayoreo».
- **Evidencia:** `shots/clientes/63-nueva-venta-from-customer.png`, `shots/clientes/64-nueva-venta-reload.png`
- **Responsable probable:** Frontend (la pestaña nueva no resuelve el nombre de la lista).

### CLIENTES-07 · La venta hecha con la lista del cliente (Mayoreo) dice «Lista de precios PUBLICO» en su detalle
- **Severidad:** Medio
- **Tipo:** Datos
- **Dónde:** `/pos/ventas/:id` → «Lista de precios»
- **Pasos para reproducir:**
  1. Haz una venta a un cliente con lista Mayoreo (el carrito cambia solo a «Mayoreo» y cobra $1,139.00 en lugar de $1,249.00).
  2. Abre el detalle de esa venta (A-202612-000020).
- **Qué debería hacer:** decir «Mayoreo», que es la lista con la que se cobró (criterio de datos).
- **Qué hace:** dice «PUBLICO». La API del detalle no trae la lista de la venta, así que la pantalla muestra la lista por defecto. Quien revise la venta cree que se cobró con precio de mostrador.
- **Evidencia:** `shots/clientes/89-sale-address-changed.png`, `shots/clientes/56-sale-cart.png`
- **Responsable probable:** Por definir (Backend si la venta no guarda o no devuelve su lista; Frontend si la tiene y no la usa).

### CLIENTES-08 · La mascota registrada con «Edad aproximada: 3 años» aparece con «~3 años 11 meses»
- **Severidad:** Medio
- **Tipo:** Datos / UX
- **Dónde:** ficha → «Mascotas» → «Añadir mascota» → «Edad aproximada»
- **Pasos para reproducir:**
  1. «Añadir mascota» → «Edad aproximada» → Años «3» → «Añadir mascota».
- **Qué debería hacer:** mostrar «~3 años», que es lo que dijo el dueño (criterio UX). El backend guarda el 1 de enero de hace 3 años con precisión de año (handoff 27 §2), así que la etiqueta debería quedarse en años.
- **Qué hace:** muestra «~3 años 11 meses» porque cuenta los meses desde el 1 de enero de 2023. En diciembre, cualquier edad en años sale con 11 meses de más.
- **Evidencia:** `shots/clientes/44-pet-created.png`
- **Responsable probable:** Backend (`ageLabel` con precisión de año).

### CLIENTES-09 · En 1440 px la tabla corta nombres y teléfonos aunque sobra espacio
- **Severidad:** Medio
- **Tipo:** UX/UI
- **Dónde:** `/pos/customers` → tabla
- **Pasos para reproducir:**
  1. Abre la lista en 1440×900 con las columnas por defecto.
  2. En «Columnas» activa «Correo» y «Colonia y ciudad».
- **Qué debería hacer:** el nombre y el teléfono se leen completos. Las columnas cortas (fechas, montos) no se cortan (criterio UX; clients-main-visual.md S4 «long text containment»).
- **Qué hace:** con 7 columnas, «Ana Lucía Ibarra …», «Andrés Vargas Es…» y los encabezados «Vencido des…», «Última comp…», «Lista de preci…» salen cortados, con un hueco vacío antes de «Acciones». Con 9 columnas aparece desplazamiento lateral y se cortan también el teléfono («+52 55 1234 …»), las fechas («29 oct 20…») y los correos. La pista de mascota se corta («Bruno (mascota de …») y el total del filtro también («$0.00 (vencid…»).
- **Evidencia:** `shots/clientes/01-list-desktop.png`, `shots/clientes/12-columns-correo.png`, `shots/clientes/06-search-pet.png`
- **Responsable probable:** Frontend.

### CLIENTES-10 · Los errores del formulario de mascota no se quitan al corregir
- **Severidad:** Bajo
- **Tipo:** UX/UI
- **Dónde:** «Nueva mascota» → «¿Qué especie?» y «Fecha de nacimiento»
- **Pasos para reproducir:**
  1. Elige especie «Otra» y pulsa «Añadir mascota» sin detalle: sale «Indica qué especie es.».
  2. Escribe «Conejo».
  3. Elige una fecha futura y pulsa «Añadir mascota»: sale «La fecha no puede ser futura.». Elige una fecha de 2024.
- **Qué debería hacer:** el mensaje se va al corregir el campo (criterio UX).
- **Qué hace:** «Indica qué especie es.» sigue en rojo con «Conejo» escrito. «La fecha no puede ser futura.» sigue debajo de «15 de diciembre de 2024». Solo se van al guardar.
- **Evidencia:** `shots/clientes/47-pet-datepicker.png`, `shots/clientes/48-pet-future-date.png`
- **Responsable probable:** Frontend.

### CLIENTES-11 · El calendario de nacimiento de la mascota abre en el mes actual y deja elegir días futuros
- **Severidad:** Bajo
- **Tipo:** UX/UI
- **Dónde:** «Nueva mascota» → «Fecha de nacimiento» → «Elegir fecha de nacimiento»
- **Pasos para reproducir:**
  1. Abre el calendario.
- **Qué debería hacer:** no dejar elegir días futuros y facilitar saltar de año, porque una fecha de nacimiento suele ser de hace años (criterio UX; mismo patrón que VENTAS-28).
- **Qué hace:** abre en diciembre de 2026 con todos los días activos, también los futuros y enero de 2027. Para llegar a 2024 hay que pulsar «Año anterior» dos veces. El calendario se anuncia como «Event Date» (inglés).
- **Evidencia:** `shots/clientes/47-pet-datepicker.png`
- **Responsable probable:** Frontend.

### CLIENTES-12 · La confirmación para borrar un cliente repite la pregunta y no explica qué pasa
- **Severidad:** Bajo
- **Tipo:** UX/UI
- **Dónde:** «Eliminar…» de un cliente
- **Pasos para reproducir:**
  1. ⋮ → «Eliminar…» en cualquier cliente.
- **Qué debería hacer:** un título claro («Eliminar cliente») y qué se pierde: ventas, deuda, mascotas, direcciones (criterio UX).
- **Qué hace:** título «Confirmar acción» y dos veces la misma línea «¿Quieres eliminar al cliente Audit Cliente 2?». Es igual para un cliente sin ventas que para uno con deuda (ver CLIENTES-01).
- **Evidencia:** `shots/clientes/98-delete-confirm-nosales.png`
- **Responsable probable:** Frontend.

### CLIENTES-13 · «Cobrar todo» no dice a qué caja entra el efectivo cuando hay una sola abierta
- **Severidad:** Bajo
- **Tipo:** UX/UI
- **Dónde:** ficha → «Cobrar todo» → sección «Caja»
- **Pasos para reproducir:**
  1. Como Audit Vendedor Clientes, con solo «Audit Caja Clientes» abierta, abre «Cobrar todo» y agrega efectivo.
- **Qué debería hacer:** mostrar «Audit Caja Clientes» para que el cajero confirme dónde queda el dinero (criterio UX; customer-collection.md S3 «pick the open own session»).
- **Qué hace:** el título «Caja» aparece sin nada debajo. El cobro sí se vinculó a su caja (lo usa sin decirlo). Contraste: en la venta de mostrador la caja viene en «Sin caja» (VENTAS-01, ya reportado; lo vi igual aquí).
- **Evidencia:** `shots/clientes/68-cobrar-caja-section.png`
- **Responsable probable:** Frontend.

### CLIENTES-14 · Fechas, teléfonos y régimen fiscal con formatos distintos
- **Severidad:** Bajo
- **Tipo:** UX/UI
- **Dónde:** lista, selector de cliente de la venta, ficha y estado de cuenta
- **Pasos para reproducir:**
  1. Mira la lista: «Vencido desde» y «Última compra».
  2. Mira el teléfono en la lista, en «Asignar cliente» y en el PDF del estado de cuenta.
  3. Mira «Régimen fiscal» en «Datos y direcciones».
- **Qué debería hacer:** un solo formato por dato (criterio UX; mismo tema que VENTAS-24).
- **Qué hace:** en la misma fila «21/11/2026» junto a «6 nov 2026». El teléfono sale «+52 55 9911 2201» en la lista y la ficha, y «+52 5599112201» en «Asignar cliente» y en el estado de cuenta. El régimen sale solo como «601» en la ficha, cuando el editor dice «601 - General de Ley Personas Morales».
- **Evidencia:** `shots/clientes/02-list-bottom.png`, `shots/clientes/53-sale-assign-search.png`, `shots/clientes/37-tab-datos.png`, `shots/clientes/73-statement-pdf.png`
- **Responsable probable:** Frontend (y Backend para el PDF).

### CLIENTES-15 · Periodo y nombres de archivo de los estados de cuenta confunden
- **Severidad:** Bajo
- **Tipo:** UX/UI
- **Dónde:** «Estado de cuenta» → «Descargar PDF»; barra masiva → «Estados de cuenta PDF» → «Descargar ZIP»; «Cobrar todo» → «Imprimir comprobante» / «Descargar A4»
- **Pasos para reproducir:**
  1. Elige «Este mes» (la pantalla dice «Periodo: 1 – 31 dic 2026 · ambos días incluidos») y descarga.
  2. Descarga el ticket y el A4 del mismo cobro.
- **Qué debería hacer:** el PDF y el archivo hablan del mismo periodo que la pantalla («1 – 31 dic 2026»), y el archivo lleva el nombre del cliente (criterio UX).
- **Qué hace:** el PDF dice «Del 01 dic 2026 al 01 ene 2027 (fecha final excluida)». Los archivos se llaman `estado-de-cuenta-a0dcf33c-…-2026-12-01-2027-01-01.pdf` (con el ID del cliente, no su nombre) y `estados-de-cuenta-2026-12-01-2027-01-01.zip`. Dentro del ZIP sí van con nombre («Audit Cliente 1 Auditoría.pdf»). El ticket y el A4 del cobro bajan con el mismo nombre (`comprobante-cobro-<id>.pdf`), así que el segundo pisa al primero. Además, la página 1 del estado queda medio vacía y los pagos pasan a la página 2.
- **Evidencia:** `shots/clientes/72-statement-picker.png`, `shots/clientes/73-statement-pdf.png`, `shots/clientes/83-bulk-zip-done.png`
- **Responsable probable:** Backend (texto del PDF y nombres de archivo).

### CLIENTES-16 · Un enlace de cliente mal escrito dice «problema temporal de conexión»
- **Severidad:** Bajo
- **Tipo:** UX/UI
- **Dónde:** `/pos/customers/no-es-uuid`
- **Pasos para reproducir:**
  1. Abre `/pos/customers/no-es-uuid` (enlace cortado o mal copiado).
- **Qué debería hacer:** lo mismo que con un ID que no existe: «Cliente no encontrado · Volver a clientes» (criterio UX).
- **Qué hace:** «No se pudo cargar el cliente. Puede ser un problema temporal de conexión.» con «Reintentar», que nunca funcionará (la API responde 400).
- **Evidencia:** `shots/clientes/88-detail-bad-id.png`, contraste `shots/clientes/87-detail-not-found.png`
- **Responsable probable:** Frontend.

### CLIENTES-17 · Accesibilidad y textos: nombres en inglés y detalles de copia
- **Severidad:** Bajo
- **Tipo:** UX/UI
- **Dónde:** lista y editor
- **Pasos para reproducir:**
  1. Revisa con lector de pantalla la paginación de la lista y el calendario de mascota.
  2. Abre «Datos de facturación» → «Mostrar dirección de facturación».
  3. Muestra 2 columnas más en «Columnas».
- **Qué debería hacer:** etiquetas en español, una región principal y textos sin símbolos duplicados (criterio UX; mismo tema que VENTAS-23).
- **Qué hace:** la paginación se anuncia «First Page», «Previous Page», «Page 1», «Next Page», «Last Page». El calendario se anuncia «Event Date». La página no tiene región principal (`main`). El enlace dice «- Ocultar dirección de facturación» con flecha y guion a la vez. El número junto a «Columnas» cuenta las ocultas, no las visibles: 7 → 5 al mostrar 2 más.
- **Evidencia:** `shots/clientes/11-columns.png`, `shots/clientes/12-columns-correo.png`, `shots/clientes/28-save-rfc-abc.png`
- **Responsable probable:** Frontend.

### CLIENTES-18 · Detalles visuales en móvil y en la barra masiva
- **Severidad:** Bajo
- **Tipo:** UX/UI
- **Dónde:** ficha en 390 px; barra de selección en 390 px y en escritorio
- **Pasos para reproducir:**
  1. Abre la ficha en 390×844.
  2. En la lista móvil pulsa «Seleccionar» y marca un cliente.
  3. En escritorio descarga un ZIP con la barra masiva abierta.
- **Qué debería hacer:** textos completos y avisos que no tapan botones (criterio UX).
- **Qué hace:** en la ficha, los dos botones de icono tapan «Cliente desde dic 2026 · Lista Mayo…». En la barra móvil se corta «Estados de cuenta…». En escritorio, el aviso «Descarga lista» tapa «Exportar CSV» de la barra masiva durante unos segundos, y la barra flotante tapa la última fila de la tabla.
- **Evidencia:** `shots/clientes/90-m-detail.png`, `shots/clientes/104-m-select-mode.png`, `shots/clientes/83-bulk-zip-done.png`
- **Responsable probable:** Frontend.

### CLIENTES-19 · La dirección no deja anotar referencias ni quién recibe, y el mapa abre siempre en el Zócalo
- **Severidad:** Bajo
- **Tipo:** UX/UI
- **Dónde:** «Añadir dirección» / «Editar dirección»
- **Pasos para reproducir:**
  1. Abre «Añadir dirección» para una calle de Del Valle (CP 03100).
- **Qué debería hacer:** dejar capturar «Referencias», «Teléfono de quien recibe» y una etiqueta («Casa», «Trabajo»), que el sistema ya guarda y muestra al repartidor (sale-address-change-notice.md L6 lista `visualReferences`, `carrierPhone`, `label`). El mapa debería acercarse a la colonia o al CP escrito (criterio UX).
- **Qué hace:** solo hay calle, números, CP, colonia, municipio, ciudad y estado. El código postal no completa nada. El mapa abre siempre en el Zócalo y hay que arrastrarlo hasta la colonia para poner el pin.
- **Evidencia:** `shots/clientes/23-address-modal.png`, `shots/clientes/38-address-pin.png`
- **Responsable probable:** Por definir (decisión de producto; Frontend para los campos).

## Visto aquí y ya reportado en otras áreas (no se cuenta)
- **VENTAS-01:** al cobrar las dos ventas con deuda, «Sesión de caja» venía en «Sin caja» y tuve que elegir «Audit Caja Clientes» a mano (`shots/clientes/57-sale-pay-modal.png`).
- **VENTAS-07:** las ventas pagadas en parte salen «Impaga» también en la ficha del cliente (pestañas Resumen y Ventas) y en su estado de cuenta, aunque el cobro dijo «Parcial» (`shots/clientes/71-tab-ventas.png`, `shots/clientes/60-sale-confirmed.png`).
- VENTAS-04 no se reprodujo porque el pago parcial fue solo en efectivo.

## No probado
- **Eliminación masiva:** no existe. La barra masiva solo tiene «Estados de cuenta PDF» y «Exportar CSV», y la especificación (customers-bulk-actions.md) no incluye borrar.
- **Etiquetas (tags) y varios teléfonos por cliente:** no existen en la pantalla ni en el sistema (customers-module.md L3: «Do not exist: … tags/groups»). Hay un solo teléfono por cliente.
- **Búsqueda del mapa («Buscar»):** no la usé para no mandar direcciones a un servicio externo. El pin se puso tocando el mapa.
- **WhatsApp:** solo comprobé que «Escribir por WhatsApp» abre `wa.me/525599112201`. La página se bloqueó y no se envió nada.
- **Errores raros de las descargas masivas:** «ocupado, espera N segundos» (429), «tardó demasiado» (503), clientes borrados a media selección (404) y cancelar una descarga. Necesitan concurrencia o datos que no pude provocar sin riesgo.
- **«Cobrar todo» con respuesta dudosa** («No sabemos si el cobro se registró…») y «La deuda del cliente cambió» (409): necesitan cortar la red o dos cajeros a la vez.
- **Filtros de ubicación, zona de reparto, régimen fiscal y «Solicitudes del chatbot»:** solo revisé que existen y que el panel abre. Probé a fondo los filtros de deuda.
- **Venta vencida en la ficha:** el calendario de vencimiento no deja elegir días pasados, así que mis ventas no quedaron vencidas. Revisé «Vencida» con clientes existentes en la lista.
- **Clientes de otra sucursal:** no probado.

## Datos creados

| Tipo | Nombre | Detalle |
|---|---|---|
| Rol | Audit Rol Vendedor Clientes | `4161691e-92f9-4e16-bb34-8c3e4e14f0ad` · Sale create/read/update, Product read, Customer create/read/update, Brand/Category/GlobalPriceList/Promotion read, CashSession create/read, CashRegister create/read |
| Rol | Audit Rol Clientes Sin Ventas | `d3f5d3eb-bff7-42a6-b223-f795a61132ef` · Customer create/read/update/delete, GlobalPriceList read |
| Usuario | Audit Vendedor Clientes | `nocheblanca92+audit-clientes-10@gmail.com` · rol Audit Rol Vendedor Clientes · Sucursal Centro |
| Usuario | Audit Clientes Sin Ventas | `nocheblanca92+audit-clientes-11@gmail.com` · rol Audit Rol Clientes Sin Ventas · Sucursal Centro |
| Caja | Audit Caja Clientes | `4f42a44a-1136-46f9-9f8d-9ea932b4b975` (creada por Audit Vendedor Clientes) |
| Sesión de caja | Audit Caja Clientes | **sigue abierta**, fondo $500.00, de Audit Vendedor Clientes desde las 09:46; efectivo cobrado $400 + $69 + $400 |
| Cliente | Audit Cliente 1 Auditoría | `a0dcf33c-84f1-4f32-87c7-1be3a41fc8b3` · `nocheblanca92+audit-clientes-1@gmail.com` · **eliminado** al final (CLIENTES-01); tenía dirección «Calle Auditoría Nueva #101» (quitada), mascota «Audit Firulais» `cecfac66-65dd-41b2-933e-0f2524a3dbdd` |
| Mascota | Audit Pelusa (antes «Audit Firulais», conejo) | `1a4819ab-de1f-4696-8203-1fdc44242936` · datos borrados (DELETE) |
| Cliente | Audit Cliente 2 | `ceaf1a98-4a9b-4884-9852-2b1a5bb021d8` · `nocheblanca92+audit-clientes-2@gmail.com` · RFC «ABC» · **eliminado** |
| Venta | A-202612-000020 | `a1c4161a-e766-4851-bc7b-90cfbb50741b` · $1,039.00 · pagada · hoy sin cliente («Público en general») |
| Venta | A-202612-000021 | `8b7b8865-44c6-4f73-be7a-8eeaa9d702ca` · $169.00 · **debe $39.00** · hoy sin cliente |
| Cobro | COB-F168426E | `f168426e-aaef-4b3c-83be-dd8feaae0e5f` · «Cobrar todo» $700.00 (tarjeta débito $300 + efectivo $400) |
| Borradores de venta | «Venta 2» (vacía) y una pestaña vacía con el nombre de Audit Cliente 1 | de Audit Vendedor Clientes |

Otros cambios: dejé la lista de clientes del Super Admin otra vez en «50 por página» y las columnas en su valor de fábrica.
Contraseñas: solo en `/tmp/houndfe-audit/clientes/users.json` (fuera del repositorio). Descargas (PDF, ZIP, CSV) en `/tmp/houndfe-audit/clientes/dl/`.
Scripts: `odd/audit/scripts/clientes/` (`server.mjs` + `do.mjs` + `lib.mjs`, pasos `10-create-roles.js`, `11-create-users.js`, `12-role-add-register-create.js`). La carpeta vacía `odd/audit/scripts/clientes/odd/` se creó por error en el primer arranque del script y no se borró, porque esta auditoría no borra archivos.
