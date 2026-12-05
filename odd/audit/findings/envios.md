# Auditoría · Envíos y pedidos (`envios`)

- **Área**: envíos y pedidos (POS «Pasar a pedido», Pedidos, guías, rutas de entrega, configuración de envíos, validaciones de zona).
- **Pantallas cubiertas**: `/pos/ventas/nueva` (espacio «Pedido de …»), `/pos/pedidos`, `/pos/ventas/:id` (bloque «Pedido», guías, rastreo, recolección, cancelación, cambiar tarifa), `/pos/rutas-de-entrega` y `/pos/rutas-de-entrega/:id` (vista de gerente y de repartidor), `/sistema/envios` (Zonas, Cajas, Origen, Horario, Proveedores, Apoyo de envío → Configuración y Reporte), `/sistema/envios/validaciones`.
- **Usuarios usados**: Super Admin (solo para crear usuarios, el rol y los clientes); «Audit Gerente Envios» (`nocheblanca92+audit-envios-2@gmail.com`, rol «Audit Rol Gerente Envios» con permisos de venta, guías, cobro de envío, apoyo, zonas, rutas); «Audit Repartidor Envios» (`nocheblanca92+audit-envios-1@gmail.com`, rol existente «repartidor»: solo `read/update:DeliveryRoute`); «Audit Cajero Envios» (`nocheblanca92+audit-envios-3@gmail.com`, rol existente «Cashier»).
- **Proveedores**: Envíos Perros «Pruebas (staging)» y Skydropx «Pruebas (staging)» confirmados en Envíos → Proveedores antes de comprar. Nada indicó producción.
- **Fecha**: 2026-12-05 (09:28–10:30 hora de CDMX). Escritorio 1440×900; 390×844 en las pantallas principales; modo oscuro revisado en Pedidos, detalle, Apoyo y ruta.

## Resumen

| Severidad | Hallazgos |
|---|---|
| Crítico | 1 |
| Alto | 3 |
| Medio | 14 |
| Bajo | 10 |
| **Total** | **28** |

**Lo que funciona bien**
- El flujo completo de paquetería funciona en sandbox: cotiza Skydropx y Envíos Perros juntos (hasta 15 tarifas), deja la más barata preseleccionada, corrige la colonia que Envíos Perros no reconoce y vuelve a cotizar solo, cobra, compra la guía (EP 21168700589 y Skydropx), descarga la guía en Carta y Térmica 4×6, descarga la póliza del seguro, actualiza el rastreo con espera de 60 s y cancela la guía con reembolso al saldo del proveedor.
- La política de apoyo calcula bien: $120 por pieza de más de $500, «Te faltan $1.00 para envío gratis» exacto tras un descuento, explicación «Por qué este cobro» clara y el reporte de apoyo cuadra con las ventas del día ($424.49 de costo, $234.00 de apoyo y $190.49 cobrado).
- El ajuste de cobro del gerente (modal «Ajustar cobro de envío») muestra vista previa antes/después, exige motivo, se guarda y sigue igual al recargar (el error L18 ya no se reproduce).
- Recoger en tienda: muestra dirección y horario de la sucursal, deja anticipo y la entrega cobra el saldo antes de entregar.
- Permisos de pantalla: el repartidor solo ve «Rutas de entrega» (403 en Pedidos, Venta, Envíos, Validaciones); el cajero puede pasar a pedido y cotizar, pero no ve «Ajustar cobro», «Cambiar paquete» ni acciones de guía.
- Configuración: validaciones claras en cajas, zonas y horario («Se encima o se toca con otro horario del día»), «Retirar» y «Eliminar» de cajas con confirmación, y prueba de la política en borrador sin publicar.

Relacionado y ya reportado (no se repite): un anticipo por **Transferencia** en un pedido para recoger fue rechazado (`PAYMENT_AMOUNT_INSUFFICIENT`, «Agrega un pago en efectivo…») aunque la hoja dice «Puede quedar saldo» → mismo origen que **VENTAS-04**. No se pudieron descartar pestañas de venta con el gerente ni con el cajero (403) → **VENTAS-02**.

## Hallazgos

### ENVIOS-01 · El repartidor puede entregar paradas de rutas de otro repartidor
- **Severidad**: Crítico
- **Tipo**: Permisos
- **Dónde**: `/pos/rutas-de-entrega/:id` (vista del repartidor) → «Marcar entregada»
- **Pasos para reproducir**:
  1. Como gerente, crea una ruta para «Luis Hernández» con la venta A-202612-000027 e iníciala.
  2. Entra como «Audit Repartidor Envios» (rol «repartidor»).
  3. Abre a mano `/pos/rutas-de-entrega/fad23377-d8b2-4301-b0eb-e0fbda170c48` (la ruta de Luis).
  4. Toca «Marcar entregada» → «Confirmar entrega».
- **Qué debería hacer**: el repartidor solo ve y opera las rutas que tiene asignadas; una ruta ajena da 403 o «no encontrada» (criterio de permisos; `delivery-route-assignment-safety.md` S1–S2 asume que cada repartidor ve sus paradas). El historial debe guardar quién registró la entrega.
- **Qué hace**: la ruta ajena abre con el título «Tus paradas», el botón funciona (`POST …/check-in` 200) y la ruta pasa a «Completada». La actividad dice «Parada entregada · Luis Hernández» y «Ruta completada · Luis Hernández», aunque la registró otro usuario. También se puede abrir la ruta seed «Ruta del 6 nov» de «Repartidor Prueba» con todas sus direcciones (`GET /delivery-routes/74a308e6…` 200). La lista «Mis rutas activas» sí filtra bien; el hueco está en el acceso directo.
- **Evidencia**: `shots/envios/106-driver-ruta-ajena.png`, `shots/envios/107-driver-ruta-ajena-propia.png`, `shots/envios/108-driver-entrega-ruta-ajena.png`
- **Responsable probable**: Backend (el endpoint de detalle y el de check-in no comprueban que el usuario sea el repartidor asignado, y el actor del evento se toma del repartidor asignado en vez del usuario de la sesión).

