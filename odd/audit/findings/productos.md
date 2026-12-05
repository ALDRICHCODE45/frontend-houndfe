# Auditoría · Productos e inventario

- **Área:** `productos`
- **Pantallas cubiertas:** `/pos/products` (lista: búsqueda, filtro «Tipo», columnas y densidad, orden, paginación, menú de fila, vista móvil en tarjetas, oscuro); alta rápida «Nuevo producto» (panel lateral); `/pos/products/new` (editor completo: Identidad, Presentaciones, Contenido); `/pos/products/:id` (Identidad, Presentaciones con costos/impuestos, inventario, variantes, catálogo en línea, precios de venta, imágenes; Contenido; Inventario con existencias, «Ajustar» y movimientos/kárdex); `/pos/products/:id/editorial` (empezar ficha, familia, título, descripción, validaciones, guardar, Historial, Descartar borrador, Publicar, aviso al salir); `/catalogo/centro` y `/catalogo/centro/p/:id` (cómo se ve el producto publicado, foto ampliada, variantes); `/system/catalog-settings` (solo lectura del interruptor de fichas publicadas); `/pos/ventas/nueva` (dos ventas pequeñas para comprobar el kárdex).
- **Usuarios usados:** Super Admin (alta, edición, ajustes, fotos, editorial, borrar); **Audit Gerente Productos** (rol Manager; hizo las ventas; revisó permisos de inventario y editorial); **Audit Vendedor Productos** (rol Vendedor, «sin acceso a inventario»; revisó qué ve).
- **Entorno:** preview :4173 contra la API :3003 (base de desarrollo), Sucursal Centro, escritorio 1440×900, móvil 390×844, tema claro y revisión en oscuro.
- **Fecha:** 2026-12-05 (09:25–09:55 hora de CDMX).

## Resumen

| Severidad | Cantidad |
|---|---|
| Crítico | 0 |
| Alto | 3 |
| Medio | 10 |
| Bajo | 10 |
| **Total** | **23** |

**Lo que funciona bien**
- Alta completa: nombre, unidad, categoría, marca, ubicación, descripción, código de barras, SKU, clave SAT, costo, IVA/IEPS, existencias, mínimo y precios por lista se guardan y se ven igual al recargar. El botón «Crear producto» está desactivado mientras no hay cambios o falta el nombre.
- Existencias iniciales: crear con 12 piezas deja el movimiento «Inicial +12» en el kárdex. Con variantes queda un «Inicial» por presentación (Chico +5, Grande +3; total 8).
- Ajustes de stock (Inventario → «Ajustar») completos y claros: Sumar/Restar/Conteo físico, motivos de la lista fija, vista previa «Quedará en…», «Diferencia: −2» en conteo físico. Validaciones: sin motivo «Elige un motivo.»; restar más de lo que hay «El stock no puede quedar en negativo.»; «Otro» sin nota «Escribe una nota para el motivo «Otro».». En los tres casos no se envía nada.
- **Kárdex cuadra con ajustes y ventas:** +20 (Otro) → 20; conteo físico −2 → 18; merma −1 → 17; venta A-202612-000018 de 2 piezas −2 → 15. La lista de productos, el resumen de la ficha y el catálogo POS muestran 15 al recargar.
- «Controlar inventario» no se puede apagar con stock: muestra «Hay existencias: ajusta el stock a 0 para desactivarlo.». Pasar a «Servicio» pide confirmación («se perderán las existencias y lotes actuales»). Las existencias en edición son de solo lectura con «Se ajusta desde Inventario».
- Fotos: subir varias a la vez, rechazo claro de formato («Formato no soportado (usa JPG, PNG, WEBP o GIF)») y de peso («La imagen no puede pesar más de 10 MB») con «Elegir otra / Descartar», vista completa con Escape y regreso del foco. En el catálogo público, «Ampliar imagen» funciona.
- Alta rápida: SKU y código de barras repetidos se marcan en el campo, en español («Ya existe un producto o variante con ese SKU.»).
- Aviso al salir con cambios sin guardar, tanto en la ficha («¿Salir sin guardar?») como en el editor de contenido. «Descartar borrador» pide confirmación y explica que lo publicado no cambia.
- Editor de contenido: el título de más de 200 caracteres se marca en rojo («205 de 200», «No se guardó · corrige 1 dato») y no se envía. Un título solo con espacios sí se guarda, pero «Publicar» queda desactivado con «Falta el título comercial.».
- Permisos: el Vendedor ve la lista y la ficha en solo lectura (sin «Nuevo producto», sin «Editar/Eliminar», sin pestaña Inventario, campos desactivados). Sin permiso editorial, la pestaña Contenido lo explica y la ruta del editor lleva a la pantalla 403 en español.
- 390 px: sin desplazamiento lateral en lista, alta, ficha, kárdex ni editor. La lista cambia a tarjetas con orden y «Filtros». El modo oscuro se lee bien.

