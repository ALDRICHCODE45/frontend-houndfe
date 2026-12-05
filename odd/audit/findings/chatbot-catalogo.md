# Auditoría · Chatbot (pantallas del sistema) y Catálogo en línea

- **Área:** `chatbot-catalogo`
- **Fecha:** 2026-12-05 (sábado; hora de CDMX en la app)
- **Entorno:** build preview http://localhost:4173 (modo development) contra la API :3003, base dev con datos desechables.
- **Pantallas cubiertas:**
  - `/chatbot/solicitudes` «Solicitudes»: pestañas Abiertas, Agendadas, Resueltas · 7 días, Canceladas · 7 días e Historial; filtros rápidos Mías, Sin responsable, Vencidas y Ventana por cerrar; filtro Tipo; buscador; leyenda del semáforo; estados vacíos; 390 px; oscuro.
  - `/chatbot/solicitudes/:id` (10 solicitudes de 8 tipos: Reposición, Caducidad, Zona de entrega, Comprobante, Pregunta del bot, Hablar con una persona agendada / por reagendar, resuelta, cancelada y fusionada): tarjeta de cliente, «Qué necesita el cliente», datos por tipo, conversación (texto, opciones, imagen, ubicación, archivo perdido), otras solicitudes, «Avisos al cliente», «Historial de la solicitud», «Tiempo límite» y «Qué hacer». Solo lectura: no se pulsó ningún botón de «Qué hacer».
  - `/sistema/atencion-chatbot` «Atención del chatbot»: las 5 pestañas (Horario, Fechas cerradas, Plazos, Ventana y plantilla, Agendadas), resumen, validaciones, guardar y restaurar en Sucursal Centro, vista de solo lectura, 390 px y oscuro.
  - Redirección `/pos/decisiones-pendientes` → `/chatbot/solicitudes` (con y sin permiso).
  - Tienda pública sin sesión: `/catalogo`, `/catalogo/centro`, `/catalogo/norte`, `/catalogo/sur`, `/catalogo/no-existe`, `/catalogo/centro/p/:id` (6 productos: con fotos, con variantes, agotado, pocas piezas, precio oculto por receta, pecera), búsqueda, paginación, categorías, orden, lista de precios, menú «Categorías», selector de sucursal, «Compartir», «Ampliar imagen», enlaces de WhatsApp, pie de página, títulos de página, 390 px, productos apagados y sucursales sin catálogo.
- **Usuarios usados:** Super Admin (credencial del brief); «Audit Lector Chatbot» (solo `read:ChatbotRequest`); «Audit Lector Atencion Chatbot» (solo `read:ChatbotSettings`); visitante anónimo para la tienda.
- **Red de seguridad de WhatsApp:** cada script del chatbot bloquea en el navegador cualquier petición que no sea de lectura a solicitudes, conversación, archivos, pedidos por reposición y «Aplicar a todas». Al final de cada corrida se comprobó que no se bloqueó nada (`BLOCKED []`): no se intentó ninguna acción.
- **Scripts:** `odd/audit/scripts/chatbot-catalogo/`. **Capturas:** `odd/audit/shots/chatbot-catalogo/`.

## Resumen

| Severidad | Cantidad |
|---|---|
| Crítico | 0 |
| Alto | 2 |
| Medio | 5 |
| Bajo | 12 |
| **Total** | **19** |

**Lo que funciona bien**