### ENVIOS-02 · Reparto propio bloqueado por falta de peso y medidas, incluso en zona de envío gratis
- **Severidad**: Alto
- **Tipo**: Funcional
- **Dónde**: `/pos/ventas/nueva` → «Pedido» → «Reparto propio» → bloque «Cargo del reparto»
- **Pasos para reproducir**:
  1. Venta para «Audit Cliente Envios 1» (CP 03100, zona «Envío gratis · Mismo día») con «Alimento Premium para Perro Adulto 15 kg».
  2. «Pedido» → «Reparto propio».
- **Qué debería hacer**: en zonas FREE/SURCHARGE el reparto propio cuesta 0 o el recargo fijo de la zona (`35-pos-orders-slice2-quote.md:107`), así que no depende del tamaño del paquete. Si el sistema necesita el paquete, el gerente debería poder capturarlo ahí mismo con «Cambiar paquete» (S10 de `pos-orders-shipping.md`).
- **Qué hace**: error «Faltan medidas o peso en productos · Alimento Premium…: peso, largo, ancho, alto · Captúralos en Productos y vuelve a cotizar» (`422 PACKAGING_DATA_MISSING`). Solo ofrece «Reintentar» y el resumen se queda en «Calculando el cargo del reparto…» con «Cobrar pedido» deshabilitado. Solo 8 de 110 productos del catálogo tienen empaque, así que la mayoría de pedidos de reparto propio no se pueden crear. La misma falta bloquea la paquetería, pero ahí el bloqueo sí tiene sentido.
- **Evidencia**: `shots/envios/16-reparto-propio-free.png`
- **Responsable probable**: Backend (el reparto propio comparte la cotización y exige el paquete) + Frontend (no ofrece «Cambiar paquete» en ese error y el resumen se queda calculando).

### ENVIOS-03 · Se cobra el seguro al cliente y luego no se puede comprar la guía por falta de RFC
- **Severidad**: Alto
- **Tipo**: Funcional
- **Dónde**: espacio del pedido «Seguro del envío» → detalle de venta «Generar guía» → «Seguro (Envíos Perros)»
- **Pasos para reproducir**:
  1. Pedido por paquetería con «PaqueteExpress · Económica» (Envíos Perros) y «Asegurar el envío» activado, cobrado al cliente ($111.00). Cobra el pedido completo.
  2. En la venta #22 → «Generar guía», llena la Carta Porte y el tipo de mercancía y deja «Tienda (remitente)» (viene preseleccionado).
  3. «Comprar guía». Luego elige «Cliente (destinatario)» y vuelve a comprar.
- **Qué debería hacer**: avisar antes de cobrar el seguro si falta el RFC necesario, o no preseleccionar un beneficiario sin RFC. Debe haber una salida: quitar el seguro o capturar el RFC sin salir del diálogo.
- **Qué hace**: el POS deja cobrar los $111.00 de seguro sin avisar. Al comprar sale «El seguro a nombre de la tienda necesita el RFC de la tienda (Envíos → Origen)» y, con el cliente, «…necesita el RFC del cliente» (`422 INSURANCE_RFC_REQUIRED`). El origen no tiene RFC y el cliente tampoco, así que la guía queda bloqueada con un seguro ya cobrado. Para seguir hubo que poner un RFC temporal en Origen y quitarlo después.
- **Evidencia**: `shots/envios/25-seguro-on.png`, `shots/envios/42-generar-guia-dialog.png`, `shots/envios/47-tras-compra.png`, `shots/envios/48-rfc-cliente.png`
- **Responsable probable**: Frontend (no valida el RFC al activar el seguro ni al preseleccionar el beneficiario) + Backend (podría exponer el requisito en la cotización).

### ENVIOS-04 · «Nueva zona» con un código postal existente sobrescribe la zona sin avisar
- **Severidad**: Alto
- **Tipo**: Datos
- **Dónde**: `/sistema/envios?tab=zonas` → «Nueva zona»
- **Pasos para reproducir**:
  1. «Nueva zona», código postal `06700` (ya existe: Roma Norte, Cuauhtémoc, Con cargo $45, 2 días).
  2. Elige «Con cargo», $45, 2 días y deja colonia, alcaldía y estado vacíos. «Crear zona».
- **Qué debería hacer**: avisar que el CP ya tiene zona y mandar a «Editar», sin crear ni reemplazar (criterio de datos: crear no debe pisar un registro existente).
- **Qué hace**: guarda sin avisar (`PUT /delivery-zones/06700` 200). La zona existente queda reemplazada: colonia, alcaldía y estado pasan a vacío (`neighborhood/municipality/state: null`) y «Guardada por» cambia al usuario actual. Restauré los datos con «Editar».
- **Evidencia**: `shots/envios/113-zona-dup-lleno.png`, `shots/envios/114-zona-dup-resultado.png`
- **Responsable probable**: Frontend (el formulario de alta usa el mismo PUT de edición sin comprobar si el CP ya existe). Por definir con Backend si debe existir una creación que responda 409.