## Hallazgos

### PRODUCTOS-01 · Una variante sin precio propio se vende a $0.00 en el POS y no aparece en la tienda en línea
- **Severidad:** Alto
- **Tipo:** Funcional | Datos
- **Dónde:** `/pos/products/new` → Presentaciones → «Tiene variantes» / tabla de variantes (columna «Precio público»); `/pos/ventas/nueva` → «Ver variantes»; `/catalogo/centro/p/:id`
- **Pasos para reproducir:**
  1. Crea «Audit Producto 4» con «Tiene variantes» encendido y dos variantes (Tamaño Chico, 5 piezas; Tamaño Grande, 3 piezas). La ventana «Agregar variante» no pide precio.
  2. Pon $120.00 en la lista PUBLICO del producto y deja «Precio público» de las variantes en 0.00 (valor inicial). Crea el producto.
  3. En la ficha, pon $150.00 a «Grande». Deja «Chico» sin precio.
  4. En Nueva venta busca el producto y abre «Ver variantes».
- **Qué debería hacer:** una variante sin precio propio usa el precio del producto ($120.00) o no se puede vender hasta que tenga precio, con un aviso claro. Nunca se ofrece a $0.00 (criterio de negocio). La especificación inicia los precios de variante en 0 (`docs/product-creation-form-spec.md:372`) pero no dice que se vendan a 0.
- **Qué hace:** el POS ofrece «Chico · AUDIT-PROD-4-CH · $0.00 · 5 unidades». La lista de productos y el resumen de la ficha dicen «$120.00». El catálogo en línea solo muestra «Grande $150.00» («1 opción»): las 5 piezas de Chico no se ofrecen y la tarjeta dice «Desde $150.00».
- **Evidencia:** `shots/productos/23-variants-table.png`, `shots/productos/33-pos-variants.png`, `shots/productos/32-p4-catalog.png`, `shots/productos/24-list-audit.png`
- **Responsable probable:** Por definir. Backend (precio que se usa al vender y al publicar) y Frontend (el alta permite crear variantes sin precio y no avisa).

### PRODUCTOS-02 · «Margen» y «Ganancia» cuentan el IVA como si fuera ganancia
- **Severidad:** Alto
- **Tipo:** Funcional | Datos
- **Dónde:** Ficha → Presentaciones → «Precios de venta» (Margen, Ganancia) y el resumen de la derecha (Margen)
- **Pasos para reproducir:**
  1. Crea un producto con costo $100.00 en «Neto · sin impuestos», IVA 16 %.
  2. Pon $199.90 en PUBLICO («Precio de venta · Con impuestos»).
- **Qué debería hacer:** comparar cosas iguales. Sin IVA el precio es $172.33, así que la ganancia es $72.33 (42 % del precio). La fórmula vigente resta el costo neto al precio de venta (`docs/product-creation-form-spec.md:489-494`), pero el precio que se captura ya incluye impuestos, así que el resultado incluye el IVA, que se paga al SAT.
- **Qué hace:** muestra «50 %» y «$99.90 por Unidad» (y Mayoreo $180 → «44 %», «$80.00»). El resumen dice «Margen 50 %». La ganancia sale $27.57 por pieza más alta de lo real, y quien fija precios con ese dato vende con menos margen del que cree.
- **Evidencia:** `shots/productos/18-img-uploaded.png`, `shots/productos/07-p1-after-create.png`
- **Responsable probable:** Por definir (regla de negocio). Backend y Frontend calculan con la misma fórmula.

