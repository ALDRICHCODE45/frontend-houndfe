# Auditoría · Administración y ajustes del sistema (`admin-sistema`)

- **Área**: gestión de usuarios, CRUD de roles (solo lo que no cubre `roles.md`), sucursales y miembros, datos bancarios, métodos de cobro, notificaciones por correo, catálogo en línea y ajustes del punto de venta.
- **Pantallas cubiertas**: `/admin/users` (lista, búsqueda, «Crear usuario», «Editar» con varios roles, «Eliminar…», «Ver reporte de ventas»), `/admin/roles` (crear, renombrar y eliminar), `/admin/tenants` (crear, editar, «Desactivar…»), `/admin/tenants/:tenantId/members` (agregar, «Editar rol», «Eliminar miembro…»), selector de sucursal y `/select-tenant`, `/admin/payment-details`, `/admin/payment-methods`, ventana «Cobrar venta» de `/pos/ventas/nueva`, `/sistema/configuracion/notificaciones`, `/system/catalog-settings` + `/catalogo/centro`, `/sistema/punto-de-venta` + «Cambiar precio» y «Autorización de gerente» en la venta.
- **Usuarios usados**: Super Admin (admin del entorno) y los creados aquí: **Audit Admin Cajero** (`nocheblanca92+audit-admin-1@gmail.com`, rol Cashier, para la venta), **Audit Admin Edicion Dos** (pruebas de edición) y **Audit Admin Borrar** (prueba de baja). Sucursal: **Sucursal Centro**; también Sucursal Norte (miembros) y la nueva «Audit Sucursal».
- **Fecha**: 2026-12-05. Preview :4173 (`--mode development`) + backend :3003 (BD de desarrollo).
- **Viewport**: 1440×900 en todas; 390×844 en Usuarios, «Crear usuario», reporte de ventas, Sucursales, Miembros, Datos bancarios, Métodos de cobro, Notificaciones, Catálogo online y Punto de venta; modo oscuro revisado en Usuarios, Notificaciones, Catálogo online y Métodos de cobro.
- **Ajustes compartidos**: cada ajuste que se cambió (Punto de venta, Notificaciones, Catálogo online de Sucursal Centro) se guardó primero tal como estaba y se **restauró en el mismo script**. Al final se comprobó contra la copia inicial: los tres quedaron iguales (`scripts/admin-sistema/17-check-settings.mjs`). Solo cambió su fecha de «Actualizado».

## Resumen

| Severidad | Cantidad |
|---|---|
| Crítico | 0 |
| Alto | 2 |
| Medio | 8 |
| Bajo | 8 |
| **Total** | **18** |

**Lo que funciona bien**

- **Usuarios**: crear, cambiar nombre y correo y dar dos roles desde «Editar» se guarda y se mantiene al recargar. Un usuario desactivado ya no puede entrar.
- **Reporte de ventas del vendedor**: las cifras coinciden con la lista de Ventas. Cajero Centro en noviembre: 7 ventas, $5,609.10 netas, $717.60 cobrado y $4,891.50 de saldo ($1,599 × 3 + $94.50). En diciembre: 1 venta de $1,100.00. Las 5 canceladas salen aparte y no suman («12 de 1,000 filas» = 7 + 5). Las fechas están en hora del centro de México.
- **Métodos de cobro → venta**: un método nuevo aparece al instante en «Cobrar venta» y desaparece en cuanto se desactiva. «Vales de despensa» (inactivo) no aparece.
- **Tope del cambio** (`charge-change-cap.md`): tarjeta $130 + efectivo $50 en una venta de $129 se bloquea antes de enviar con «El cambio no puede ser mayor que el efectivo entregado. Ajusta los montos.» y «Confirmar cobro» queda desactivado.
- **Autorización de gerente**: con el umbral en 10 %, bajar un precio de $129.00 a $100.00 (−22.5 %) abre «Autorización de gerente» con el porcentaje, el tope, quién puede autorizar (los que no tienen PIN aparecen desactivados) y el motivo ya elegido. Al quitar el umbral ya no se pide gerente.
- **Mensajes de error claros en español**: CLABE repetida («Esta CLABE ya existe en esta sucursal»), método repetido, sucursal repetida («Ya existe una sucursal con ese slug o nombre»), validaciones de Datos bancarios («La CLABE debe tener 18 dígitos») y el slug de sucursal se arma solo a partir del nombre.
- **Notificaciones** y **Catálogo online**: barra de guardado con «Sin cambios / Cambios sin guardar / Guardado», resumen en vivo («Se envían 5 avisos por correo a 3 usuarios…») y el interruptor general explica qué pasa al apagarlo.
- Sin desbordes horizontales a 390 px. El modo oscuro se lee bien.