### ENVIOS-05 · El repartidor no ve el saldo por cobrar ni el teléfono del cliente
- **Severidad**: Medio
- **Tipo**: Funcional
- **Dónde**: vista del repartidor → tarjeta «Mis rutas activas», «Ver detalles» de la parada, «Confirmar entrega»
- **Pasos para reproducir**:
  1. Pedido de reparto propio A-202612-000024 con $100 de anticipo y $164 de saldo, en la ruta de «Audit Repartidor Envios».
  2. Como repartidor abre la parada → «Ver detalles» → «Marcar entregada».
- **Qué debería hacer**: en reparto propio puede quedar saldo que se cobra al entregar (S3 de `pos-orders-shipping.md`). El repartidor necesita ver cuánto cobrar y tener un botón para llamar.
- **Qué hace**: no se muestra el saldo en ninguna parte. «Ver detalles» solo ofrece «Ver en mapa», «Copiar dirección» y «Correo», aunque el cliente tiene teléfono. La entrega se confirma sin avisar del saldo pendiente: la venta queda «Entregado» con $164.00 por cobrar y aparece en «Por cobrar». Cobrar desde el repartidor está pendiente de diseño (L15 de `shipping-support-policy.md`), pero mostrar el monto no.
- **Evidencia**: `shots/envios/100-driver-landing.png`, `shots/envios/102-driver-detalle-parada.png`, `shots/envios/103-driver-confirmar-entrega.png`, `shots/envios/95-pedidos-por-cobrar.png`
- **Responsable probable**: Por definir (decisión de producto pendiente) → Frontend.

### ENVIOS-06 · La actividad de la ruta atribuye «Ruta iniciada» al repartidor aunque la inició el gerente
- **Severidad**: Medio
- **Tipo**: Datos
- **Dónde**: `/pos/rutas-de-entrega/:id` → «Actividad»
- **Pasos para reproducir**:
  1. Como «Audit Gerente Envios», crea la ruta y pulsa «Iniciar ruta» → «Sí, iniciar».
  2. Mira «Actividad».
- **Qué debería hacer**: registrar al usuario que hizo la acción (criterio de auditoría).
- **Qué hace**: «Ruta creada» no tiene actor (`actor: null`) y «Ruta iniciada» dice «Audit Repartidor Envios» (`ROUTE_STARTED.actor` = repartidor). Es el mismo defecto que en ENVIOS-01.
- **Evidencia**: `shots/envios/93-ruta-activa.png`
- **Responsable probable**: Backend.

### ENVIOS-07 · «Reparto propio» parece disponible en zonas sin reparto y muestra la colonia como si fuera la zona
- **Severidad**: Medio
- **Tipo**: UX/UI
- **Dónde**: espacio del pedido → tarjetas «Entrega»
- **Pasos para reproducir**:
  1. Pedido para «Audit Cliente Envios 4» (CP 12000, zona «Sin entrega») o «Audit Cliente Envios 3» (CP 14000, «Solo paquetería»).
  2. Mira la tarjeta «Reparto propio» y tócala.
- **Qué debería hacer**: en CARRIER_ONLY, DENIED o sin zona solo se ofrece paquetería y recoger (S6 de `pos-orders-shipping.md`). La tarjeta debería verse deshabilitada desde el inicio con el motivo.
- **Qué hace**: antes de elegir, la tarjeta se ve activa con «Zona Villa Milpa Alta Centro» o «Zona Tlalpan Centro I» (es la colonia, no la zona). Al tocarla falla (`422 DELIVERY_METHOD_NOT_ALLOWED`) y recién ahí dice «Zona sin entrega propia». Pasa también en 390 px y al recargar un pedido de paquetería («Zona Tlalpan Centro»).
- **Evidencia**: `shots/envios/20-pedido-carrier-only.png`, `shots/envios/64-denied-inicio.png`, `shots/envios/65-denied-reparto-click.png`, `shots/envios/148-m-pedido-workspace.png`
- **Responsable probable**: Frontend.

### ENVIOS-08 · En el resumen del pedido los nombres largos ocultan los importes
- **Severidad**: Medio
- **Tipo**: UX/UI
- **Dónde**: espacio del pedido → «Resumen del pedido» (1440 px)
- **Pasos para reproducir**:
  1. Pedido con «Croquetas Naturales Sin Grano de Salmón y Camote para Perros Adultos de Raza Grande 18 kg Familiar».
  2. Mira el resumen de la derecha.
- **Qué debería hacer**: el nombre se corta o pasa a otra línea y los importes siempre se ven (criterio UX, dinero).
- **Qué hace**: el panel se ensancha a unos 664 px dentro de una columna de unos 400. Se pierden de vista el precio del producto ($1,599.00), «Productos» y el importe de «Descuentos» (−$100.00); el nombre aparece cortado en «…Perros Adulto».
- **Evidencia**: `shots/envios/22-cotizacion.png`, `shots/envios/25-seguro-on.png`, `shots/envios/29-recarga.png`
- **Responsable probable**: Frontend.