- **Bandeja:** los contadores de pestañas y filtros coinciden con el servidor (18 abiertas, 6 agendadas, 2 resueltas, 0 canceladas; 18 vencidas, 18 sin responsable, 0 «Ventana por cerrar»). Agrupa por cliente, la búsqueda por folio, nombre o teléfono (con o sin «+52») funciona, y el filtro y la búsqueda se guardan en la dirección y sobreviven a recargar. Los estados vacíos explican qué falta y tienen «Quitar filtros». En 390 px pasa a tarjetas sin desbordes y el modo oscuro se ve bien.
- **Detalle:** carga en ~0.3 s. Cada tipo muestra sus datos (producto y existencias, CP con «Esto resolverá 1 solicitud de 1 cliente», comprobante con «Abrir original» y «Ver venta»). Las cerradas dicen quién y cuándo, «Fusionada en S-000003» enlaza la otra solicitud, y una agendada por reagendar explica el motivo («Se cerró ese día o cambió el horario… Nadie avisó al cliente»). En la conversación las imágenes cargan al verse y un archivo perdido dice «No encontramos este archivo» con «Reintentar».
- **Permisos:** con solo `read:ChatbotRequest` el menú muestra solo «Chatbot». El teléfono sale enmascarado («55 **** 4444»), la conversación no aparece (y la API responde 403) y todos los botones de «Qué hacer» quedan desactivados con «No tienes permiso para hacerlo». «Atención del chatbot» da 403. Con solo `read:ChatbotSettings` se ve «Solo lectura» con el horario en texto, y Solicitudes y la redirección vieja dan 403.
- **Atención del chatbot:** las pestañas cumplen el rediseño (`odd/tasks/chatbot-settings-tabs.md:8`): punto «Modificado» por pestaña, al guardar con errores cuentan los campos por corregir (1 · 2 · 4 · 3 = «10 campos por corregir») y saltan a la primera pestaña con error. El campo de hora muestra el anillo de foco y el segmento activo resaltado (S2, `:9`). Ya no aparece «Aún sin efecto» (S3), y las validaciones tienen texto claro («El cierre (19:00) debe ser después de la apertura (20:00).», «Resolver no puede ser antes que atender (5 h).», «Entre 30 y 600 segundos.»). Guardar crea la versión 11 con el aviso «Cambios guardados · Versión 11. Las solicitudes abiertas se recalculan.», el resumen muestra la próxima fecha cerrada, y al restaurar el servidor quedó igual al original.
- **Tienda:** muy rápida (primer producto en ~0.2 s, también en 390 px). La paginación es correcta («Mostrando 81–92 de 92», «Siguiente» desactivado en la última) y una página fuera de rango o inválida ofrece «Ir a la última página disponible» o «Restablecer página». El orden por precio es correcto ($18 → $129), las categorías y «Ver más (2)» filtran y se combinan con la búsqueda, y la lista de precios cambia de verdad (Mayoreo: 12 productos). Los productos con «Incluir en catálogo en línea» apagado no aparecen y su enlace directo dice «Este producto ya no está disponible». Norte y Sur dicen «Esta sucursal aún no publica su catálogo» y ofrecen Centro. «Compartir» copia el enlace con «Enlace copiado», «Ampliar imagen» abre la vista grande y Escape devuelve el foco. En 390 px los filtros abren un panel con «Ver 92 productos».

## Hallazgos

### CHATBOT-CATALOGO-01 · En la tienda, buscar con dos palabras no encuentra nada
- **Severidad**: Alto
- **Tipo**: Funcional
- **Dónde**: `/catalogo/centro` → buscador «Buscar productos o marcas»
- **Pasos para reproducir**:
  1. Abrir `/catalogo/centro` sin sesión.
  2. Buscar «croqueta» → «Mostrando 1–20 de 21 productos».
  3. Buscar «croqueta perro» o «croquetas perro adulto».
- **Qué debería hacer**: encontrar los productos que contienen esas palabras, aunque no estén juntas («Croqueta Royal Canin Gastrointestinal para perro 2 kg», «Croqueta Eukanuba Raza Grande Adulto 15 kg»). La búsqueda pública busca en nombre, marca y variantes (`odd/tasks/public-catalog-search-pagination.md:14`). Un cliente escribe frases, no la palabra exacta (criterio UX).
- **Qué hace**: «No encontramos «croqueta perro»» y «No encontramos «croquetas perro adulto»». Solo funciona una palabra o una frase que aparezca tal cual en el nombre. Además «CROQUETAS» da 3 resultados y «croqueta» 21, porque el plural no encuentra el singular. El cliente cree que la tienda no vende croquetas para perro.
- **Evidencia**: `shots/chatbot-catalogo/cat-38-search-twowords.png`, `shots/chatbot-catalogo/cat-38-search-multiword.png`, `shots/chatbot-catalogo/cat-32-search-empty.png`
- **Responsable probable**: Backend (la búsqueda la hace el servidor; el FE envía `q` tal cual). Es el mismo patrón de frase exacta de PRODUCTOS-11 en el sistema interno.