## Hallazgos

### ADMIN-SISTEMA-01 · «Crear usuario» con un correo que ya existe le da el rol a ese usuario, sin avisar
- **Severidad**: Alto
- **Tipo**: Funcional / Datos
- **Dónde**: `/admin/users` → «Crear usuario»
- **Pasos para reproducir**:
  1. «Crear usuario» → Nombre «Audit Admin Duplicado», correo de un usuario que ya existe (`nocheblanca92+audit-roles-1@gmail.com`, «Audit Cashier», rol Cashier), contraseña nueva y rol «Vendedor».
  2. Pulsar «Crear usuario».
- **Qué debería hacer**: rechazar el alta con un mensaje como «Ya existe un usuario con ese correo» y conservar lo escrito (`odd/tasks/admin-user-email-roles.md:12` «Email is … globally unique (409)», `:18` «Preserve inputs and useful errors on 400/403/409»).
- **Qué hace**: el servidor responde que se creó (201), pero devuelve al usuario **que ya existía** («Audit Cashier»). El panel se cierra como si todo hubiera salido bien y no se ve ningún mensaje. El nombre y la contraseña que se escribieron se descartan (la contraseña nueva no sirve para entrar). **Audit Cashier quedó con dos roles, «Vendedor, Cashier»**: el administrador cambió los permisos de otra persona sin saberlo y cree que dio de alta a alguien nuevo. Se deshizo después con «Editar» (ver «Datos creados»).
- **Evidencia**: `shots/admin-sistema/u-create-duplicate.png`, `shots/admin-sistema/u-after-create.png` (fila «Audit Cashier · Vendedor, Cas…»), `shots/admin-sistema/u-dup-existing-user-roles.png`, `shots/admin-sistema/u-revert-dup.png`
- **Responsable probable**: Backend (responde 201 y suma una membresía en lugar de 409). Frontend: debe mostrar el error y no cerrar el panel.

### ADMIN-SISTEMA-02 · Una sucursal recién creada no se puede usar: no tiene roles y no se le pueden agregar miembros
- **Severidad**: Alto
- **Tipo**: Funcional
- **Dónde**: `/admin/tenants` → «Crear sucursal» → ⋮ «Gestionar miembros» → «Agregar miembro»; selector de sucursal del menú lateral
- **Pasos para reproducir**:
  1. Como Super Admin, crear «Audit Sucursal».
  2. ⋮ → «Gestionar miembros» → «Agregar miembro», elegir un usuario y abrir «Rol».
  3. Abrir el selector de sucursal del menú lateral (también tras cerrar sesión y volver a entrar).
- **Qué debería hacer**: que una sucursal nueva se pueda poner en marcha desde la pantalla, ya sea porque nace con los roles base (Cajero, Gerente…) o porque el Super Admin puede entrar a ella para crearlos (criterio funcional: crear una sucursal es para operarla).
- **Qué hace**: la lista «Rol» sale **vacía** y no explica por qué. Al intentar agregar, solo dice «Selecciona un rol». Los roles se crean en `/admin/roles` dentro de la sucursal en la que uno está, pero «Audit Sucursal» **no aparece en el selector** («Cambiar sucursal»: Global, Norte, Centro, Sur), ni siquiera al volver a entrar, porque el Super Admin no es miembro de ella. Para ser miembro necesita un rol. El círculo no se rompe desde la interfaz. Pasa lo mismo con la «Integration Baseline Tenant» que ya existía.
- **Evidencia**: `shots/admin-sistema/t-members-add-roles.png`, `shots/admin-sistema/t-members-add-result.png`, `shots/admin-sistema/s-switcher-fresh.png`, `shots/admin-sistema/t-members-empty.png`
- **Responsable probable**: Backend (sembrar los roles base al crear la sucursal, o permitir al superadmin trabajar en cualquier sucursal). Frontend: aviso en «Agregar miembro» cuando la sucursal no tiene roles.