### PRODUCTOS-03 · «Publicar» no cambia nada en la tienda en línea y el editor no lo dice
- **Severidad:** Alto
- **Tipo:** Funcional | UX/UI
- **Dónde:** `/pos/products/:id/editorial` → «Publicar»; `/catalogo/centro/p/:id`; `/system/catalog-settings` → «Mostrar solo productos con ficha publicada»
- **Pasos para reproducir:**
  1. En «Audit Producto 1» abre Contenido → «Empezar ficha», elige una familia, escribe el título «Audit Producto 1 · Croqueta de prueba» y una descripción. «Guardar» y luego «Publicar».
  2. El editor queda en «Publicado · 5 dic». Abre `/catalogo/centro` y la ficha del producto.
- **Qué debería hacer:** después de publicar, el cliente ve el título y la descripción de la ficha. Si la sucursal tiene apagado el interruptor que usa las fichas publicadas (`odd/tasks/public-catalog-published.md:6`), el editor tendría que avisarlo antes de publicar, por ejemplo: «La tienda todavía muestra los datos del producto; enciende … en Catálogo online».
- **Qué hace:** la tienda sigue mostrando «Audit Producto 1» y la descripción operativa («Producto creado por la auditoría. Se puede borrar.»). En Centro el interruptor está apagado, y nada en el editor lo dice: quien publica cree que ya cambió la tienda. No encendí el interruptor porque ocultaría del catálogo público todos los productos que no tienen ficha (ver «No probado»).
- **Evidencia:** `shots/productos/29-publish-confirm.png` (editor «Publicado · 5 dic»), `shots/productos/31-p1-detail.png`, `shots/productos/31-p1-detail-390.png`, `shots/productos/32-catalog-setting.png`
- **Responsable probable:** Frontend (aviso en el editor). La decisión de encender el interruptor es del dueño.

### PRODUCTOS-04 · «Publicar» publica de inmediato, sin confirmación
- **Severidad:** Medio
- **Tipo:** UX/UI
- **Dónde:** `/pos/products/:id/editorial` → barra inferior → «Publicar»
- **Pasos para reproducir:**
  1. Con un borrador guardado y «Listo para publicar», pulsa «Publicar».
- **Qué debería hacer:** pedir confirmación, como «Descartar borrador» y «Despublicar» («publicar y descartar con confirmación», `odd/tasks/editorial-publish-frontend.md:12`).
- **Qué hace:** con un solo clic queda «Publicado · 5 dic», sin ventana de confirmación. Tampoco hay una vista previa de cómo lo verá el cliente: «Historial» solo dice «Aún no hay una versión publicada con la que comparar».
- **Evidencia:** `shots/productos/28-after-save.png`, `shots/productos/29-historial.png`, `shots/productos/29-publish-confirm.png` (ya publicado tras el clic)
- **Responsable probable:** Frontend

### PRODUCTOS-05 · El índice del editor marca «Completo» aunque faltan datos, y el contador «Faltan N» desaparece al guardar
- **Severidad:** Medio
- **Tipo:** UX/UI
- **Dónde:** `/pos/products/:id/editorial` → índice lateral (Presentación, Título y descripción, Datos) y etiqueta junto a «Borrador»
- **Pasos para reproducir:**
  1. «Empezar ficha» en un producto. El aviso superior dice «Para publicar, resuelve: 2 campos · Falta el título comercial. · Elige el tipo de producto.».
  2. Mira el índice lateral.
  3. Elige la familia «Starter: General» sin llenar sus datos: la etiqueta dice «Faltan 5» y el índice «Datos · falta 5». Pulsa «Guardar».
- **Qué debería hacer:** el índice y el contador coinciden con lo que falta para publicar. Si «Faltan 5» son datos opcionales, no tendría que decir «falta».
- **Qué hace:** con título y familia vacíos, «Presentación» y «Título y descripción» muestran la palomita verde «Completo». Al guardar, «Faltan 5» cambia a «Completo» y «Datos · Completo», aunque esos 5 datos siguen vacíos. Con la familia Alimento decía «Faltan 21».
- **Evidencia:** `shots/productos/26-editorial-started.png`, `shots/productos/28-general-filled.png`, `shots/productos/28-after-save.png`, `shots/productos/38-title-long-save.png`
- **Responsable probable:** Frontend