### CHATBOT-CATALOGO-02 · «Pedir por WhatsApp» no aparece en la tienda y no hay dónde capturar el número
- **Severidad**: Alto
- **Tipo**: Funcional
- **Dónde**: tienda `/catalogo/centro` y `/catalogo/centro/p/:id` (tarjetas, detalle, barra fija en celular, pie «Pedidos y dudas por WhatsApp»); sistema: Sucursales y «Catálogo online»
- **Pasos para reproducir**:
  1. Abrir `/catalogo/centro` y cualquier producto. No hay ningún botón de WhatsApp.
  2. En el sistema, buscar dónde se captura el WhatsApp de la sucursal (Admin › Sucursales, Sistema › Catálogo online). No existe el campo.
  3. Comprobación segura (solo en mi navegador, sin cambiar datos): reescribí la respuesta pública de la sucursal con un número falso. Con eso aparecen «Pedir por WhatsApp» y «Preguntar por WhatsApp».
- **Qué debería hacer**: mostrar «Pedir por WhatsApp» / «Preguntar» en tarjeta y detalle, más la barra fija en celular, cuando la sucursal tiene número (`odd/tasks/public-catalog-v0-design.md:10`), y que alguien del negocio pueda capturar o cambiar ese número desde el sistema.
- **Qué hace**: la sucursal publicada no tiene número (`whatsappNumber: null`) y ninguna pantalla lo pide, así que la tienda no tiene ninguna forma de pedir. Con el número inyectado, el enlace es correcto: `https://wa.me/525500000000?text=Hola, quiero Audit Producto 1 · Sucursal Centro` + salto de línea + enlace del producto. En una variante sale «Hola, quiero Audit Producto 4 Grande · …» y en un agotado «Hola, ¿cuándo vuelve Toallitas Húmedas para Mascotas 80 piezas? · Sucursal Centro». El pie dice «Hola, tengo una duda sobre el catálogo de Sucursal Centro» y el enlace abre en otra pestaña. No se pulsó ningún enlace.
- **Evidencia**: `shots/chatbot-catalogo/cat-33-detail-audit1.png` (sin botón), `shots/chatbot-catalogo/cat-37-wa-cards.png` y `shots/chatbot-catalogo/cat-37-wa-detail-44ee9118.png` (con número inyectado)
- **Responsable probable**: Por definir (Backend guarda el número; Frontend necesita el campo en Sucursales o Catálogo online). El dueño decide dónde se captura.

### CHATBOT-CATALOGO-03 · Todas las páginas de la tienda se llaman «HoundFe» y no tienen descripción
- **Severidad**: Medio
- **Tipo**: UX/UI
- **Dónde**: `/catalogo`, `/catalogo/centro`, `/catalogo/centro/p/:id`, `/catalogo/norte`
- **Pasos para reproducir**:
  1. Abrir la tienda y varios productos.
  2. Mirar el título de la pestaña del navegador.
- **Qué debería hacer**: un título por página, por ejemplo «Croqueta Pro Plan Gato Esterilizado 3 kg · Sucursal Centro», y una descripción. Sirve para buscadores, pestañas e historial (criterio UX/SEO básico de una tienda en línea).
- **Qué hace**: siempre «HoundFe», sin `meta description` ni `og:title`. El enlace de «Compartir» pasa por el servidor (`/share/...`) y quizá tenga sus propias etiquetas, pero la página que ve el cliente y la que indexa un buscador no las tiene.
- **Evidencia**: `shots/chatbot-catalogo/cat-31-branch-fold.png`, `shots/chatbot-catalogo/cat-33-detail-audit1.png` (salida del script 38: `TITLE /catalogo/centro → HoundFe | description: null | og:title: null`)
- **Responsable probable**: Frontend

### CHATBOT-CATALOGO-04 · Seis productos con variantes marcados «Incluir en catálogo en línea» no salen en la tienda y nada avisa
- **Severidad**: Medio
- **Tipo**: Datos
- **Dónde**: tienda `/catalogo/centro` y ficha del producto en el sistema
- **Pasos para reproducir**:
  1. En el sistema, «Arnés Acolchado para Paseo» tiene «Incluir en catálogo en línea» encendido, 23 piezas en 3 variantes y precio $389.00.
  2. En la tienda, buscar «Arnés Acolchado» o «Kit de pecera».