### ADMIN-SISTEMA-03 · Usuarios: «Eliminar…» en realidad desactiva y luego no hay cómo reactivar, cambiar la contraseña ni avisar por qué no entra
- **Severidad**: Medio
- **Tipo**: Funcional / UX/UI
- **Dónde**: `/admin/users` → ⋮ «Eliminar…»; ⋮ de un usuario «Inactivo»; `/login`
- **Pasos para reproducir**:
  1. ⋮ de «Audit Admin Borrar» → «Eliminar…» → «Eliminar».
  2. Abrir otra vez el ⋮ del usuario, que ahora sale «Inactivo».
  3. Entrar con ese usuario y su contraseña correcta.
- **Qué debería hacer**: que la acción se llame igual que lo que hace (si es una baja, «Desactivar…»), que un usuario inactivo se pueda «Reactivar» y que el administrador pueda poner una contraseña nueva a quien la olvidó (no existe «¿Olvidaste tu contraseña?», AUTH-RRHH-15). Al entrar, la persona dada de baja debería leer «Tu cuenta está desactivada, habla con tu administrador» (criterio UX).
- **Qué hace**: la confirmación dice «¿Quieres **desactivar** al usuario Audit Admin Borrar?» y el botón dice «**Eliminar**». El usuario sigue en la lista como «Inactivo». Su menú vuelve a ofrecer «Editar», «Ver reporte de ventas» y «Eliminar…», sin «Reactivar». «Editar» no tiene contraseña ni estado. En el login, la cuenta desactivada recibe «No se pudo iniciar sesión. Verifica credenciales.» (el servidor responde «INVALID_CREDENTIALS»), igual que una contraseña mal escrita.
- **Evidencia**: `shots/admin-sistema/u-delete-confirm.png`, `shots/admin-sistema/u-after-delete.png`, `shots/admin-sistema/u-inactive-login.png`, `shots/admin-sistema/u-edit-open.png`
- **Responsable probable**: Frontend (texto, acción «Reactivar», contraseña en «Editar») y Backend (permitir reactivar o restablecer la contraseña; error propio para una cuenta inactiva).

### ADMIN-SISTEMA-04 · Roles: un nombre repetido al crear o renombrar no muestra ningún error
- **Severidad**: Medio
- **Tipo**: UX/UI
- **Dónde**: `/admin/roles` → «Crear rol» y ⋮ → «Editar»
- **Pasos para reproducir**:
  1. «Crear rol» → Nombre «Cashier» → «Crear rol».
  2. En un rol propio (⋮ → «Editar»), cambiar el nombre a «Manager» → «Guardar cambios».
- **Qué debería hacer**: avisar «Ya existe un rol con ese nombre», como hacen Sucursales, Métodos de cobro y Datos bancarios con sus duplicados (criterio de consistencia).
- **Qué hace**: el servidor responde 409 («Role "Cashier" already exists») y la pantalla no muestra **nada**: el panel queda abierto, sin mensaje en el campo ni aviso. El usuario no sabe si guardó, si falló o por qué.
- **Evidencia**: `shots/admin-sistema/r-create-duplicate.png`, `shots/admin-sistema/r-rename-duplicate.png`
- **Responsable probable**: Frontend.

### ADMIN-SISTEMA-05 · «Editar usuario» con un correo ya usado muestra el código «EMAIL_ALREADY_EXISTS»
- **Severidad**: Medio
- **Tipo**: UX/UI
- **Dónde**: `/admin/users` → ⋮ «Editar» → «Correo electrónico»
- **Pasos para reproducir**:
  1. Editar «Audit Admin Edicion Dos» y poner el correo de otro usuario (`nocheblanca92+audit-roles-1@gmail.com`).
  2. «Guardar cambios».
- **Qué debería hacer**: «Ese correo ya lo usa otro usuario», junto al campo (`admin-user-email-roles.md:18`, «useful errors»).
- **Qué hace**: arriba del formulario aparece en rojo el texto técnico **«EMAIL_ALREADY_EXISTS»**. Sí conserva lo escrito.
- **Evidencia**: `shots/admin-sistema/u-edit-duplicate.png`
- **Responsable probable**: Frontend (traducir el código).

### ADMIN-SISTEMA-06 · La CLABE no se valida con su dígito de control: el bot puede enviar una cuenta equivocada
- **Severidad**: Medio
- **Tipo**: Datos
- **Dónde**: `/admin/payment-details` → «Crear cuenta» / «Editar» → «CLABE»
- **Pasos para reproducir**:
  1. «Crear cuenta» → Banco «Audit Banco», beneficiario, CLABE **002180000000000013** (18 dígitos con el último mal: el correcto es 2) y cuenta de 10 dígitos.
  2. «Crear cuenta».