### PRODUCTOS-06 · La familia «Starter: General» aparece al público interno con datos en inglés
- **Severidad:** Medio
- **Tipo:** Datos | UX/UI
- **Dónde:** Editor de contenido → «Familia» → «Starter: General» → sección «Datos»
- **Pasos para reproducir:**
  1. Abre la lista «Familia» y elige «Starter: General».
- **Qué debería hacer:** las familias y sus datos están en español y son reales. Una familia de arranque o de prueba no aparece para los empleados (criterio UX; las etiquetas vienen del servidor, `odd/tasks/editorial-editor-frontend.md` S10).
- **Qué hace:** la lista muestra «Starter: General» junto a Accesorios, Alimento, etc. Sus datos se llaman «Features», «Finish», «Notes», «Reusable» y «Weight». Es la única familia que deja publicar sin datos obligatorios.
- **Evidencia:** `shots/productos/27-familias.png`, `shots/productos/28-general-filled.png`
- **Responsable probable:** Backend (vocabulario cargado en la base)

### PRODUCTOS-07 · SKU o código de barras repetido: en el editor completo el error sale en inglés y no marca el campo
- **Severidad:** Medio
- **Tipo:** UX/UI
- **Dónde:** `/pos/products/new` («Crear producto») y `/pos/products/:id` («Guardar»); también el aviso emergente del alta rápida
- **Pasos para reproducir:**
  1. En el editor completo crea un producto con el código de barras 7509990000011 (ya lo tiene Audit Producto 1).
  2. En la ficha de Audit Producto 2 cambia el SKU a AUDIT-PROD-1 y pulsa «Guardar».
  3. En el alta rápida usa el SKU RC-CAC-3.
- **Qué debería hacer:** el mismo mensaje en español en el campo, como ya hace el alta rápida («Ya existe un producto o variante con ese código de barras.»). Si el campo está en otra pestaña, llevar a esa pestaña.
- **Qué hace:** (1) solo sale un aviso emergente «Error al crear producto · Barcode "7509990000011" already exists». El campo no se marca y la pantalla se queda en Presentaciones. (2) la barra inferior y el aviso dicen «SKU "AUDIT-PROD-1" already exists». (3) el campo sí se marca en español, pero el aviso emergente repite el texto en inglés y tapa el botón «Crear producto».
- **Evidencia:** `shots/productos/23-create-dup-barcode.png`, `shots/productos/21-edit-dup-sku.png`, `shots/productos/20-quick-dup-sku.png`, `shots/productos/20-quick-dup-barcode.png`
- **Responsable probable:** Frontend (traducir el error 409 `ENTITY_ALREADY_EXISTS` igual que en el alta rápida)

### PRODUCTOS-08 · Un producto que ya se vendió no se puede eliminar («Invalid relation reference») y no existe «Archivar»
- **Severidad:** Medio
- **Tipo:** Funcional | UX/UI
- **Dónde:** `/pos/products` → «Acciones de …» → «Eliminar…»
- **Pasos para reproducir:**
  1. Vende 1 pieza de Audit Producto 2 (folio A-202612-000023).
  2. En la lista: «Acciones de Audit Producto 2» → «Eliminar…» → «Eliminar».
- **Qué debería hacer:** explicar en español por qué no se puede («Este producto tiene ventas registradas…») y ofrecer otra salida: archivarlo, o apagar «Vender en punto de venta» e «Incluir en catálogo en línea» (criterio UX).
- **Qué hace:** aviso emergente «Error al eliminar producto · Invalid relation reference» y un error de página en consola (`AxiosError 400`). No hay opción de archivar ni en la lista ni en la ficha. La única forma de retirar un producto viejo es apagar los interruptores a mano.
- **Evidencia:** `shots/productos/37-delete-sold.png`
- **Responsable probable:** Backend (respuesta 400 sin código de negocio) y Frontend (mensaje y alternativa)

### PRODUCTOS-09 · Eliminar un producto con existencias no avisa de lo que se pierde
- **Severidad:** Medio
- **Tipo:** UX/UI | Datos
- **Dónde:** `/pos/products` → «Acciones de …» → «Eliminar…»
- **Pasos para reproducir:**
  1. Crea «Audit Producto 3» con 4 piezas (alta rápida).
  2. «Acciones de Audit Producto 3» → «Eliminar…».