- **Qué debería hacer**: si el producto no puede salir (por ejemplo, porque sus variantes no tienen precio propio), la ficha en el sistema lo dice. Si puede, sale en la tienda (criterio UX; mismo origen probable que PRODUCTOS-01).
- **Qué hace**: «No encontramos «Arnés Acolchado»». Faltan 6 productos con variantes y existencias: Arnés Acolchado para Paseo, Collar Ajustable de Nailon, Collar ajustable, Suéter tejido para perro (variantes ocultas), Kit de pecera de vidrio 20 L e Impermeable para Perro Talla M. El servidor da 404 en su detalle público. Otros 8 que faltan sí tienen razón visible (servicios o precio $0).
- **Evidencia**: `shots/chatbot-catalogo/cat-38-search-missing-arnes.png`, `shots/chatbot-catalogo/cat-38-search-missing-kit.png` (salida de los scripts 35 y 36)
- **Responsable probable**: Por definir (regla del Backend sobre variantes sin precio; aviso en la ficha del sistema en Frontend). Relacionado con PRODUCTOS-01; aquí desaparece el producto completo.

### CHATBOT-CATALOGO-05 · «Atención del chatbot»: salir con cambios sin guardar los pierde sin avisar
- **Severidad**: Medio
- **Tipo**: UX/UI
- **Dónde**: `/sistema/atencion-chatbot`, cualquier pestaña
- **Pasos para reproducir**:
  1. Cambiar «Atender en» de Reposición o una hora (la barra dice «2 cambios sin guardar»).
  2. Pulsar «Resumen» en el menú lateral.
- **Qué debería hacer**: preguntar «Tienes cambios sin guardar, ¿salir de todos modos?». La pantalla tiene una barra de guardado precisamente porque nada se aplica solo (criterio UX; mismo patrón que ADMIN-SISTEMA-10 en Notificaciones y Catálogo online).
- **Qué hace**: va al Resumen sin preguntar y los cambios se pierden.
- **Evidencia**: `shots/chatbot-catalogo/cb-12-claim-gt-resolve.png` (cambios pendientes), `shots/chatbot-catalogo/cb-12-leave-guard.png` (después de salir, sin diálogo)
- **Responsable probable**: Frontend

### CHATBOT-CATALOGO-06 · Plazos: en celular no se sabe qué campo es «Atender» y cuál «Resolver», y la ayuda confunde
- **Severidad**: Medio
- **Tipo**: UX/UI
- **Dónde**: `/sistema/atencion-chatbot?tab=plazos`
- **Pasos para reproducir**:
  1. Abrir la pestaña Plazos en 390 px.
  2. En escritorio, escribir 0 en «Atender en» de Reposición con la unidad «h».
- **Qué debería hacer**: cada campo dice qué mide («Atender en», «Resolver en») también en celular, y la ayuda repite el valor con su unidad (criterio UX).
- **Qué hace**: en 390 px se ocultan los títulos de columna. Cada tipo muestra dos campos, «1 h» y «4 h», ambos con la ayuda «… h de atención», sin decir cuál es cuál. En escritorio, «0» con la unidad «h» muestra «0 min de atención» encima del error «Usa un número entre 1 min y 168 h.».
- **Evidencia**: `shots/chatbot-catalogo/cb-14-light-390-settings-plazos.png`, `shots/chatbot-catalogo/cb-11-plazos-invalid.png`
- **Responsable probable**: Frontend

### CHATBOT-CATALOGO-07 · Historial sin buscador, y el buscador de la bandeja exige el folio completo
- **Severidad**: Medio
- **Tipo**: UX/UI
- **Dónde**: `/chatbot/solicitudes?tab=history` y buscador «Folio o nombre del cliente»
- **Pasos para reproducir**:
  1. Abrir «Historial».
  2. En «Abiertas», buscar «000016» (sin «S-»).