- **Qué debería hacer**: rechazar una CLABE cuyo dígito de control no cuadra («Revisa la CLABE, parece tener un dígito equivocado»). Esta cuenta es la que el bot manda a los clientes para que transfieran: «El bot dejará de mostrarla en el mensaje de transferencia» (texto de la propia pantalla). Un dígito mal tecleado significa transferencias que no llegan.
- **Qué hace**: la acepta y queda «Activa» de inmediato. Solo se comprueba que tenga 18 caracteres. El campo también deja escribir letras («01218000123456789A») y luego solo dice «debe tener 18 dígitos».
- **Evidencia**: `shots/admin-sistema/pd-create-badcheck.png`, `shots/admin-sistema/pd-create-short.png`
- **Responsable probable**: Frontend + Backend (validación de la CLABE).

### ADMIN-SISTEMA-07 · Una cuenta bancaria desactivada no se puede reactivar ni volver a dar de alta
- **Severidad**: Medio
- **Tipo**: Funcional
- **Dónde**: `/admin/payment-details` → ⋮ de una cuenta «Inactiva»; «Crear cuenta»
- **Pasos para reproducir**:
  1. Desactivar «Audit Banco» (⋮ → «Desactivar…» → «Desactivar»).
  2. Abrir otra vez su ⋮.
  3. «Crear cuenta» con la misma CLABE.
- **Qué debería hacer**: poder reactivarla (por ejemplo, si se desactivó por error), igual que los métodos de cobro, que tienen el interruptor «Estado» en «Editar» (criterio de consistencia).
- **Qué hace**: el menú de la cuenta inactiva vuelve a ofrecer «Desactivar…» y «Editar», que no tiene estado. No hay «Reactivar». Al darla de alta otra vez: «Esta CLABE ya existe en esta sucursal». La cuenta queda bloqueada para siempre (le pasa también a «Santander», inactiva desde noviembre). En **Métodos de cobro** un método inactivo también ofrece «Desactivar…», y su confirmación dice «Ya no aparecerá al cobrar» aunque ya no aparece.
- **Evidencia**: `shots/admin-sistema/pd-inactive-menu.png`, `shots/admin-sistema/pd-create-dup-clabe.png`, `shots/admin-sistema/pm-deactivate-inactive-confirm.png`, `shots/admin-sistema/pm-edit-inactive.png`
- **Responsable probable**: Frontend (menú según el estado) + Backend (permitir reactivar la cuenta).

### ADMIN-SISTEMA-08 · Los cambios del catálogo en línea tardan hasta un minuto o más en verse en la tienda, y la pantalla dice «Guardado»
- **Severidad**: Medio
- **Tipo**: Funcional
- **Dónde**: `/system/catalog-settings` → «Guardar»; tienda `/catalogo/centro`
- **Pasos para reproducir**:
  1. En Catálogo online elegir «No mostrar stock» → «Guardar» (aparece «Configuración de catálogo guardada»).
  2. Abrir `/catalogo/centro` justo después y luego cada 25 s.
  3. Repetir con «Catálogo publicado» apagado.
- **Qué debería hacer**: que la tienda refleje el cambio enseguida o que la pantalla avise «Los clientes lo verán en unos minutos» (criterio funcional: despublicar o cambiar precios suele ser urgente).
- **Qué hace**: el ajuste se guarda en el momento, pero la tienda sigue igual. «Pocas piezas» siguió en «Acondicionador de Agua 250 ml» durante **~55 s** después de guardar «No mostrar stock». Con el catálogo **despublicado**, la tienda siguió mostrando los 92 productos en la siguiente visita. La tienda guarda en caché 60 s la lista de productos y precios y 300 s (5 min) los datos de la sucursal (respuesta del servidor `Cache-Control: public, max-age=60/300`). El navegador de cada cliente también puede conservarla.
- **Evidencia**: `shots/admin-sistema/c-public-5-no-publicado.png` (guardado como no publicado y la tienda visible), `shots/admin-sistema/c-public-3-sin-stock.png`, `shots/admin-sistema/c-propagation-hidden.png`
- **Responsable probable**: Backend (tiempo de caché e invalidación al guardar). Frontend: aviso de la demora.