- **Qué debería hacer:** un título claro («¿Eliminar Audit Producto 3?») y el aviso de que tiene 4 piezas en existencia y movimientos de inventario, y de que no se puede deshacer (criterio UX).
- **Qué hace:** la ventana se titula «Confirmar acción» y solo pregunta «¿Quieres eliminar el producto Audit Producto 3?». Al confirmar, el producto y sus 4 piezas desaparecen («El producto fue eliminado correctamente.»).
- **Evidencia:** `shots/productos/35-delete-confirm.png`, `shots/productos/35-after-delete.png`
- **Responsable probable:** Frontend

### PRODUCTOS-10 · Kárdex: la venta no dice qué folio fue, y la columna «Producto» dice «Existencias»
- **Severidad:** Medio
- **Tipo:** UX/UI
- **Dónde:** Ficha → Inventario → «Movimientos» y tabla «Existencias del producto»
- **Pasos para reproducir:**
  1. Vende 2 piezas de Audit Producto 1 (folio A-202612-000018).
  2. Abre Inventario en su ficha.
- **Qué debería hacer:** el renglón de la venta muestra el folio y lleva a la venta, para revisar de dónde salió cada pieza (criterio UX; los ajustes sí muestran motivo y nota). Las columnas dicen algo entendible para un producto sin variantes.
- **Qué hace:** el renglón dice solo «Venta · 5 dic, 09:39 · Audit Gerente Productos · −2 · 15 · 15», sin folio ni enlace. La columna «Producto» (en el resumen, «Producto | Existencias») muestra la palabra «Existencias» como si fuera el nombre, y el ajuste dice «Ubicación: Existencias». «Saldo» y «Total» repiten el mismo número.
- **Evidencia:** `shots/productos/17-kardex-after-sale.png`, `shots/productos/17-kardex-390.png`, `shots/productos/10-adjust-dialog.png`
- **Responsable probable:** Frontend (si el movimiento ya trae la venta) o Backend (si no la trae)

### PRODUCTOS-11 · La búsqueda de productos busca la frase exacta y no encuentra el SKU de una variante
- **Severidad:** Medio
- **Tipo:** Funcional
- **Dónde:** `/pos/products` → «Buscar productos...»
- **Pasos para reproducir:**
  1. Busca «alimento gato».
  2. Busca «AUDIT-PROD-4-CH» (SKU de la variante Chico).
- **Qué debería hacer:** encontrar los productos que tienen las dos palabras («Alimento para Gato Adulto Salmón 7.5 kg», «Alimento Esterilizado para Gato 2 kg», …) y el producto cuya variante tiene ese SKU (criterio UX; quien tiene el empaque en la mano busca así).
- **Qué hace:** (1) solo sale 1 resultado, «Alimento Gato Senior 7 kg (demo reposición)», que tiene las palabras juntas. «gato» solo da 25. (2) «Ningún resultado para «AUDIT-PROD-4-CH»». El SKU de un producto sin variantes y el código de barras sí funcionan.
- **Evidencia:** `shots/productos/41-search-multiword.png`, `shots/productos/25-search-variant-sku.png`
- **Responsable probable:** Backend (búsqueda de la lista)

### PRODUCTOS-12 · El rol Vendedor («sin acceso a inventario») ve el costo y el margen
- **Severidad:** Medio
- **Tipo:** Permisos
- **Dónde:** `/pos/products/:id` → resumen de la derecha y Presentaciones (Costo, Margen, Ganancia)
- **Pasos para reproducir:**
  1. Entra como Audit Vendedor Productos (rol Vendedor).
  2. Abre la ficha de Audit Producto 1.
- **Qué debería hacer:** por definir con el dueño. Lo usual es que un vendedor de mostrador no vea el costo de compra ni la ganancia (criterio de negocio; el rol se describe como «consulta catálogo y ventas, sin acceso a inventario»).
- **Qué hace:** ve «Costo $100.00», «Margen 50 %», el costo neto y la tabla de ganancia por lista, todo en solo lectura.
- **Evidencia:** `shots/productos/34-vendedor-detail.png`
- **Responsable probable:** Por definir (permiso propio para costos, Backend + Frontend)