- **Qué debería hacer**: poder encontrar una solicitud vieja por folio o cliente (el historial es donde terminan todas a los 7 días, `odd/tasks/chatbot-requests-inbox.md:7`), y aceptar el número de folio sin el prefijo (criterio UX).
- **Qué hace**: Historial solo tiene «Tipo · Todos», sin buscador; con muchas solicitudes habrá que recorrer la lista. En Abiertas, «000016» dice «Sin resultados para «000016»», mientras que «S-000016» y «s-000016» sí la encuentran.
- **Evidencia**: `shots/chatbot-catalogo/cb-02-tab-historial.png`, `shots/chatbot-catalogo/cb-06-search-empty.png`
- **Responsable probable**: Frontend (buscador en Historial) y Backend (búsqueda parcial de folio)

### CHATBOT-CATALOGO-08 · Fechas cerradas: al hacer clic en la fecha, lo que se teclea se pierde; acepta fechas pasadas y repetidas sin aviso
- **Severidad**: Bajo
- **Tipo**: UX/UI
- **Dónde**: `/sistema/atencion-chatbot?tab=fechas` → «Nueva fecha cerrada» → «Agregar fecha»
- **Pasos para reproducir**:
  1. Hacer clic en «dd» y teclear 24122026.
  2. Pulsar «Agregar fecha».
  3. Agregar 01/11/2026 (pasada) y otra vez 24/12/2026.
- **Qué debería hacer**: escribir en el campo donde se hizo clic; no aceptar una fecha pasada nueva, o al menos avisar; avisar «Esa fecha ya está en la lista» (criterio UX).
- **Qué hace**: el clic abre el calendario y se lleva el foco («Año anterior»), así que lo tecleado no entra y «Agregar fecha» dice «Elige una fecha.». Con el calendario sí funciona. La fecha pasada se agrega marcada «Pasada · hace 34 días» con «Quitar 1 pasada». La repetida no hace nada y no dice nada. Un 31/02 se convierte solo en 28 feb.
- **Evidencia**: `shots/chatbot-catalogo/cb-12-date-click-popover.png`, `shots/chatbot-catalogo/cb-12-dates-dup.png`, `shots/chatbot-catalogo/cb-12-dates-list.png`
- **Responsable probable**: Frontend

### CHATBOT-CATALOGO-09 · Las horas salen en dos formatos en la misma pantalla
- **Severidad**: Bajo
- **Tipo**: UX/UI
- **Dónde**: `/sistema/atencion-chatbot` → Horario (edición y solo lectura)
- **Pasos para reproducir**:
  1. Como admin, el editor muestra «9 : 00 AM a 7 : 00 PM».
  2. Poner un cierre antes de la apertura: «El cierre (19:00) debe ser después de la apertura (20:00).»
  3. Como «Audit Lector Atencion Chatbot» se ve «09:00 – 19:00».
- **Qué debería hacer**: un solo formato en editor, errores, resumen y solo lectura (criterio de consistencia).
- **Qué hace**: el editor usa 12 h con AM/PM y el error, el resumen («Hoy cierra a las 19:00») y la vista de solo lectura usan 24 h.
- **Evidencia**: `shots/chatbot-catalogo/cb-11-save-errors.png`, `shots/chatbot-catalogo/cb-22-lectorcfg-settings.png`
- **Responsable probable**: Frontend

### CHATBOT-CATALOGO-10 · Los avisos de permiso nombran permisos que no existen con ese nombre en el editor de roles
- **Severidad**: Bajo
- **Tipo**: Permisos
- **Dónde**: detalle de solicitud (usuario sin teléfono completo) y «Atención del chatbot» (usuario de solo lectura)
- **Pasos para reproducir**:
  1. Entrar como «Audit Lector Chatbot» y abrir una solicitud: «El teléfono completo requiere el permiso «Ver teléfono completo».»
  2. Entrar como «Audit Lector Atencion Chatbot»: «Pide el permiso «Cambiar ajustes del chatbot» a quien administra tu rol.»
  3. Abrir Admin › Roles › «Asignar permisos».