### ENVIOS-09 · El detalle de un pedido no cuadra: falta el envío en «Totales» y el apoyo mostrado no es el que se aplicó
- **Severidad**: Medio
- **Tipo**: UX/UI
- **Dónde**: `/pos/ventas/a10ad8e9…` (venta #22) → «Totales» y bloque «Pedido»
- **Pasos para reproducir**:
  1. Pedido por paquetería con seguro cobrado y ajuste «Envío gratis» del gerente. Cóbralo.
  2. Abre el detalle de la venta.
- **Qué debería hacer**: «Totales» incluye un renglón de envío/seguro para que cuadre. El bloque muestra el apoyo que realmente se dio, y el ajuste queda en el historial (S7 de `pos-orders-shipping.md`: auditado).
- **Qué hace**: «Totales» dice Subtotal $1,599.00, Descuentos −$100.00, Total $1,610.00, sin renglón de envío (1,599 − 100 ≠ 1,610). El bloque «Pedido» muestra «Apoyo · Por pieza −$120.00» aunque el ajuste lo reemplazó por $234 de apoyo, y «Ajuste del cobro $225.00 → $111.00» mezcla envío y seguro ($114 + $111). «Historial» solo tiene «Venta registrada» y el cobro; no aparece el ajuste ni la guía.
- **Evidencia**: `shots/envios/41-pedido-detalle.png`
- **Responsable probable**: Frontend.

### ENVIOS-10 · «Recoger antes de» guarda años absurdos al teclear y acepta fechas pasadas
- **Severidad**: Medio
- **Tipo**: Funcional
- **Dónde**: espacio del pedido → «Recoger en tienda» → «Recoger antes de (opcional)»
- **Pasos para reproducir**:
  1. Elige «Recoger en tienda» y escribe la fecha `01/12/2026` dígito por dígito.
- **Qué debería hacer**: guardar solo una fecha completa y válida, y avisar o impedir fechas que ya pasaron (S6: fecha informativa para la lista «Recoger vencidos»).
- **Qué hace**: cada tecla manda `PUT /fulfillment` y el servidor acepta `pickupBy` «0002-12-01», «0020-12-01» y «0202-12-01» antes de «2026-12-01». La fecha pasada (1 dic, hoy es 5 dic) se guarda sin aviso con «Fecha informativa: 1 dic 2026».
- **Evidencia**: `shots/envios/17b-recoger-fecha-pasada.png`
- **Responsable probable**: Frontend (envía en cada tecla y no valida) + Backend (acepta el año 0002).

### ENVIOS-11 · «Tipo de mercancía» del seguro: el ejemplo «perro» no encuentra nada y no lo dice
- **Severidad**: Medio
- **Tipo**: UX/UI
- **Dónde**: «Generar guía» → «Seguro (Envíos Perros)» → «Tipo de mercancía»
- **Pasos para reproducir**:
  1. Escribe «perro», como sugiere la pista «Escribe al menos 2 letras (por ejemplo «perro»)».
- **Qué debería hacer**: el ejemplo de la pista da resultados; si una búsqueda no encuentra nada, se muestra «Sin resultados» con una sugerencia.
- **Qué hace**: la lista queda vacía sin mensaje (`/shipping/insurance/commodities?q=perro` → `[]`). «comida» y «mascota» tampoco dan nada. La opción correcta («FORRAJES Y/O ALIMENTO PARA ANIMALES») solo aparece buscando «animales».
- **Evidencia**: `shots/envios/44-tipo-mercancia.png`
- **Responsable probable**: Frontend (pista y estado vacío). Backend podría ampliar la búsqueda.

### ENVIOS-12 · Crear ruta: errores repetidos y «Invalid uuid» en inglés
- **Severidad**: Medio
- **Tipo**: UX/UI
- **Dónde**: `/pos/rutas-de-entrega` → «Nueva ruta» → «Crear ruta» sin datos
- **Pasos para reproducir**:
  1. Abre «Nueva ruta» y pulsa «Crear ruta» sin elegir nada.
- **Qué debería hacer**: un mensaje por campo, en español («Elige un repartidor»).
- **Qué hace**: «Selecciona al menos una venta» aparece dos veces, y bajo «Repartidor» aparece dos veces «Invalid uuid».
- **Evidencia**: `shots/envios/82-crear-ruta-vacia.png`
- **Responsable probable**: Frontend.

### ENVIOS-13 · La búsqueda de ventas para rutas no encuentra por nombre completo
- **Severidad**: Medio
- **Tipo**: Funcional
- **Dónde**: «Nueva ruta» → «Cliente, folio o dirección» (también en «Agregar parada»)
- **Pasos para reproducir**:
  1. Busca «Jorge Salinas» o «Audit Cliente Envios 2».
- **Qué debería hacer**: encontrar al cliente por nombre y apellido juntos (criterio UX).
- **Qué hace**: «No hay ventas que coincidan con la búsqueda». «Jorge», «Envios 2», «Colima» y el folio sí funcionan: solo falla cuando el texto junta el nombre y el apellido.
- **Evidencia**: `shots/envios/87-busqueda-nombre-completo.png`
- **Responsable probable**: Frontend (filtro local) / Backend: por definir según dónde se filtre.

### ENVIOS-14 · «Agregar parada» ofrece ventas que no se pueden agregar y da mensajes engañosos
- **Severidad**: Medio
- **Tipo**: UX/UI
- **Dónde**: `/pos/rutas-de-entrega/:id` (borrador) → «Agregar parada»
- **Pasos para reproducir**:
  1. En una ruta borrador con las ventas #24 y #25, abre «Agregar parada».
  2. Elige #25 (ya es parada de esta ruta) → «Agregar parada». Luego elige #26 (pedido por paquetería) → «Agregar parada».
- **Qué debería hacer**: listar solo ventas de reparto propio disponibles, marcar las reservadas (como hace «Crear ruta») y explicar el motivo real (`delivery-route-assignment-safety.md` S2–S3).
- **Qué hace**: la lista incluye pedidos de paquetería (#26, #22 y los #2–#10), las ventas que ya están en esta ruta y ventas «Sin dirección». Con #25 dice «Una de las ventas ya pertenece a otra ruta activa» (es esta misma ruta). Con #26 dice «…no es elegible (debe estar pendiente o enviada y tener dirección de envío)», cuando el motivo real es `DELIVERY_METHOD_NOT_OWN_ROUTE`.
- **Evidencia**: `shots/envios/89-agregar-parada-picker.png`, `shots/envios/90-agregar-misma-venta.png`, `shots/envios/91-agregar-pedido-paqueteria.png`
- **Responsable probable**: Frontend.

### ENVIOS-15 · Los pedidos de reparto propio no muestran ruta ni repartidor, y el historial registra mal la entrega
- **Severidad**: Medio
- **Tipo**: Funcional
- **Dónde**: `/pos/pedidos` (columnas «Entrega y guía», «Último evento», «Estado») y detalle de venta → «Historial»
- **Pasos para reproducir**:
  1. Pon el pedido #25 en una ruta activa y abre «Pedidos».
  2. Tras la entrega del repartidor, abre el detalle de la venta #24.
- **Qué debería hacer**: el pedido muestra en qué ruta va, con qué repartidor y si está «En ruta». El historial registra la entrega real (quién y cuándo).
- **Qué hace**: «Entrega y guía» y «Último evento» muestran «—», y #25 dice «Pendiente» mientras está en una ruta activa. El detalle no menciona la ruta. El historial de #24 dice «Entrega de productos · Audit Gerente Envios · 10:02» (la hora del cobro) y no registra la entrega del repartidor a las 10:12.
- **Evidencia**: `shots/envios/95-pedidos-por-cobrar.png`, `shots/envios/171-detalle-reparto-propio.png`, `shots/envios/150-dark-pedidos.png`
- **Responsable probable**: Frontend (no muestra la ruta) + Backend (evento de entrega al cobrar).

### ENVIOS-16 · La recolección de Skydropx falla sin motivo aunque la tarifa decía «recolección disponible»
- **Severidad**: Medio
- **Tipo**: Funcional
- **Dónde**: detalle de venta #26 → «Pedir recolección» (Skydropx · Treggo)
- **Pasos para reproducir**:
  1. Compra una guía Skydropx «Treggo On Demand» (la tarifa decía «Skydropx · recolección disponible»).
  2. «Pedir recolección», fecha 07/12/2026 → «Pedir recolección».
- **Qué debería hacer**: agendar la recolección o explicar por qué no se puede (S4 de `pos-orders-shipping.md`).
- **Qué hace**: «Skydropx respondió con un error. No se pidió la recolección…» (`502 PROVIDER_ERROR`, `details.message: null`). No hay motivo, y la etiqueta «recolección disponible» de la tarifa resulta falsa. En Envíos Perros la recolección no se pudo probar: el staging pasa la guía a «En tránsito» en unos 2 minutos y la respuesta es `409 SHIPMENT_NOT_ACTIVE`, que la pantalla explica bien.
- **Evidencia**: `shots/envios/73-skydropx-recoleccion-res.png`, `shots/envios/55-recoleccion-resultado.png`
- **Responsable probable**: Backend (adaptador Skydropx o limitación del sandbox; falta el texto del proveedor).

### ENVIOS-17 · No hay forma de marcar una parada como no entregada
- **Severidad**: Medio
- **Tipo**: Funcional
- **Dónde**: vista del repartidor y del gerente de una ruta activa
- **Pasos para reproducir**:
  1. Abre una ruta activa como repartidor: las paradas solo tienen «Ver detalles» y «Marcar entregada»; el menú de la ruta solo «Ver historial» y «Actualizar ruta».
  2. Ábrela como gerente: el menú solo tiene «Cancelar ruta…».
- **Qué debería hacer**: poder registrar «cliente ausente» u «omitida» con motivo, ya que la ruta muestra el indicador «Omitidas» (criterio operativo).
- **Qué hace**: ningún rol puede omitir una parada. Una parada fallida obliga a cancelar la ruta entera o a marcarla como entregada.
- **Evidencia**: `shots/envios/105-driver-menu-ruta.png`, `shots/envios/94-ruta-manager-progreso.png`
- **Responsable probable**: Por definir (producto) → Frontend/Backend.

### ENVIOS-18 · El cargo fijo del reparto propio espera a que respondan las paqueterías
- **Severidad**: Medio
- **Tipo**: UX/UI
- **Dónde**: espacio del pedido → «Reparto propio» (zona con cargo)
- **Pasos para reproducir**:
  1. Pedido para «Audit Cliente Envios 2» (06700, Con cargo $45) → «Reparto propio».
- **Qué debería hacer**: mostrar de inmediato el cargo de la zona ($45.00), que no depende de ningún proveedor.
- **Qué hace**: «Calculando el cargo del reparto…» y «Espera el cargo del reparto propio» durante unos 10 s: la cotización espera a Skydropx y Envíos Perros, hasta 30 s según L32–L33.
- **Evidencia**: `shots/envios/62-reparto-surcharge.png`
- **Responsable probable**: Backend (una sola cotización para todo) / Frontend.

### ENVIOS-19 · Al recargar, la tarifa muestra el precio de antes del ajuste
- **Severidad**: Bajo
- **Tipo**: UX/UI
- **Dónde**: espacio del pedido tras recargar la página
- **Pasos para reproducir**:
  1. Ajusta el cobro a «Envío gratis» y recarga.
- **Qué debería hacer**: la tarifa elegida refleja el cobro vigente, o deja claro que es el precio original.
- **Qué hace**: la tarifa dice «PaqueteExpress · Económica $114.00» mientras el resumen dice «Cobro de envío al cliente $0.00». El paquete pasa a «El paquete se arma al cotizar».
- **Evidencia**: `shots/envios/29-recarga.png`
- **Responsable probable**: Frontend.

### ENVIOS-20 · Textos contradictorios en las tarifas
- **Severidad**: Bajo
- **Tipo**: UX/UI
- **Dónde**: tabla «Tarifa» del espacio del pedido
- **Pasos para reproducir**:
  1. Cotiza paquetería con el seguro activado. Mira las filas de Skydropx y la fila «Paquetexpress · Nacional Sin Recolección».
- **Qué debería hacer**: un solo mensaje coherente (L14: el seguro de Skydropx no existe en v1).
- **Qué hace**: las filas de Skydropx dicen «Seguro: costo al comprar la guía», pero al elegirlas el resumen dice «Seguro del envío · No disponible». «Paquetexpress · Nacional Sin Recolección» aparece con «Skydropx · recolección disponible».
- **Evidencia**: `shots/envios/25-seguro-on.png`, `shots/envios/66-sin-zona-cotizacion.png`
- **Responsable probable**: Frontend.

### ENVIOS-21 · Los diálogos de confirmación repiten el texto dos veces
- **Severidad**: Bajo
- **Tipo**: UX/UI
- **Dónde**: «¿Iniciar la ruta?», «Confirmar entrega», «¿Eliminar la caja…?», «¿Publicar la versión 5?», «¿Cerrar la venta de…?»
- **Pasos para reproducir**:
  1. Abre cualquiera de esos diálogos.
- **Qué debería hacer**: la descripción aparece una sola vez.
- **Qué hace**: la misma frase aparece dos veces seguidas, por ejemplo «La ruta pasará a Activa y no podrá editarse…».
- **Evidencia**: `shots/envios/92-iniciar-ruta-confirm.png`, `shots/envios/103-driver-confirmar-entrega.png`, `shots/envios/120-eliminar-caja.png`, `shots/envios/134-publicar-confirm.png`
- **Responsable probable**: Frontend (componente compartido de confirmación).

### ENVIOS-22 · Carta Porte: «Prellenado con los valores por defecto del origen» sin valores y selector desalineado en Origen
- **Severidad**: Bajo
- **Tipo**: UX/UI
- **Dónde**: «Generar guía» → «Carta Porte (SAT)»; Envíos → Origen → «Carta Porte · valores por defecto»
- **Pasos para reproducir**:
  1. Abre «Generar guía» con el Origen sin claves por defecto.
  2. Abre Envíos → Origen y mira «Clave de producto SAT».
- **Qué debería hacer**: si no hay valores, sugerir configurarlos en Origen. Los tres selectores se ven iguales.
- **Qué hace**: dice «Prellenado con los valores por defecto del origen» con los tres campos vacíos («Elige una clave»). En Origen, la flecha de «Clave de producto SAT» queda pegada al texto y no al borde derecho como en los otros dos.
- **Evidencia**: `shots/envios/42-generar-guia-dialog.png`, `shots/envios/02-origen-cartaporte.png`
- **Responsable probable**: Frontend.

### ENVIOS-23 · Lista «Pedidos»: textos cortados, un identificador técnico como rastreo y un evento atascado
- **Severidad**: Bajo
- **Tipo**: UX/UI
- **Dónde**: `/pos/pedidos`
- **Pasos para reproducir**:
  1. Abre «Pedidos» a 1440 px.
- **Qué debería hacer**: textos completos o con «…», un rastreo legible (S6 de `shipping-settings.md`: nada de ids en pantalla) y el último evento actualizado.
- **Qué hace**: «Recoger en tien» y «Reparto propio_» salen cortados y la columna «Último evento» se parte en 6 líneas. Las guías Treggo de Skydropx muestran como rastreo un id técnico (`7b96bf34-09dd-4eba-b1a5-c7372a0d7052`), también en móvil. La venta #4 (seed) sigue con «Cancelación solicitada · hace 2 días», aunque L42 dice que pasó a CANCELLED.
- **Evidencia**: `shots/envios/40-pedidos-lista.png`, `shots/envios/140-m-pedidos.png`, `shots/envios/150-dark-pedidos.png`
- **Responsable probable**: Frontend (cortes). Backend (rastreo y evento de #4), por definir.

### ENVIOS-24 · La paginación de Zonas tiene etiquetas en inglés
- **Severidad**: Bajo
- **Tipo**: UX/UI
- **Dónde**: `/sistema/envios?tab=zonas` → paginación
- **Pasos para reproducir**:
  1. Revisa los nombres accesibles de los botones de paginación (lector de pantalla).
- **Qué debería hacer**: «Primera página», «Página anterior», «Página 1»…
- **Qué hace**: «First Page», «Previous Page», «Page 1», «Next Page», «Last Page».
- **Evidencia**: `shots/envios/00-envios-zonas.png`
- **Responsable probable**: Frontend.

### ENVIOS-25 · Vista del repartidor: nombre cortado y error genérico para una ruta inexistente
- **Severidad**: Bajo
- **Tipo**: UX/UI
- **Dónde**: vista del repartidor a 390 px
- **Pasos para reproducir**:
  1. Mira la tarjeta «Parada actual».
  2. Abre `/pos/rutas-de-entrega/0`.
- **Qué debería hacer**: el nombre del cliente se lee completo, y una ruta inexistente dice «Esta ruta no existe».
- **Qué hace**: el nombre sale como «Audit Cliente …» porque el folio ocupa el espacio. La ruta inexistente muestra «No se pudo cargar la ruta · Reintentar» (400).
- **Evidencia**: `shots/envios/100-driver-landing.png`
- **Responsable probable**: Frontend.

### ENVIOS-26 · Efectivo sin caja al cobrar el pedido, pero se exige caja abierta al entregar
- **Severidad**: Bajo
- **Tipo**: UX/UI
- **Dónde**: «Cobrar pedido» y «Entregar pedido»
- **Pasos para reproducir**:
  1. Cobra un anticipo de $500 en «Efectivo» con «Sin caja» (se acepta).
  2. En «Pedidos» → «Entregar…» elige «Efectivo».
- **Qué debería hacer**: la misma regla de efectivo en los dos cobros. El aviso tras cobrar habla de «Pedido» y no de «La venta».
- **Qué hace**: el primer cobro en efectivo queda sin caja; el segundo pide «Abre una caja para cobrar en efectivo…». Además, al crear el pedido aparecen a la vez el diálogo «Cobro confirmado · La venta fue registrada correctamente» y el aviso «Pedido creado». Relacionado con VENTAS-01.
- **Evidencia**: `shots/envios/18b-cobro-anticipo.png`, `shots/envios/19-pedido-cobrado.png`, `shots/envios/59-entregar-pickup.png`
- **Responsable probable**: Frontend.

### ENVIOS-27 · El selector de «Crear ruta» no dice en qué ruta está reservada una venta ni cuánto falta por cobrar
- **Severidad**: Bajo
- **Tipo**: UX/UI
- **Dónde**: «Nueva ruta» → lista de ventas
- **Pasos para reproducir**:
  1. Con #24 en un borrador, abre «Nueva ruta» y busca «Envios 2».
- **Qué debería hacer**: indicar la ruta («Reservada en Ruta del 5 dic · Audit Repartidor Envios») y el saldo pendiente para decidir (S3 de `delivery-route-assignment-safety.md`).
- **Qué hace**: solo dice «Reservada en un borrador de ruta» y muestra el total de la venta ($264.00), no el saldo ($164.00).
- **Evidencia**: `shots/envios/85-ruta2-reservada.png`, `shots/envios/81-nueva-ruta.png`
- **Responsable probable**: Frontend.

### ENVIOS-28 · La guía de PaqueteExpress impresa dice «VAL. DECLARADO $0.00» aunque el envío está asegurado
- **Severidad**: Bajo
- **Tipo**: Datos
- **Dónde**: PDF de la guía EP 21168700589 (venta #22)
- **Pasos para reproducir**:
  1. Compra una guía de Envíos Perros con seguro por $1,499 de valor declarado y descarga la guía.
- **Qué debería hacer**: confirmar si el valor declarado debe ir en la guía (puede ser normal que la póliza sea aparte).
- **Qué hace**: la guía dice «VAL. DECLARADO: $ 0.00» y la hora 08:57 AM (la compra fue a las 09:57 de CDMX). La póliza SL-21051-1-1-16133 sí se descarga.
- **Evidencia**: `shots/envios/53-guia-comprada.png`
- **Responsable probable**: Por definir (Backend o Envíos Perros).

## No probado

- **Aprobar o rechazar validaciones de zona** (03900 y 64000, ambas «Plazo vencido»): «No probado (envía WhatsApp; lo prueba el owner)». Solo abrí el panel y lo revisé. Observación: «Guardar decisión» se ve activo sin haber elegido opción y no se presionó.
- **Conciliar guía** («Por conciliar»): no hubo ninguna compra con resultado incierto (`PURCHASE_UNKNOWN`) ni pendiente (`LABEL_PENDING`) que conciliar; la lista estaba vacía.
- **Recolección en Envíos Perros**: el staging pasa la guía a «En tránsito» en unos 2 minutos, antes de poder pedirla (`409 SHIPMENT_NOT_ACTIVE`).
- **Cancelar una guía de Envíos Perros**: la guía comprada pasó a tránsito y «Cancelar guía» desapareció. Sí se canceló una guía de Skydropx.
- **Cobro desde el repartidor**: no existe en la pantalla (ver ENVIOS-05).
- **Publicar una versión de la política de apoyo**: solo probé el borrador y la vista previa, y descarté los cambios. Publicar cambia lo que usan el POS y el chatbot.
- **Guardar un horario**: solo validé un traslape y descarté («Descartar»). No se guardó nada.
- **«Recoger vencidos»**: no hubo ningún pedido para recoger vencido; el #19 se entregó antes de su fecha.
- **Webhooks de rastreo**: «Sin configurar» en los dos proveedores (solo sirven en producción).
- **Fuera de mi área (avisado al parent)**: en `/pos/customers/:id` → Editar → «Datos de facturación», «Guardar cambios» no hace nada con RFC, CP fiscal y régimen 612 llenos (no manda nada ni muestra error) → `shots/envios/49-cliente-rfc-no-guarda.png`.

## Datos creados

**Usuarios y rol** (Sucursal Centro)
- Rol «Audit Rol Gerente Envios» · `684adcad-41b5-484a-b8df-56fcdfa17c33`.
- «Audit Repartidor Envios» · `e64902aa-fb67-4323-a7ba-969eb2597907` · `nocheblanca92+audit-envios-1@gmail.com` · rol «repartidor».
- «Audit Gerente Envios» · `7f8a97de-e138-4b0f-8161-0e2d8e48c4f5` · `nocheblanca92+audit-envios-2@gmail.com` · rol «Audit Rol Gerente Envios» (se creó con «Manager» y se cambió).
- «Audit Cajero Envios» · `f23553ed-9101-4e21-abe0-8f212e100028` · `nocheblanca92+audit-envios-3@gmail.com` · rol «Cashier».

**Clientes** (correos `nocheblanca92+audit-envios-11..15@gmail.com`)
- «Audit Cliente Envios 1» · `c48e6d1c-30f7-4349-8428-2b07b975d21d` · Av. Coyoacán 1435 Depto 302, Del Valle Centro, CP 03100 (zona gratis).
- «Audit Cliente Envios 2» · `0677e8f6-fec0-4a61-8db8-c20fe7390d7e` · Calle Colima 210, Roma Norte, CP 06700 (con cargo $45).
- «Audit Cliente Envios 3» · `b9a5499b-b533-40b1-a1a3-edabc27e9841` · Calle Hidalgo 45, CP 14000 (solo paquetería). Su colonia pasó de «Tlalpan Centro I» a «Tlalpan Centro» con la sugerencia del POS.
- «Audit Cliente Envios 4» · `8fefaa68-89b3-476d-bd57-ad9eeace29fd` · Av. México 12, Villa Milpa Alta Centro, CP 12000 (sin entrega).
- «Audit Cliente Envios 5» · `696e7efb-f648-452f-b883-2485fda34b22` · Av. Hidalgo 56, Tlalnepantla Centro, Edomex, CP 54000 (sin zona).

**Ventas / pedidos** (cobrados por «Audit Gerente Envios»)
- #19 `A-202612-000019` · `c7779734-0cdc-41d6-8d98-826cc258e30c` · recoger en tienda, $500 en efectivo sin caja + $649 por transferencia al entregar · Entregado.
- #22 `A-202612-000022` · `a10ad8e9-929f-470d-a773-e7e867d72a29` · paquetería EP, ajuste «Envío gratis», seguro $111 · guía EP **21168700589** (shipment `6f5bcb15-6c14-4cde-8734-ae01e2c39540`, póliza SL-21051-1-1-16133), en tránsito en staging. Saldo staging EP consumido: $234 de envío + $111 de seguro.
- #24 `A-202612-000024` · `5d0872c1-ff6b-4925-9227-ce36dfbf900a` · reparto propio $45, $100 en efectivo sin caja + $164 de saldo cobrado por transferencia · Entregado.
- #25 `A-202612-000025` · `d0d63896-0d4b-4e0e-afc2-7ac058185a9a` · reparto propio, zona gratis · Entregado.
- #26 `A-202612-000026` · `c15a6827-3642-44d4-9de0-b27232d7218a` · paquetería Skydropx Treggo · guía cancelada (shipment `6f63e344-7f97-45f8-8818-a1d34bf0d6b6`, $99 reembolsados al saldo sandbox); intento de recolección fallido.
- #27 `A-202612-000027` · `8e817cff-3483-419a-82ac-1a67d92eb8ac` · reparto propio · entregado por «Audit Repartidor Envios» en la ruta de Luis Hernández (prueba ENVIOS-01).
- Borradores que no se pudieron descartar (403, VENTAS-02): `b46abe84-896d-4335-813c-bec230f4bcbc` (gerente, «Audit Cliente Envios 4», Shampoo) y `2d95832a-d878-4bd8-bd75-d1fedadbc01d` (cajero, «Audit Cliente Envios 5», Shampoo, pedido de paquetería cotizado). Quedan también las pestañas vacías que se crean solas tras cada cobro.
- Borrador del Super Admin `9adcd28c-aeba-4746-ba57-f4d7148bc692` («Audit Cliente Envios 1»): descartado.

**Rutas**
- `54bd1704-c058-49ee-baa3-380b66b78eb8` · «Ruta del 5 dic» · «Audit: ruta de prueba envíos» · repartidor «Audit Repartidor Envios» · #24 y #25 · Completada.
- `fad23377-d8b2-4301-b0eb-e0fbda170c48` · «Ruta del 5 dic» · «Audit: ruta de otro repartidor (prueba de permisos)» · repartidor «Luis Hernández» · #27 · Completada por «Audit Repartidor Envios».

**Configuración de envíos (cambios revertidos)**
- Zona `07000` («Audit Zona Envios», Con cargo $50, 1 día) · `86560e43-d297-48e2-b51c-707a0cf3c8de` · creada y desactivada.
- Zona `06700` sobrescrita por ENVIOS-04 y restaurada (Roma Norte, Cuauhtémoc, Ciudad de México, Con cargo $45, 2 días). «Guardada por» ahora dice «Audit Gerente Envios»; no se puede volver a «Manager Centro».
- Caja «Audit Caja Envios» · `b241ad63-4e93-4f70-b3af-26daf937431d` · creada, retirada y eliminada.
- Origen: RFC temporal `AUD201205AB1` puesto a las 09:56 y quitado a las 09:58 (vuelve a vacío; `updatedAt` cambió).
- Política de apoyo: sin cambios (v4 vigente; el borrador de «80 % del costo» se descartó).
- Archivo suelto `shots/envios/tmp.png` (captura de trabajo; se puede ignorar).