### PRODUCTOS-13 · El rol Manager («acceso completo a la sucursal») no puede ver ni editar el contenido para la tienda
- **Severidad:** Medio
- **Tipo:** Permisos
- **Dónde:** Ficha → Contenido; `/pos/products/:id/editorial`
- **Pasos para reproducir:**
  1. Entra como Audit Gerente Productos (rol Manager).
  2. Abre Contenido en una ficha y luego la ruta del editor.
- **Qué debería hacer:** los permisos editoriales se asignan a mano y no los hereda ningún rol (`odd/tasks/editorial-editor-frontend.md` S11, «MANUAL only»). Aun así, el rol que se presenta como «acceso completo» tendría que traerlos, o la descripción tendría que decir que no incluye la tienda en línea (criterio UX).
- **Qué hace:** «No tienes permiso para consultar el contenido editorial de este producto.» y la ruta lleva a 403. Hoy solo el Super Admin puede escribir y publicar fichas.
- **Evidencia:** `shots/productos/34-gerente-contenido.png`, `shots/productos/34-gerente-editorial.png`
- **Responsable probable:** Por definir (configuración de roles)

### PRODUCTOS-14 · El filtro «Tipo» se pierde al recargar
- **Severidad:** Bajo
- **Tipo:** UX/UI
- **Dónde:** `/pos/products` → «Tipo · Todos»
- **Pasos para reproducir:**
  1. Elige «Servicio» y recarga la página.
- **Qué debería hacer:** conservarlo como la búsqueda, que sí queda en la dirección (`?q=…`) (criterio UX).
- **Qué hace:** la dirección queda `?sort=name:asc` sin el tipo. Al recargar vuelve a «Todos».
- **Evidencia:** `shots/productos/02-tipo-servicio.png`
- **Responsable probable:** Frontend

### PRODUCTOS-15 · Los servicios muestran «0 unidades» de stock en la lista
- **Severidad:** Bajo
- **Tipo:** UX/UI
- **Dónde:** `/pos/products` → columna Stock en filas de tipo Servicio
- **Pasos para reproducir:**
  1. Filtra «Tipo · Servicio».
- **Qué debería hacer:** mostrar «—» o nada, porque «Un servicio no lleva inventario» (texto de la propia ficha).
- **Qué hace:** «Baño y Corte Higiénico (Perro Mediano)», «Consulta Veterinaria General» y «Paseo de Perros (1 hora)» dicen «0 unidades».
- **Evidencia:** `shots/productos/02-tipo-servicio.png`
- **Responsable probable:** Frontend

### PRODUCTOS-16 · Sin costo, la tabla de precios dice «100 %» de margen y el resumen dice «—»
- **Severidad:** Bajo
- **Tipo:** UX/UI
- **Dónde:** Ficha → Presentaciones → «Precios de venta» y el resumen
- **Pasos para reproducir:**
  1. Abre un producto sin costo (Audit Producto 4, PUBLICO $120.00).
- **Qué debería hacer:** el mismo criterio en los dos lugares. Sin costo no se conoce el margen.
- **Qué hace:** la tabla muestra «100 %» en verde y «$120.00 por Unidad». El resumen dice «Costo $0.00 · Margen —».
- **Evidencia:** `shots/productos/41-margin-100.png`
- **Responsable probable:** Frontend

### PRODUCTOS-17 · Textos: «Quedan 1 unidad», «SAT Key» y la paginación en inglés para lectores de pantalla
- **Severidad:** Bajo
- **Tipo:** UX/UI
- **Dónde:** `/pos/products` en 390 px (tarjetas); alta rápida; paginación de la lista
- **Pasos para reproducir:**
  1. Abre la lista en el celular y mira «Acondicionador de Agua 250 ml».
  2. Abre «Nuevo producto» desde la lista.
  3. Revisa los nombres de los botones de paginación.
- **Qué debería hacer:** «Queda 1 unidad»; «Clave SAT», como en el editor completo; botones «Primera página», «Página 2», etc. (criterio UX).
- **Qué hace:** «Quedan 1 unidad»; la etiqueta dice «SAT Key»; los botones se anuncian como «First Page», «Previous Page», «Page 2», «Next Page», «Last Page».
- **Evidencia:** `shots/productos/03-list-390.png`, `shots/productos/04-new-entry.png`
- **Responsable probable:** Frontend