- **Qué debería hacer**: usar el mismo nombre que verá el administrador al asignar el permiso (criterio UX).
- **Qué hace**: en el editor los grupos se llaman «Teléfono completo del cliente» y «Configuración del chatbot» (permiso «Editar configuración del chatbot»). Quien pide el permiso y quien lo da no hablan del mismo nombre.
- **Evidencia**: `shots/chatbot-catalogo/cb-22-lector-detail-S-000005.png`, `shots/chatbot-catalogo/cb-22-lectorcfg-settings.png`, `shots/chatbot-catalogo/cb-20-perm-dialog.png`
- **Responsable probable**: Frontend

### CHATBOT-CATALOGO-11 · Textos técnicos o poco claros en las pantallas del chatbot
- **Severidad**: Bajo
- **Tipo**: UX/UI
- **Dónde**: varias
- **Pasos para reproducir**: abrir cada pantalla citada.
- **Qué debería hacer**: frases que entienda un encargado de tienda (criterio UX, copy).
- **Qué hace**:
  - «Ventana y plantilla» → «Idioma de la plantilla: … es o es_MX, en minúsculas y con el país en mayúsculas» y «Plantilla de WhatsApp: Minúsculas, números y _».
  - Detalle S-000022: «Plantilla de pago al iniciar» (parece que se cobra al cliente; quiere decir que al negocio le cuesta escribirle).
  - Bandeja: «Sin resultados para «estos filtros»» (las comillas encierran un texto genérico, no lo que se buscó).
  - Detalle: «Versión 1» al pie de «Qué hacer», sin explicación.
- **Evidencia**: `shots/chatbot-catalogo/cb-10-settings-tab4.png`, `shots/chatbot-catalogo/cb-04-detail-S-000022.png`, `shots/chatbot-catalogo/cb-02-chip-mías.png`, `shots/chatbot-catalogo/cb-05-detail-actions.png`
- **Responsable probable**: Frontend

### CHATBOT-CATALOGO-12 · Bandeja: «Estado» y «Tiempo» dicen lo mismo («Vencida» dos veces)
- **Severidad**: Bajo
- **Tipo**: UX/UI
- **Dónde**: `/chatbot/solicitudes`, columnas Estado y Tiempo
- **Pasos para reproducir**: abrir Abiertas.
- **Qué debería hacer**: Estado dice en qué va la solicitud (Nueva / En atención por X) y Tiempo dice el semáforo (`odd/tasks/chatbot-requests-inbox.md:7`).
- **Qué hace**: cada fila dice «Vencida» en Estado y «Vencida · Sigue abierta» en Tiempo. Que nadie la ha tomado («Nueva») solo se deduce del encabezado «18 nuevas».
- **Evidencia**: `shots/chatbot-catalogo/cb-01-inbox.png`
- **Responsable probable**: Por definir (el servidor manda `displayStatus: EXPIRED`; el FE podría mostrar `status: NEW` en Estado)

### CHATBOT-CATALOGO-13 · En «Agendadas», los filtros rápidos cuentan todas las abiertas
- **Severidad**: Bajo
- **Tipo**: UX/UI
- **Dónde**: `/chatbot/solicitudes?tab=scheduled`
- **Pasos para reproducir**: abrir «Agendadas» (6 filas).
- **Qué debería hacer**: los números de los filtros corresponden a la pestaña visible, o no se muestran ahí (criterio UX).
- **Qué hace**: «Sin responsable 18» y «Vencidas 18» con solo 6 filas en la pestaña.
- **Evidencia**: `shots/chatbot-catalogo/cb-02-tab-agendadas.png`
- **Responsable probable**: Frontend

### CHATBOT-CATALOGO-14 · «Historial de la solicitud»: eventos del mismo minuto en orden ilógico y fecha de creación distinta
- **Severidad**: Bajo
- **Tipo**: Datos
- **Dónde**: `/chatbot/solicitudes/:id` de S-000008, S-000009, S-000016 y S-000017
- **Pasos para reproducir**: abrir S-000008 y bajar a «Historial de la solicitud».
- **Qué debería hacer**: de lo más reciente a lo más viejo: Venció → Cerca de vencer → Pasó la mitad del tiempo → Solicitud creada, con la misma fecha de creación que el encabezado (criterio UX).
- **Qué hace**: «Pasó la mitad del tiempo», «Venció», «Cerca de vencer», «Solicitud creada», todos «Sistema · jue 12 nov 18:07», mientras el encabezado dice «Creada mar 3 nov 7:39». Parecen datos de prueba cargados después; con eventos del mismo minuto el orden queda al azar.
- **Evidencia**: `shots/chatbot-catalogo/cb-04-detail-S-000008.png`, `shots/chatbot-catalogo/cb-04-detail-S-000009.png`
- **Responsable probable**: Por definir (Backend: orden estable y fechas de eventos; puede ser solo dato de semilla)