### ADMIN-SISTEMA-09 · Notificaciones: no se ve a qué correo llega cada aviso ni quién está elegido
- **Severidad**: Medio
- **Tipo**: UX/UI
- **Dónde**: `/sistema/configuracion/notificaciones` → «Usuarios a notificar»
- **Pasos para reproducir**:
  1. Abrir Notificaciones (31 usuarios en Sucursal Centro).
  2. Buscar «audit-admin» (parte del correo).
- **Qué debería hacer**: el diseño aprobado pide filas seleccionables con estado claro (`design/notification-config/design.json`, dirección A). Para avisos por correo, el administrador necesita ver el correo de cada persona, poder buscarla por correo y ver primero a los elegidos (criterio UX).
- **Qué hace**: cada fila solo muestra el nombre. Hay varios «Audit Cajero…» y «Audit Gerente…» casi iguales y no se distingue a quién le llega. Buscar por correo da «Ningún usuario para «audit-admin»». Los 2 elegidos (Manager Centro y Super Admin) están al **final** de la lista: solo se sabe «2 de 31 seleccionados» si no se baja hasta el fondo. No hay forma de mandar un correo de prueba.
- **Evidencia**: `shots/admin-sistema/n-search-email.png`, `shots/admin-sistema/e-notifications.png`, `shots/admin-sistema/dark-notifications.png`
- **Responsable probable**: Frontend (y Backend si la lista de usuarios no trae el correo).

### ADMIN-SISTEMA-10 · Salir de Notificaciones o de Catálogo online con cambios sin guardar los pierde sin avisar
- **Severidad**: Medio
- **Tipo**: UX/UI
- **Dónde**: `/sistema/configuracion/notificaciones`, `/system/catalog-settings`
- **Pasos para reproducir**:
  1. Encender «Cerca del límite» (la barra dice «Cambios sin guardar»).
  2. Ir a «Punto de venta» desde el menú.
- **Qué debería hacer**: preguntar «Tienes cambios sin guardar, ¿salir de todos modos?» (criterio UX: las dos pantallas tienen una barra de guardado precisamente porque nada se aplica hasta guardar).
- **Qué hace**: cambia de pantalla sin preguntar y el cambio se pierde. En Catálogo online pasa lo mismo.
- **Evidencia**: `shots/admin-sistema/n-dirty.png`, `shots/admin-sistema/n-leave-unsaved.png`
- **Responsable probable**: Frontend.

### ADMIN-SISTEMA-11 · Despublicar el catálogo no pide confirmación (publicarlo sí)
- **Severidad**: Bajo
- **Tipo**: UX/UI
- **Dónde**: `/system/catalog-settings` → «Catálogo publicado» → «Guardar»
- **Pasos para reproducir**:
  1. Apagar «Catálogo publicado» y «Guardar».
  2. Volver a encenderlo y «Guardar».
- **Qué debería hacer**: confirmar sobre todo la acción que **oculta** la tienda a los clientes (criterio UX: la confirmación protege la acción con más impacto).
- **Qué hace**: al apagarlo se guarda de inmediato, sin preguntar (la línea dice «No visible: la publicación está desactivada.»). Al encenderlo sí aparece «Publicar catálogo online · El catálogo será visible para clientes públicos. ¿Continuar?».
- **Evidencia**: `shots/admin-sistema/c-confirm-restore.png`, `shots/admin-sistema/c-public-5-no-publicado.png`
- **Responsable probable**: Frontend.

### ADMIN-SISTEMA-12 · Punto de venta: el % se corta en silencio y el cajero solo sabe que necesita gerente después de aplicar
- **Severidad**: Bajo
- **Tipo**: UX/UI
- **Dónde**: `/sistema/punto-de-venta` → «Pedir gerente si el precio baja más de»; `/pos/ventas/nueva` → «Cambiar precio»
- **Pasos para reproducir**:
  1. En Punto de venta escribir «100», luego «15.5».
  2. Con el umbral en 10 %, como cajero cambiar el precio de $129.00 a $100.00.