### PRODUCTOS-18 · Visor de fotos: ofrece «Marcar como principal» en la que ya es principal y no deja pasar a la siguiente
- **Severidad:** Bajo
- **Tipo:** UX/UI
- **Dónde:** Ficha → Imágenes → «Ver imagen completa»
- **Pasos para reproducir:**
  1. Con 2 fotos, abre la primera (la grande, que es la principal).
- **Qué debería hacer:** indicar «Principal» en lugar del botón, y permitir pasar a la otra foto con flechas (criterio UX).
- **Qué hace:** muestra el botón «Marcar como principal» y la etiqueta «Producto». La flecha derecha del teclado no cambia de foto y no hay botones de anterior/siguiente.
- **Evidencia:** `shots/productos/19-lightbox.png`, `shots/productos/19-photo-menu.png`
- **Responsable probable:** Frontend

### PRODUCTOS-19 · Las listas de precios cambian de orden entre crear y editar
- **Severidad:** Bajo
- **Tipo:** UX/UI
- **Dónde:** `/pos/products/new` → «Listas de precios» vs ficha → «Precios de venta»
- **Pasos para reproducir:**
  1. Compara las dos tablas.
- **Qué debería hacer:** el mismo orden en las dos, con PUBLICO primero (criterio UX).
- **Qué hace:** al crear: PUBLICO, Empleados, Mayoreo, Veterinarias. Al editar: Empleados, Mayoreo, PUBLICO, Veterinarias. Al editar, las listas sin precio aparecen con «0.00».
- **Evidencia:** `shots/productos/39-new-390-prices.png`, `shots/productos/18-img-uploaded.png`
- **Responsable probable:** Frontend

### PRODUCTOS-20 · Marcas y categorías repetidas en las listas
- **Severidad:** Bajo
- **Tipo:** Datos
- **Dónde:** Editor → «Marca» y «Categoría»
- **Pasos para reproducir:**
  1. Abre las dos listas.
- **Qué debería hacer:** un solo registro por marca o categoría.
- **Qué hace:** marcas «Kong» y «KONG», «Nupec» y «NUPEC»; categorías «Acuario» y «Acuarios», «Accesorios» y «Accesorios y correas», «Alimentos» junto a «Alimento para perro/gato/peces». Así es fácil clasificar mal y los filtros del catálogo se parten.
- **Evidencia:** `shots/productos/41-brands-dup.png`, `shots/productos/41-categories-dup.png`
- **Responsable probable:** Por definir (limpieza de datos de desarrollo; confirmar si existe en producción)

### PRODUCTOS-21 · Con la ficha publicada, el editor no muestra lo que está publicado
- **Severidad:** Bajo
- **Tipo:** UX/UI
- **Dónde:** `/pos/products/:id/editorial` después de publicar
- **Pasos para reproducir:**
  1. Publica una ficha y vuelve a abrir el editor.
- **Qué debería hacer:** mostrar el título y la descripción publicados en solo lectura (criterio UX).
- **Qué hace:** solo dice «La ficha está publicada · Hay una versión publicada. Para cambiarla, empieza un borrador desde ella.» y ofrece «Empezar desde lo publicado». Para leerla hay que crear un borrador.
- **Evidencia:** `shots/productos/39-editorial-390.png`, `shots/productos/39-editorial-dark.png`
- **Responsable probable:** Frontend

### PRODUCTOS-22 · Después de cobrar, el catálogo de Nueva venta sigue mostrando las existencias de antes
- **Severidad:** Bajo
- **Tipo:** Funcional
- **Dónde:** `/pos/ventas/nueva` → tarjeta del producto
- **Pasos para reproducir:**
  1. Vende 2 piezas de Audit Producto 1 (había 17).
- **Qué debería hacer:** la tarjeta pasa a «15 disponibles» al confirmar el cobro.
- **Qué hace:** detrás de «Cobro confirmado» la tarjeta sigue diciendo «17 disponibles». El kárdex y la lista sí dicen 15.
- **Evidencia:** `shots/productos/16-sale-done.png`
- **Responsable probable:** Frontend (refrescar el catálogo de venta; se comparte con el área ventas)