### CHATBOT-CATALOGO-15 · Detalle de solicitud: dos migas de pan, y la de arriba no dice el folio
- **Severidad**: Bajo
- **Tipo**: UX/UI
- **Dónde**: `/chatbot/solicitudes/:id`
- **Pasos para reproducir**: abrir cualquier solicitud.
- **Qué debería hacer**: una sola ruta de navegación con el folio (criterio de consistencia con el resto del sistema).
- **Qué hace**: la barra superior dice «Chatbot › Solicitudes» y debajo se repite «Chatbot / Solicitudes / S-000005».
- **Evidencia**: `shots/chatbot-catalogo/cb-04-detail-S-000005.png`
- **Responsable probable**: Frontend

### CHATBOT-CATALOGO-16 · Al abrir una solicitud se pide la solicitud 2 veces y la conversación 3
- **Severidad**: Bajo
- **Tipo**: Funcional
- **Dónde**: `/chatbot/solicitudes/:id`
- **Pasos para reproducir**: abrir una solicitud y mirar las llamadas a la API.
- **Qué debería hacer**: una lectura de cada cosa al abrir (criterio de rendimiento).
- **Qué hace**: en ~2 s, `GET /chatbot-requests/<id>` sale 2 veces y `GET …/conversation?limit=50` 3 veces, en todas las solicitudes abiertas (registro del script 04). Ahora no se nota porque carga rápido, pero multiplica la carga con muchos usuarios.
- **Evidencia**: `shots/chatbot-catalogo/cb-04-detail-S-000008.png` (el registro de red está en la salida de `04-details.mjs`)
- **Responsable probable**: Frontend

### CHATBOT-CATALOGO-17 · La tienda muestra al cliente el nombre interno de la lista: «Precios: PUBLICO»
- **Severidad**: Bajo
- **Tipo**: UX/UI
- **Dónde**: encabezado de `/catalogo/centro` → «Precios: PUBLICO» / «Mayoreo»
- **Pasos para reproducir**: abrir la tienda.
- **Qué debería hacer**: un nombre para clientes («Precio normal», «Mayoreo») (criterio UX).
- **Qué hace**: «Precios: PUBLICO», en mayúsculas y sin acento, que es el nombre interno de la lista. Junto a «Mayoreo» se ve descuidado.
- **Evidencia**: `shots/chatbot-catalogo/cat-31-branch-fold.png`, `shots/chatbot-catalogo/cat-32-price-menu.png`
- **Responsable probable**: Por definir (renombrar la lista en el sistema o dar un nombre público a cada lista)

### CHATBOT-CATALOGO-18 · Una sucursal que no existe dice «aún no publica su catálogo»
- **Severidad**: Bajo
- **Tipo**: UX/UI
- **Dónde**: `/catalogo/no-existe`
- **Pasos para reproducir**: abrir `/catalogo/no-existe`.
- **Qué debería hacer**: «No encontramos esa sucursal» y la lista de sucursales (criterio UX).
- **Qué hace**: «Esta sucursal aún no publica su catálogo», igual que Norte y Sur, que sí existen. Da a entender que habrá catálogo.
- **Evidencia**: `shots/chatbot-catalogo/cat-37-branch-no-existe.png`
- **Responsable probable**: Frontend

### CHATBOT-CATALOGO-19 · Pie de la tienda en 390 px: el icono de ubicación queda solo en su renglón
- **Severidad**: Bajo
- **Tipo**: UX/UI
- **Dónde**: pie de `/catalogo/centro/p/:id` en 390 px
- **Pasos para reproducir**: abrir un producto en 390 px y bajar al pie.
- **Qué debería hacer**: icono y dirección en la misma línea, como en el bloque de sucursal del detalle.
- **Qué hace**: el icono de ubicación queda en un renglón vacío y la dirección empieza en el siguiente.
- **Evidencia**: `shots/chatbot-catalogo/cat-37-390-detail.png`
- **Responsable probable**: Frontend