- **Qué debería hacer**: avisar «De 1 a 99» en lugar de recortar lo escrito. En la venta, advertir antes de «Aplicar» que hace falta gerente, y usar el mismo porcentaje en las dos ventanas (criterio UX).
- **Qué hace**: «100» queda como «10» y «15.5» como «15», sin aviso y con «Guardar» activo: se puede guardar 10 % creyendo que se puso 100. En la venta, «Cambiar precio» muestra «−22.5 %» sin decir que pasa del límite. El aviso de gerente sale solo tras «Aplicar $100.00», y ahí dice «Baja 22.48 %». (Que casi ningún gerente tenga PIN ya está reportado en COT-07.)
- **Evidencia**: `shots/admin-sistema/pos-val-100.png`, `shots/admin-sistema/pos-val-15_5.png`, `shots/admin-sistema/pos-price-100.png`, `shots/admin-sistema/pos-approval-dialog.png`
- **Responsable probable**: Frontend.

### ADMIN-SISTEMA-13 · Reporte de vendedor: «Mes anterior» se compara con «2 – 31 oct» y hay etiquetas cortadas
- **Severidad**: Bajo
- **Tipo**: UX/UI / Datos
- **Dónde**: `/admin/users` → ⋮ «Ver reporte de ventas»
- **Pasos para reproducir**:
  1. Abrir el reporte de Cajero Centro y elegir «Mes anterior».
- **Qué debería hacer**: comparar noviembre con octubre completo (1 – 31 oct), con etiquetas completas.
- **Qué hace**: «Período anterior: 2 – 31 oct 2026 · 1 venta · $1,200.00» y «+367% vs. período anterior»: toma 30 días hacia atrás, así que para meses de distinta duración la comparación no es mes contra mes. A 1440 px las tarjetas cortan «Saldo pendien…» y «Ticket prome…». Sin ventas previas el texto queda «Sin ventas en el período anterior .» (con un espacio antes del punto).
- **Evidencia**: `shots/admin-sistema/u-report-cajero-Mes_anterior.png`, `shots/admin-sistema/u-report-Hoy.png`
- **Responsable probable**: Por definir (Backend si el periodo anterior lo calcula el servidor; Frontend para etiquetas y texto).

### ADMIN-SISTEMA-14 · Crear o editar un usuario o un rol no confirma que se guardó
- **Severidad**: Bajo
- **Tipo**: UX/UI
- **Dónde**: `/admin/users` y `/admin/roles` → «Crear…» / «Guardar cambios»
- **Pasos para reproducir**:
  1. «Crear usuario» con datos válidos → «Crear usuario».
- **Qué debería hacer**: un aviso «Usuario creado» o «Cambios guardados», como hacen Datos bancarios («Cuenta desactivada»), Métodos de cobro o Catálogo online («Configuración de catálogo guardada») (criterio de consistencia).
- **Qué hace**: el panel se cierra sin ningún aviso. Junto con ADMIN-SISTEMA-01 y -04, el administrador no puede distinguir entre «se guardó», «se mezcló con otro usuario» y «falló».
- **Evidencia**: `shots/admin-sistema/u-after-create.png`, `shots/admin-sistema/u-after-edit-reload.png`
- **Responsable probable**: Frontend.

### ADMIN-SISTEMA-15 · Sucursales: el teléfono acepta texto y desactivar no explica qué pasa
- **Severidad**: Bajo
- **Tipo**: UX/UI
- **Dónde**: `/admin/tenants` → «Crear sucursal» / ⋮ «Desactivar…»
- **Pasos para reproducir**:
  1. Crear una sucursal con Teléfono «abc».
  2. ⋮ → «Desactivar…» en esa sucursal.
- **Qué debería hacer**: validar el teléfono y explicar al desactivar qué le pasa a su personal, a su caja y a su tienda en línea (criterio UX).
- **Qué hace**: guarda «abc» como teléfono y lo muestra en la lista. La confirmación solo dice «¿Quieres desactivar la sucursal Audit Sucursal?». Con nombre vacío, el error dice «Mínimo 2 caracteres» en vez de «El nombre es obligatorio» (igual en «Crear rol»).
- **Evidencia**: `shots/admin-sistema/t-create-after.png`, `shots/admin-sistema/t-deactivate-confirm.png`, `shots/admin-sistema/t-create-empty.png`, `shots/admin-sistema/r-create-empty.png`
- **Responsable probable**: Frontend.

### ADMIN-SISTEMA-16 · Miembros de sucursal: un solo rol por persona y la confirmación muestra el correo en lugar del nombre
- **Severidad**: Bajo
- **Tipo**: UX/UI
- **Dónde**: `/admin/tenants/:tenantId/members` → ⋮ «Editar rol» / «Eliminar miembro…»
- **Pasos para reproducir**:
  1. En Sucursal Norte agregar a Audit Admin Cajero con «Cashier», luego ⋮ → «Editar rol».
  2. ⋮ → «Eliminar miembro…».