### PRODUCTOS-23 · El Vendedor ve la clave SAT solo como número
- **Severidad:** Bajo
- **Tipo:** Permisos | UX/UI
- **Dónde:** Ficha → Identidad → «Clave SAT», con rol Vendedor
- **Pasos para reproducir:**
  1. Como Audit Vendedor Productos abre Audit Producto 1.
- **Qué debería hacer:** mostrar «10121600 — Alimento para pájaros y aves de corral», como ve el administrador.
- **Qué hace:** solo «10121600». La consulta del nombre responde 403 (`GET /sat-keys/10121600`).
- **Evidencia:** `shots/productos/34-vendedor-detail.png`
- **Responsable probable:** Backend (permiso de lectura del catálogo SAT) o Frontend (no pedirlo)

## No probado

- **Catálogo con «Mostrar solo productos con ficha publicada» encendido:** no lo encendí porque ocultaría del catálogo público de Centro todos los productos sin ficha publicada. Por eso no pude ver el título y la descripción publicados en la tienda (PRODUCTOS-03).
- **«Despublicar»:** visible en la ficha publicada; no lo usé.
- **Lotes y vencimientos** («Usar lotes y vencimientos»), precios por volumen, «Empaque para envío», agregar o quitar listas de precios en la ficha, fotos por variante, ajustes de stock por variante y el cambio real de Producto a Servicio (solo abrí la confirmación).
- **Selección masiva en la lista:** no existe. Los productos no permiten selección por decisión de diseño (`odd/tasks/products-visual-pilot.md:9`, «selection-disabled Products»).
- **Filtro por animal/categoría en `/pos/products`:** la lista interna solo filtra por «Tipo». El filtro por animal es del catálogo público y lo cubre su área. En el editor de contenido el animal se captura como «Especie» (familia Alimento).
- **Selector tabla/tarjetas en escritorio:** no aparece. En 390 px la lista pasa sola a tarjetas.
- No probé una venta de la variante a $0.00 (PRODUCTOS-01) para no registrar una venta en cero.

## Datos creados

| Tipo | Nombre | Id / referencia | Estado final |
|---|---|---|---|
| Producto | Audit Producto 1 | `44ee9118-4073-45f6-8122-0c816b72eb53`, SKU AUDIT-PROD-1, código 7509990000011 | Activo, 15 piezas, 2 fotos, 3 ajustes (Otro +20, Conteo físico −2, Merma −1), ficha editorial **publicada** (familia «Starter: General», título «Audit Producto 1 · Croqueta de prueba») |
| Producto | Audit Producto 2 | `df6f8cde-f8ff-4ef2-bea8-f939134826ca`, SKU AUDIT-PROD-2 | Activo, 11 piezas (no se pudo eliminar, PRODUCTOS-08) |
| Producto | Audit Producto 3 | `307d3e3c-df9d-4dae-b082-e8388b01c49e`, SKU AUDIT-PROD-3 | **Eliminado** desde la lista |
| Producto | Audit Producto 4 | `879424f7-82e9-4949-9deb-c36cf4b8d761`; variantes Chico (AUDIT-PROD-4-CH, sin precio) y Grande (AUDIT-PROD-4-GR, `41958cbf-84eb-4ce4-b56a-aa49e09b6f26`, $150) | Activo, 8 piezas, borrador editorial con título de espacios |
| Usuario | Audit Gerente Productos | nocheblanca92+audit-productos-1@gmail.com, rol Manager | Activo |
| Usuario | Audit Vendedor Productos | nocheblanca92+audit-productos-2@gmail.com, rol Vendedor | Activo |
| Venta | A-202612-000018 | 2 × Audit Producto 1, $399.80, efectivo «Sin caja», por Audit Gerente Productos | Pagada |
| Venta | A-202612-000023 | 1 × Audit Producto 2, $50.00, efectivo «Sin caja», por Audit Gerente Productos | Pagada |

Nota: en una corrida agregué «Audit Producto 1» por error a la pestaña de venta del Super Admin «Audit Cliente Envios 1» (borrador del área envíos, compartido porque los borradores son por usuario). Lo quité en menos de un minuto y la pestaña quedó «vacía», con su cliente.

Contraseñas de los usuarios: solo en `/tmp/houndfe-audit/productos/users.json`.