## No probado

- **No probado (envía WhatsApp; lo prueba el owner):** «Atender», «Atender de nuevo», «Responder…», «Resolver…» / «Resolver sin tomarla…», «Cancelar solicitud…» (puede mandar «Mensaje para el cliente»), «Reagendar…», «Enviar plantilla», el chat en vivo («Enviar», archivos, audio, terminar) y aprobar o rechazar comprobantes y zonas. Se abrieron y leyeron, sin pulsarlos.
- **Liberar o reasignar solicitudes:** no se ofrecen en estas solicitudes (ninguna estaba tomada). No se intentó.
- **Semáforo verde, amarillo y en pausa («se reanuda…»), filas «Agendada · mar 10:30» y «Ventana por cerrar» con resultados:** todas las solicitudes abiertas de la base dev están vencidas desde hace 12 a 32 días y ninguna agendada es futura. Solo se pudo ver «Vencida» y la leyenda. Crear solicitudes nuevas exige mensajes del bot.
- **Avisos en tiempo real, campana y sonido de solicitudes nuevas:** requieren que el bot cree solicitudes.
- **«Aplicar a todas mis sucursales»:** no se pulsó porque cambiaría la configuración de Norte y Sur. La red de seguridad lo bloquearía.
- **Cambiar horario, plazos o agendadas y guardarlos:** solo se validaron sin guardar. Guardarlos recalcula los plazos de las solicitudes abiertas y puede marcar agendadas «por reagendar»; eso es terreno del owner. Sí se guardó y restauró un cambio sin efecto para clientes (aviso de ventana 2 h → 3 h y una fecha cerrada futura).
- **Que el bot use el horario y las fechas cerradas en su mensaje de «fuera de horario»:** es del bot (`odd/tasks/chatbot-settings-tabs.md:11`, L4) y no está desplegado.
- **Filtros por animal en la tienda:** la sucursal no publica atributos (la respuesta no trae `facets.attributes`) y «Mostrar solo productos con ficha publicada» está apagado. Encenderlo ocultaría casi todo el catálogo (igual que en PRODUCTOS, «No probado»).
- **Abrir los enlaces de WhatsApp:** solo se revisaron el enlace y el texto con un número falso inyectado en mi navegador. No se abrió ningún `wa.me`.
- **Pedidos por reposición (`/pos/pedidos-reposicion`):** cancelar uno avisa al cliente por el bot. No se tocó.

## Datos creados

| Tipo | Nombre | Detalle | Estado final |
|---|---|---|---|
| Rol | Audit Rol Lector Chatbot | Solo `chatbotrequest:read` («Ver solicitudes del chatbot»), Sucursal Centro | Activo |
| Rol | Audit Rol Lector Atencion Chatbot | Solo `chatbotsettings:read` («Ver configuración del chatbot»), Sucursal Centro | Activo |
| Usuario | Audit Lector Chatbot | nocheblanca92+audit-chatbot-1@gmail.com, rol «Audit Rol Lector Chatbot» | Activo |
| Usuario | Audit Lector Atencion Chatbot | nocheblanca92+audit-chatbot-2@gmail.com, rol «Audit Rol Lector Atencion Chatbot» | Activo |
| Ajuste (restaurado) | Atención del chatbot · Sucursal Centro | v10 original → v11 («Avisar antes…» 2 h → 3 h y fecha cerrada 24 dic 2026 «Audit Navidad») → v12 restaurada | Igual al original salvo versión 12 y «Guardado por Super Admin · 5 dic 2026, 10:21» (antes «Manager Centro · 13 nov 2026»). Copia original en `/tmp/houndfe-audit/chatbot-catalogo/settings-before-13.json` |

Las contraseñas de los usuarios están solo en `/tmp/houndfe-audit/chatbot-catalogo/users.json`. No se creó, tomó, resolvió ni canceló ninguna solicitud del chatbot.