- **Qué debería hacer**: comportarse como Usuarios → «Editar», que permite varios roles (criterio de consistencia), y nombrar a la persona.
- **Qué hace**: «Editar rol del miembro» permite un solo rol, mientras en Usuarios una persona puede tener dos en la misma sucursal. La confirmación dice «¿Estás seguro de que deseas eliminar a nocheblanca92+audit-admin-1@gmail.com de esta sucursal?», con el correo en vez del nombre y el texto repetido (ya reportado en general en COT-19). Agregar, cambiar el rol y quitar sí funcionan: el usuario vio las dos sucursales al entrar y luego volvió a una sola.
- **Evidencia**: `shots/admin-sistema/t-members-change-role.png`, `shots/admin-sistema/t-members-remove-confirm.png`, `shots/admin-sistema/s-cajero-select-tenant.png`, `shots/admin-sistema/s-cajero-switcher.png`
- **Responsable probable**: Por definir (owner decide si un miembro puede tener varios roles; luego Frontend/Backend).

### ADMIN-SISTEMA-17 · Métodos de cobro: solo cuatro categorías y no se pueden borrar
- **Severidad**: Bajo
- **Tipo**: UX/UI
- **Dónde**: `/admin/payment-methods` → «Crear método» → «Categoría»; ⋮ de un método
- **Pasos para reproducir**:
  1. «Crear método» y abrir «Categoría».
  2. Abrir el ⋮ de cualquier método.
- **Qué debería hacer**: permitir una categoría «Otro» (vales, monederos, links de pago: el propio campo sugiere «Ej: Mercado Pago» y «Ej: Link de pago») y que un método creado por error se pueda quitar de la lista (criterio UX).
- **Qué hace**: solo «Efectivo», «Tarjeta de crédito», «Tarjeta de débito» y «Transferencia»: un vale o Mercado Pago tiene que fingir ser otra cosa, y así se mezcla en los cortes. El ⋮ solo tiene «Editar» y «Desactivar…»: los métodos de prueba se quedan en la lista para siempre como «Inactivo».
- **Evidencia**: `shots/admin-sistema/pm-categories.png`, `shots/admin-sistema/pm-row-menu.png`
- **Responsable probable**: Por definir (owner decide las categorías; Backend define el catálogo).

### ADMIN-SISTEMA-18 · Usuarios: el buscador dice «Buscar por email…» y la columna Roles se corta
- **Severidad**: Bajo
- **Tipo**: UX/UI
- **Dónde**: `/admin/users` (buscador y columna «Roles»)
- **Pasos para reproducir**:
  1. Escribir «Cajero» en «Buscar por email…».
  2. Mirar la columna «Roles» a 1440 px.
- **Qué debería hacer**: que el texto de ayuda diga lo que busca («Buscar por nombre o correo») y que los roles se lean completos o con su nombre al pasar el cursor (criterio UX).
- **Qué hace**: sí encuentra por nombre (3 resultados), aunque el campo dice «email». Los roles salen cortados: «Audit Rol Cajer…», «Vendedor, Cas…», sin forma de leer el resto en la lista. Tampoco hay filtro por estado (Activo/Inactivo).
- **Evidencia**: `shots/admin-sistema/u-search-Cajero.png`, `shots/admin-sistema/e-users.png`
- **Responsable probable**: Frontend.

## No probado

- **Recepción de los correos de Notificaciones**: no hay acceso al buzón y no se provocaron avisos reales (bajo inventario, vacaciones…): los destinatarios actuales son cuentas `@houndfe.com` que no son alias de auditoría (regla 3). Solo se comprobó que la configuración se guarda y se restaura. No existe botón de correo de prueba (ver ADMIN-SISTEMA-09).
- **Mensaje del bot con los datos bancarios**: envía WhatsApp. No probado (envía WhatsApp; lo prueba el owner). «Audit Banco» estuvo activa menos de un minuto antes de desactivarla.
- **Completar «Autorización de gerente»**: hace falta el PIN personal de un gerente. Solo se comprobó que el diálogo aparece con el umbral en 10 % y se canceló. El precio no cambió (el servidor respondió 422 «APPROVAL_REQUIRED»).
- **«Descargar PDF» del reporte de vendedor**: no se descargó.
- **Topes de efectivo o apartados en «Punto de venta»**: la pantalla solo tiene un ajuste («Autorización de gerente»). No hay ajustes de topes de caja ni de apartados. El tope del cambio vive en la ventana de cobro y se probó allí (funciona). Cambiar el plazo de un apartado envía WhatsApp y no se tocó.
- **Trabajar dentro de «Audit Sucursal»** (catálogo, métodos y ajustes propios): no se pudo entrar a ella (ADMIN-SISTEMA-02). Por eso los ajustes se probaron en Sucursal Centro, con restauración inmediata.
- **Reactivar «Audit Sucursal»** con el interruptor «Sucursal activa» de «Editar»: no se probó. Quedó desactivada.
- Visibilidad por rol de estas pantallas: ya la cubre `roles.md` (no se repitió).

## Datos creados

| Tipo | Nombre | Detalle |
|---|---|---|
| Usuario | Audit Admin Cajero | `nocheblanca92+audit-admin-1@gmail.com` · id `a57bc946-bbcb-4735-aeeb-e76dd210596e` · rol Cashier · Sucursal Centro (activo) |
| Usuario | Audit Admin Edicion Dos | creado como «Audit Admin Edicion» `nocheblanca92+audit-admin-2@gmail.com`; editado a `nocheblanca92+audit-admin-4@gmail.com` · id `78cd3b0a-3bdd-40ea-bdb8-8d620e4e9f95` · roles Vendedor + repartidor |
| Usuario | Audit Admin Borrar | `nocheblanca92+audit-admin-3@gmail.com` · id `00156817-7d8a-461b-83d5-6406b0d47e7b` · Vendedor · **desactivado** con «Eliminar…» |
| Efecto revertido | Audit Cashier (de la auditoría de roles) | id `fb47e064-166d-4503-b080-583e0e42da69`: ADMIN-SISTEMA-01 le agregó «Vendedor». Se quitó con «Editar». Quedó solo con Cashier, como estaba |
| Rol | Audit Rol Admin Temporal | id `10d980bf-0325-4148-b0c4-d50304e11c33` · creado, intento de renombrar a «Manager» (rechazado) y **eliminado** |
| Sucursal | Audit Sucursal | slug `audit-sucursal` · id `b814c7c0-aee9-49d5-b1a7-4640a9533e09` · teléfono editado a «+52 55 0000 0000» · **desactivada** |
| Membresía | Audit Admin Cajero en Sucursal Norte | id `4a97231d-b29d-4b0b-b755-adbf2a8c1947` · Cashier → Cajero → **eliminada** |
| Cuenta bancaria | Audit Banco | id `702e8706-3693-4fb8-b82a-6b743d209256` · beneficiario «Audit Beneficiario Editado» · CLABE 002180000000000013 · **desactivada** (no se puede borrar, ADMIN-SISTEMA-07) |
| Método de cobro | Audit Método Vales | id `5c7b2046-d309-40b2-a69e-a4dd1c5547d5` · categoría Transferencia · **inactivo** (no se puede borrar) |
| Borrador de venta | pestaña «Venta 1» de Audit Admin Cajero | borrador `d58cb20b-f9e2-4ccf-84cb-5a9ec15a2168` con 1 × «Acondicionador de Agua 250 ml» $129.00. No se cobró. Queda abierto (el cajero no puede descartar pestañas, VENTAS-02) |
| Ajuste (restaurado) | Punto de venta · Sucursal Centro | vacío → 10 % → vacío |
| Ajuste (restaurado) | Notificaciones · Sucursal Centro | se agregó Audit Admin Cajero y «Cerca del límite» → vuelto a Manager Centro + Super Admin y 4 avisos |
| Ajuste (restaurado) | Catálogo online · Sucursal Centro | Solo disponibilidad → cantidad fija 5 → sin stock → predeterminada Mayoreo → despublicado → restaurado (publicado, PUBLICO predeterminada, «Estado detallado»); después «No mostrar stock» ~1 min para medir la caché → restaurado |

Intentos sin efecto: inicio de sesión de `nocheblanca92+audit-roles-1@gmail.com` con la contraseña escrita en el alta duplicada (401) y de Audit Admin Borrar ya desactivado (401).
Contraseñas: solo en `/tmp/houndfe-audit/admin-sistema/users.json` (fuera del repositorio).
Scripts: `odd/audit/scripts/admin-sistema/` (`01`–`23`; `17-check-settings.mjs` compara los ajustes compartidos con la copia inicial).
