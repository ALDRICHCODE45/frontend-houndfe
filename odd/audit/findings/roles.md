# Auditoría · Roles, usuarios y permisos (`roles`)

- **Área**: roles y permisos (matriz rol × pantalla), alta de usuarios y asignación de roles.
- **Pantallas cubiertas**: `/admin/roles` (lista, «Crear rol», «Editar», «Permisos», «Eliminar…»), `/admin/users` (lista, «Crear usuario», «Editar» con varios roles), `/select-tenant`, página 403, menú lateral, buscador/paleta (Ctrl+K) y 33 rutas abiertas directo por URL con cada usuario. Pantallas clave por rol: Ventas, detalle de venta, Productos, detalle de producto, Clientes, Caja, Promociones, Reembolsos, Pedidos, Pedidos por reposición, Rutas de entrega, Cotizaciones, Roles, Colaboradores, Proveedores.
- **Usuarios usados**: Super Admin (admin del entorno) y 6 usuarios creados para esta auditoría (ver «Datos creados»): Audit Cashier, Audit Manager, Audit Repartidor, Audit Vendedor, Audit Rol Mínimo, Audit Multirol (Vendedor + repartidor). Sucursal: **Sucursal Centro**.
- **Fecha**: 2026-12-05. Preview :4173 (`--mode development`) + backend :3003 (BD de desarrollo).
- **Viewport**: 1440×900 (todas), 390×844 (lista de roles, editor de permisos, lista de usuarios y «Crear usuario»), modo oscuro revisado en la lista y el editor de permisos.

## Resumen

| Severidad | Cantidad |
|---|---|
| Crítico | 0 |
| Alto | 2 |
| Medio | 13 |
| Bajo | 7 |
| **Total** | **22** |

**Lo que funciona bien**

- El candado de rutas funciona: con los 6 usuarios, **todas** las pantallas sin permiso abiertas por URL terminan en una página 403 limpia («Tu rol no tiene acceso a esta página», con «Volver» e «Ir al inicio»). No se carga ningún dato antes de la redirección (0 respuestas 401/403 del backend en esas visitas).
- **Ningún elemento del menú lleva a un 403** con ningún rol. Menú lateral y buscador (Ctrl+K) muestran lo mismo y respetan los permisos.
- Los botones de crear, editar y borrar se ocultan cuando no hay permiso: «Nuevo producto», «Crear cliente», «Nueva promoción», «Nueva ruta», «Crear rol» y los menús de fila (por ejemplo, Cajero y Vendedor solo ven «Ver detalles» en Productos).
- El rol propio «Audit Rol Mínimo» (solo «Ver productos») funciona como se espera: el usuario solo ve **Productos**, entra directo a esa pantalla, en modo lectura y sin botones de alta.
- Un usuario puede tener **varios roles** (desde «Editar»): recibe la **suma** de los permisos de ambos (Vendedor + repartidor → Ventas, Pedidos, Productos, Clientes y Rutas de entrega).
- La página de inicio depende de los permisos de cada uno: Cajero y Gerente entran a Ventas, el repartidor a «Mis rutas activas», el Rol Mínimo a Productos y el Super Admin a Resumen.
- Cajero: puede «Abrir un turno» en Caja, liquidar reembolsos y aparece «Abrir caja» en el buscador. El Gerente ve «Hacer corte de caja» y «Ver cortes».

### Matriz rol × pantalla

Leyenda: ✅ la ve y funciona · 🚫 no la ve (menú oculto y la URL da 403) · ⚠️ problema (ver ID).
Roles tal como existen en la sucursal (todos marcados «Personalizado»; no hay roles de «Sistema»). *Multirol* = Vendedor + repartidor.

| Pantalla (ruta) | Cashier | Manager | repartidor | Vendedor | Audit Rol Mínimo | Multirol | Super Admin |
|---|---|---|---|---|---|---|---|
| Resumen (`/dashboard`) | 🚫 | ⚠️ 🚫 ROLES-02 | 🚫 | 🚫 | 🚫 | 🚫 | ✅ |
| Nueva venta (`/pos/ventas/nueva`) | ✅ | ✅ | 🚫 | ⚠️ ROLES-06 | 🚫 | ⚠️ ROLES-06 | ✅ |
| Ventas (`/pos/ventas`) | ✅ | ✅ | 🚫 | ✅ ⚠️ ROLES-07 | 🚫 | ✅ ⚠️ ROLES-07 | ✅ |
| Pedidos (`/pos/pedidos`) | ✅ | ✅ | 🚫 | ✅ | 🚫 | ✅ | ✅ |
| Reembolsos pendientes | ✅ | ✅ | 🚫 | 🚫 | 🚫 | 🚫 | ✅ |
| Productos (`/pos/products`) | ✅ solo ver | ✅ | 🚫 | ✅ solo ver | ⚠️ ROLES-09 | ✅ solo ver | ✅ |
| Nuevo producto (`/pos/products/new`) | 🚫 | ✅ | 🚫 | 🚫 | 🚫 | 🚫 | ✅ |
| Clientes | ✅ solo ver | ✅ | 🚫 | ✅ solo ver | 🚫 | ✅ solo ver | ✅ |
| Caja | ✅ abrir turno | ✅ cortes | 🚫 | 🚫 | 🚫 | 🚫 | ✅ |
| Recepciones de caja | ✅ | ✅ | 🚫 | 🚫 | 🚫 | 🚫 | ✅ |
| Promociones | ✅ solo ver | ✅ | 🚫 | 🚫 | 🚫 | 🚫 | ✅ |
| Cotizaciones | 🚫 | ✅ ⚠️ ROLES-15 | 🚫 | 🚫 | 🚫 | 🚫 | ✅ ⚠️ ROLES-15 |
| Pedidos por reposición | ✅ | ✅ | 🚫 | 🚫 | 🚫 | 🚫 | ✅ |
| Rutas de entrega | 🚫 | ✅ (vista gerente) | ✅ «Mis rutas activas» | 🚫 | 🚫 | ✅ «Mis rutas activas» | ✅ |
| Chatbot · Solicitudes | ✅ | ✅ | 🚫 | 🚫 | 🚫 | 🚫 | ✅ |
| Compras · Proveedores / Órdenes de compra | 🚫 | ✅ | 🚫 | 🚫 | 🚫 | 🚫 | ✅ |
| RR.HH. · Colaboradores / Documentos / Validaciones | 🚫 | ✅ | 🚫 | 🚫 | 🚫 | 🚫 | ✅ |
| Usuarios (`/admin/users`) | 🚫 | ⚠️ 🚫 ROLES-02 | 🚫 | 🚫 | 🚫 | 🚫 | ✅ |
| Roles (`/admin/roles`) | 🚫 | ⚠️ solo lista ROLES-10 | 🚫 | 🚫 | 🚫 | 🚫 | ✅ |
| Sucursales (`/admin/tenants`) | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 | ✅ |
| Datos bancarios / Métodos de cobro | 🚫 | ✅ | 🚫 | 🚫 | 🚫 | 🚫 | ✅ |
| Sistema · Notificaciones / Catálogo online / Atención del chatbot / Punto de venta / Envíos / Validaciones de zona | 🚫 | ✅ | 🚫 | 🚫 | 🚫 | 🚫 | ✅ |
| Mi perfil (`/perfil`) | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| **Página de inicio tras entrar** | Ventas | Ventas | Mis rutas activas | Ventas | Productos | Ventas (tras elegir sucursal ⚠️ ROLES-08) | Resumen |
| **Acciones en buscador (Ctrl+K)** | Nueva venta, Abrir caja | Nueva venta, Nueva cotización, Hacer corte de caja, Crear producto, Nuevo cliente, Nueva promoción, Nuevo colaborador | — | — | — | — | todas |

**Permisos de cada rol** (del editor «Permisos»; total del catálogo: 175):

- **Cashier** («Cajero: ventas, cobros y caja»), 25: ver productos, marcas, categorías, listas de precios, clientes y promociones; registrar, ver y editar ventas; ver reembolsos y liquidarlos; caja: ver cajas, abrir turno y verlo, conteo, entradas y salidas de efectivo, entregas de caja (crear, ver y editar); ver pedidos por reposición; chatbot: ver y atender solicitudes y ver conversaciones; ver decisiones pendientes.
- **Manager** («Gerente: acceso completo a la sucursal»), 121 según el contador y 117 visibles (ROLES-19): casi todo lo de la sucursal (catálogo, ventas, clientes, promociones, cotizaciones, compras, RR.HH., caja: cortes, verificación y auditoría, rutas, zonas, envíos, datos bancarios, métodos de cobro, ajustes del punto de venta, chatbot, miembros de la sucursal, «Ver roles»). Le **falta**: Resumen/Analítica, Usuarios, abrir turno de caja, entradas y salidas de efectivo, guías de envío, comprobantes de pago, comentarios de ventas, apoyo de envío, cobro de envío y ficha editorial de producto (ROLES-02).
- **repartidor** («Repartidor: rutas y entregas asignadas»), 2: ver y editar rutas de entrega.
- **Vendedor** («Vendedor de mostrador: consulta catálogo y ventas, sin acceso a inventario»), 6: ver productos, marcas, categorías, listas de precios, clientes y ventas. **No puede registrar ventas** (ROLES-05).
- **Audit Rol Mínimo** (creado aquí), 1: ver productos.

## Hallazgos

### ROLES-01 · El editor de permisos muestra 20 módulos con nombres técnicos en inglés y sin explicación
- **Severidad**: Alto
- **Tipo**: UX/UI
- **Dónde**: `/admin/roles` → ⋮ → «Permisos» (slideover «Asignar permisos»)
- **Pasos para reproducir**:
  1. Entrar como Super Admin, ir a Admin → Roles.
  2. En «Cashier» abrir ⋮ → «Permisos» y pulsar «Expandir todo».
- **Qué debería hacer**: cada módulo y permiso con un nombre en español entendible por un dueño no técnico y una frase que explique qué permite (así lo define el propio catálogo de textos de permisos: «a short, action-oriented label in neutral Spanish … a 1-liner description», `src/features/admin/roles/i18n/permissions.ts:11-13`). El owner pidió validar «la vista de todos los roles con los permisos pertinentes» (S5).
- **Qué hace**: 20 de los 66 módulos aparecen con su clave interna en inglés y todos sus permisos con la descripción genérica «Permiso del sistema para este recurso.»: **Analytics, Backorder, CashClosing, CashCount, CashHandover, CashIn, CashOut, CashRegister, CashSession, CashSessionAudit, CashVerification, InventoryAdjustment, InventoryJournal, ProcurementOrderCancellation, ProcurementOrderConfirmation, ProcurementPurchaseOrder, ProcurementSupplier, ProductEditorialDraft, Quotation, SaleRefund**. Algunas acciones salen con su verbo técnico: «validate: Zonas de entrega», «batch_delete: Colaboradores», «batch_delete: Promociones», «publish: ProductEditorialDraft». «Zonas de entrega» y «Configuración de envíos» tienen nombre en español, pero sus permisos dicen «Ver: Zonas de entrega — Permiso del sistema para este recurso.». Justo los módulos de **Caja, Cotizaciones, Compras y Reembolsos**, los más delicados para un dueño, son los que no se entienden.
- **Evidencia**: `shots/roles/perm-cashier-expanded.png`, `shots/roles/perm-cashier.png`, `shots/roles/perm-manager-mid.png`
- **Responsable probable**: Frontend (faltan textos en `permissions.ts`; los permisos ya llegan del backend).

### ROLES-02 · «Manager» dice «acceso completo a la sucursal» pero no ve Resumen ni Usuarios, y no puede abrir caja
- **Severidad**: Alto
- **Tipo**: Permisos
- **Dónde**: rol «Manager» (`/admin/roles`) y el usuario Audit Manager
- **Pasos para reproducir**:
  1. Entrar como Audit Manager (`nocheblanca92+audit-roles-2@gmail.com`).
  2. Mirar el menú lateral: no hay «Resumen» ni «Usuarios». Abrir `/dashboard` y `/admin/users` → 403.
  3. Ir a Caja: no aparece «Abrir un turno».
- **Qué debería hacer**: un rol descrito como «acceso completo a la sucursal» debería poder ver el resumen de ventas y dar de alta al personal de su sucursal. Si no es así a propósito, la descripción debería decirlo. Regla del owner: todo se controla por permisos y nunca por el nombre del rol, así que el nombre y la descripción deben coincidir con los permisos.
- **Qué hace**: el Manager tiene 121 de 175 permisos, pero **no** tiene: «Ver: Analytics» (Resumen), ningún permiso de «Usuarios» (0 de 5), abrir turno de caja, entradas y salidas de efectivo, «Guías de envío» (0 de 4), «Comprobantes de pago» (0 de 3), «Comentarios de ventas» (0 de 5), «Apoyo de envío», «Cobro de envío de pedidos» ni la ficha editorial de producto. Además tiene «Agregar miembros a la sucursal» y «Cambiar rol de miembros», pero sin «Ver listado de usuarios» no puede entrar a ninguna pantalla donde usarlos: esos permisos no le sirven en la interfaz. Su página de inicio es Ventas, no Resumen.
- **Evidencia**: `shots/roles/perm-manager-expanded.png`, `shots/roles/u2-sidebar.png`, `shots/roles/u2-route-dashboard.png`, `shots/roles/u2-route-admin_users.png`, `shots/roles/u2-screen_pos_caja.png`
- **Responsable probable**: Por definir (owner decide qué debe poder hacer un gerente; luego Backend ajusta los permisos sembrados del rol).

### ROLES-03 · Buscar «caja» o «cotiz» en el editor de permisos no encuentra nada
- **Severidad**: Medio
- **Tipo**: UX/UI
- **Dónde**: `/admin/roles` → ⋮ → «Permisos» → «Buscar permisos…»
- **Pasos para reproducir**:
  1. Abrir «Permisos» de cualquier rol.
  2. Escribir «caja», luego «cotiz».
- **Qué debería hacer**: encontrar los permisos de Caja y de Cotizaciones (criterio UX: la búsqueda tiene que funcionar con las palabras que usa el negocio).
- **Qué hace**: «caja» → lista vacía (los 11 módulos de caja se llaman CashRegister, CashSession…); «cotiz» → lista vacía (Quotation). «productos» sí encuentra 5 módulos.
- **Evidencia**: `shots/roles/perm-search-caja.png`, `shots/roles/perm-search-cotiz.png`, `shots/roles/perm-search-productos.png`
- **Responsable probable**: Frontend (se arregla junto con ROLES-01).

### ROLES-04 · Los permisos salen en una lista plana de 66 módulos, ordenada por la clave interna
- **Severidad**: Medio
- **Tipo**: UX/UI
- **Dónde**: `/admin/roles` → «Permisos»
- **Pasos para reproducir**:
  1. Abrir «Permisos» de cualquier rol y recorrer la lista.
- **Qué debería hacer**: agrupar por área, igual que el menú (POS, Caja, Chatbot, Compras, RR.HH., Admin, Sistema) y ordenar alfabéticamente por el nombre visible (criterio UX: es el mismo mapa que el admin ya conoce del menú lateral).
- **Qué hace**: 66 módulos seguidos, sin grupos, ordenados por la clave en inglés. Por eso «Marcas» (Brand) aparece entre «Backorder» y «CashClosing», «Clientes» (Customer) después de «Configuración del chatbot…», «Usuarios» (User) al final y «Ventas» (Sale) después de «Roles». Los 11 módulos de caja salen separados en 11 bloques.
- **Evidencia**: `shots/roles/perm-cashier.png`, `shots/roles/perm-cashier-mid.png`
- **Responsable probable**: Frontend.

### ROLES-05 · El rol «Vendedor» no puede registrar ventas
- **Severidad**: Medio
- **Tipo**: Permisos
- **Dónde**: rol «Vendedor» y el usuario Audit Vendedor
- **Pasos para reproducir**:
  1. Entrar como Audit Vendedor (`nocheblanca92+audit-roles-4@gmail.com`).
  2. Ir a Ventas: no hay «Nueva venta» ni en el menú ni en la lista ni en Ctrl+K.
- **Qué debería hacer**: por su nombre, un vendedor de mostrador vende. La descripción dice «consulta catálogo y ventas», así que puede ser una decisión tomada; aun así, el nombre lleva a error (regla del owner: permisos y no nombres).
- **Qué hace**: tiene 6 permisos, todos de «ver». No tiene «Registrar ventas». Solo consulta.
- **Evidencia**: `shots/roles/perm-vendedor-expanded.png`, `shots/roles/u4-screen_pos_ventas.png`, `shots/roles/u4-sidebar.png`
- **Responsable probable**: Por definir (owner: cambiar el nombre a «Consulta de mostrador» o darle «Registrar ventas»).

### ROLES-06 · Quien solo puede «Ver ventas» entra a «Nueva venta» por URL y recibe «Insufficient permissions» en inglés
- **Severidad**: Medio
- **Tipo**: Permisos
- **Dónde**: `/pos/ventas/nueva` (usuarios Audit Vendedor y Audit Multirol)
- **Pasos para reproducir**:
  1. Entrar como Audit Vendedor.
  2. Abrir `http://localhost:4173/pos/ventas/nueva`.
- **Qué debería hacer**: igual que «Nuevo producto», que exige «Crear productos», la pantalla de venta debería exigir «Registrar ventas» y mostrar el 403 a quien no lo tenga. El menú ya oculta la entrada a este usuario.
- **Qué hace**: la ruta solo pide «Ver ventas» (`src/app/router/index.ts:269-274`), así que se abre la pantalla completa de venta con catálogo y botones «Agregar». El borrador de venta falla (`403 POST /sales/drafts`) y aparece el aviso «Error · Insufficient permissions», en inglés. El usuario ve una caja que parece funcionar y no lo hace.
- **Evidencia**: `shots/roles/u4-route-pos_ventas_nueva.png`, `shots/roles/u6-route-pos_ventas_nueva.png`
- **Responsable probable**: Frontend (permiso de la ruta y traducción del mensaje); el texto en inglés viene del backend.

### ROLES-07 · «Asignar vendedor» aparece a quien solo puede ver ventas y falla al usarlo
- **Severidad**: Medio
- **Tipo**: Permisos
- **Dónde**: `/pos/ventas/:id` → «Datos de la venta» → «Asignar vendedor» (y ⋯ «Más acciones de la venta» → «Asignar vendedor»)
- **Pasos para reproducir**:
  1. Entrar como Audit Vendedor y abrir la venta #16.
  2. Pulsar «Asignar vendedor» y elegir a «Audit Vendedor».
- **Qué debería hacer**: ocultar o desactivar la acción a quien no tiene «Editar ventas» (según el permiso, asignar vendedor es parte de «Editar ventas», `permissions.ts`, Sale.update).
- **Qué hace**: el enlace y la opción del menú aparecen. El panel lista a **todos** los usuarios activos de la sucursal (aunque el vendedor no tenga «Ver listado de usuarios»). Al elegir uno: `403 PUT /sales/…/seller` y el aviso «Error · No se pudo asignar el vendedor.», sin decir que el motivo es la falta de permiso. La venta no cambió.
- **Evidencia**: `shots/roles/u4-sale-detail.png`, `shots/roles/u4-sale-more-actions.png`, `shots/roles/u4-sale-assign-attempt.png`
- **Responsable probable**: Frontend.

### ROLES-08 · Un usuario con dos roles ve su sucursal repetida al entrar y el saludo dice «Hola, equipo»
- **Severidad**: Medio
- **Tipo**: Funcional
- **Dónde**: `/select-tenant` (usuario Audit Multirol, roles Vendedor + repartidor en Sucursal Centro)
- **Pasos para reproducir**:
  1. Como Super Admin, en Usuarios → ⋮ → «Editar» de Audit Multirol, agregar el rol «repartidor» y «Guardar cambios».
  2. Cerrar sesión y entrar como `nocheblanca92+audit-roles-6@gmail.com`.
- **Qué debería hacer**: una sola fila «Sucursal Centro» (un usuario con un solo rol entra directo, sin esta pantalla) y el saludo con su nombre, como al Super Admin («Hola, Super Admin»).
- **Qué hace**: aparecen **dos** filas idénticas «Sucursal Centro» y el saludo dice «Hola, equipo». Al elegir la primera, los permisos son la suma de ambos roles (correcto). El selector de sucursal del menú lateral también aparece con flechas, como si hubiera más de una sucursal.
- **Evidencia**: `shots/roles/select-tenant-duplicated-64006.png`, `shots/roles/u6-sidebar.png`
- **Responsable probable**: Por definir (Backend si devuelve una membresía por rol; Frontend si debe agruparlas por sucursal).

### ROLES-09 · Sin permiso de marcas y categorías, el detalle de producto dice «Sin categoría» y «Sin marca» aunque el producto las tiene
- **Severidad**: Medio
- **Tipo**: Datos
- **Dónde**: `/pos/products/:id` con el usuario Audit Rol Mínimo (solo «Ver productos»)
- **Pasos para reproducir**:
  1. Entrar como Audit Rol Mínimo (`nocheblanca92+audit-roles-5@gmail.com`).
  2. Abrir «Acondicionador de Agua 250 ml».
- **Qué debería hacer**: mostrar la categoría «Acuario» y la marca «Tetra», como en la lista y como las ve el Vendedor (criterio: «Ver productos» incluye ver el producto completo).
- **Qué hace**: la lista sí dice Acuario/Tetra, pero el detalle muestra «Sin categoría» y «Sin marca» porque fallan `GET /categories` y `GET /brands` (403). En el mismo detalle, el panel derecho marca «✓ Categoría asignada»: la pantalla se contradice. No avisa de ningún error.
- **Evidencia**: `shots/roles/u5-product-detail.png`, `shots/roles/u4-product-detail.png` (Vendedor, sí se ven), `shots/roles/u5-route-pos_products.png`
- **Responsable probable**: Frontend (mostrar el nombre que ya viene en el producto) o Backend (que «Ver productos» incluya leer marcas y categorías).

### ROLES-10 · Con «Ver roles», el Gerente ve la lista de roles pero no puede ver qué permisos tiene cada uno
- **Severidad**: Medio
- **Tipo**: Permisos
- **Dónde**: `/admin/roles` como Audit Manager
- **Pasos para reproducir**:
  1. Entrar como Audit Manager y abrir Admin → Roles.
- **Qué debería hacer**: «Ver roles — Listar todos los roles disponibles **y los permisos que tienen**» (`permissions.ts`, Role.read). Debería poder abrir los permisos en modo lectura.
- **Qué hace**: ve nombre, tipo, cantidad de permisos y usuarios. No hay menú ⋮ ni nombre clicable: no puede saber qué permite cada rol.
- **Evidencia**: `shots/roles/u2-roles-readonly.png`, `shots/roles/u2-screen_admin_roles.png`
- **Responsable probable**: Frontend.

### ROLES-11 · Al eliminar un rol no se avisa que hay usuarios que lo tienen
- **Severidad**: Medio
- **Tipo**: UX/UI
- **Dónde**: `/admin/roles` → ⋮ → «Eliminar…»
- **Pasos para reproducir**:
  1. En «Audit Rol Mínimo» (1 usuario asignado) pulsar ⋮ → «Eliminar…». (Se canceló, no se borró.)
- **Qué debería hacer**: avisar algo como «1 usuario tiene este rol y se quedará sin estos permisos en esta sucursal». El propio permiso lo explica: «Los usuarios que lo tengan asignado pueden quedar sin permisos en esta sucursal» (`permissions.ts`, Role.delete).
- **Qué hace**: título genérico «Confirmar acción» y solo «¿Quieres eliminar el rol Audit Rol Mínimo?», con «Cancelar» y «Eliminar». No dice cuántos usuarios se afectan.
- **Evidencia**: `shots/roles/role-delete-confirm.png`
- **Responsable probable**: Frontend.

### ROLES-12 · «Crear rol» deja el rol con 0 permisos y no indica que falta asignarlos
- **Severidad**: Medio
- **Tipo**: UX/UI
- **Dónde**: `/admin/roles` → «Crear rol»
- **Pasos para reproducir**:
  1. «Crear rol» → Nombre «Audit Rol Mínimo», Descripción → «Crear rol».
- **Qué debería hacer**: llevar directo a elegir permisos, o al menos avisar «Ahora asigna los permisos del rol» (criterio UX: un rol sin permisos no sirve y la acción para asignarlos está escondida en el menú ⋮).
- **Qué hace**: el panel se cierra y el rol queda en la lista con «0» permisos. Para asignarlos hay que descubrir ⋮ → «Permisos». «Editar» solo cambia nombre y descripción. Si se asigna ese rol a un usuario en ese momento, el usuario entra sin acceso a nada.
- **Evidencia**: `shots/roles/role-create-form.png`, `shots/roles/role-create-after-submit.png`, `shots/roles/role-edit-form.png`
- **Responsable probable**: Frontend.

### ROLES-13 · En el celular, el editor de permisos corta las casillas de selección y los contadores
- **Severidad**: Medio
- **Tipo**: UX/UI
- **Dónde**: `/admin/roles` → «Permisos» a 390×844
- **Pasos para reproducir**:
  1. Abrir la pantalla en un celular (390 px de ancho), ⋮ → «Permisos» → «Expandir todo».
- **Qué debería hacer**: que cada fila quepa en la pantalla, con la casilla de selección y el «x de y» visibles.
- **Qué hace**: las filas se salen por la derecha. No se ven las casillas (círculo o ✓) ni el contador «0 de 1» de cada módulo, así que no se sabe qué está seleccionado. «Deseleccionar todo» baja a una segunda línea.
- **Evidencia**: `shots/roles/m390-role-permissions-expanded.png`, `shots/roles/m390-role-permissions.png`
- **Responsable probable**: Frontend.

### ROLES-14 · Con demasiados intentos de inicio de sesión, el error dice «Verifica credenciales»
- **Severidad**: Medio
- **Tipo**: UX/UI
- **Dónde**: `/login`
- **Pasos para reproducir**:
  1. Con varios inicios de sesión seguidos desde la misma red (durante la auditoría coincidieron varios auditores), entrar con credenciales **correctas**.
- **Qué debería hacer**: si el servidor responde «demasiados intentos» (429), decir «Demasiados intentos, espera un momento y vuelve a intentarlo» (criterio UX: no culpar al usuario de una contraseña que es correcta).
- **Qué hace**: el backend responde `429` y la pantalla dice «No se pudo iniciar sesión. Verifica credenciales.», con usuario y contraseña correctos. Un empleado pensaría que su contraseña está mal.
- **Evidencia**: `shots/roles/dbg-login.png`
- **Responsable probable**: Frontend (mensaje para 429).

### ROLES-15 · Abrir «Nueva cotización» por URL crea una cotización al instante
- **Severidad**: Medio
- **Tipo**: Datos
- **Dónde**: `/pos/cotizaciones/nueva` (Audit Manager y Super Admin)
- **Pasos para reproducir**:
  1. Como Audit Manager, abrir `http://localhost:4173/pos/cotizaciones/nueva`.
- **Qué debería hacer**: abrir un formulario vacío y crear la cotización recién cuando el usuario la guarde (criterio UX y de datos: entrar a una pantalla no debería crear registros).
- **Qué hace**: redirige a `/pos/cotizaciones/<id>` con un folio nuevo. Así se crearon **C-202612-000002** (Manager) y **C-202612-000007** (Super Admin) solo con abrir la URL. Cada visita deja un borrador vacío en la lista.
- **Evidencia**: `shots/roles/u2-route-pos_cotizaciones_nueva.png`, `shots/roles/admin-route-pos_cotizaciones_nueva.png`, `shots/roles/u2-screen_pos_cotizaciones.png`
- **Responsable probable**: Frontend (lo audita a fondo el área de cotizaciones).

### ROLES-16 · «Crear usuario» acepta un solo rol y «Editar» acepta varios, sin explicarlo
- **Severidad**: Bajo
- **Tipo**: UX/UI
- **Dónde**: `/admin/users` → «Crear usuario» (campo «Rol») vs ⋮ → «Editar» (campo «Roles»)
- **Pasos para reproducir**:
  1. «Crear usuario»: el campo «Rol» permite uno.
  2. Guardar y luego ⋮ → «Editar»: el campo «Roles» permite varios.
- **Qué debería hacer**: comportarse igual en ambos o explicar que se pueden agregar más roles después (spec: «Creation retains singular `roleId` unchanged», `odd/tasks/admin-user-email-roles.md:15`; el comportamiento es intencional, falta explicarlo en pantalla).
- **Qué hace**: no se explica. El admin no sabe que puede dar dos roles salvo que abra «Editar». La lista de roles del selector tampoco sigue un orden (Manager, Audit Rol Cajero Caja, Vendedor, repartidor, Cashier…).
- **Evidencia**: `shots/roles/users-create-form.png`, `shots/roles/user-edit-form.png`, `shots/roles/user-edit-multirole.png`, `shots/roles/user-create-role-options.png`
- **Responsable probable**: Frontend.

### ROLES-17 · Mensajes técnicos o en inglés en «Crear usuario» y en la paginación
- **Severidad**: Bajo
- **Tipo**: UX/UI
- **Dónde**: `/admin/users` → «Crear usuario»; paginación de las tablas
- **Pasos para reproducir**:
  1. «Crear usuario» → «Crear usuario» sin llenar nada.
- **Qué debería hacer**: mensajes claros en español, como «Elige un rol».
- **Qué hace**: debajo de «Rol» sale «ID de rol inválido» (jerga técnica). La etiqueta accesible del selector de rol es «Show popup» y la de los botones de paginación es «First Page / Previous Page / Next Page / Last Page» (lo oye quien usa lector de pantalla).
- **Evidencia**: `shots/roles/user-create-empty-submit.png`
- **Responsable probable**: Frontend.

### ROLES-18 · Nombres de roles mezclan inglés y español, ninguno está marcado como «Sistema» y la etiqueta «Personalizado» se corta
- **Severidad**: Bajo
- **Tipo**: UX/UI
- **Dónde**: `/admin/roles` (columna «Rol» y «Tipo») y columna «Roles» de `/admin/users`
- **Pasos para reproducir**:
  1. Abrir Admin → Roles a 1440 px.
- **Qué debería hacer**: nombres uniformes en español, los roles de fábrica identificados como tales y la etiqueta completa (criterio UX).
- **Qué hace**: «Cashier», «Manager», «repartidor» (en minúscula) y «Vendedor». Los cuatro roles de fábrica salen como «Personalizado» (la pantalla prevé «Sistema», pero ninguno lo tiene), así que el admin puede borrarlos (aparece «Eliminar…» en todos). La etiqueta se corta: «Personaliz…».
- **Evidencia**: `shots/roles/roles-list.png`, `shots/roles/users-after-create.png`
- **Responsable probable**: Backend (nombres y tipo de los roles sembrados) + Frontend (ancho de la etiqueta).

### ROLES-19 · El contador del Manager dice 121 permisos, pero solo se pueden ver 117
- **Severidad**: Bajo
- **Tipo**: Datos
- **Dónde**: `/admin/roles` → Manager → «Permisos»
- **Pasos para reproducir**:
  1. Abrir «Permisos» del Manager y sumar los «x de y» de todos los módulos.
- **Qué debería hacer**: que el pie («121 de 175 permisos seleccionados») y la columna «Permisos» coincidan con lo que se ve.
- **Qué hace**: la suma visible es 117. Los otros 4 son permisos de módulos que el editor oculta, y el admin no puede verlos ni quitarlos.
- **Evidencia**: `shots/roles/perm-manager.png`, `shots/roles/perm-manager-expanded.png`
- **Responsable probable**: Por definir (Backend: limpiar permisos obsoletos del rol; Frontend: no contarlos).

### ROLES-20 · El menú lateral arranca con los grupos cerrados aunque el usuario tenga una sola pantalla
- **Severidad**: Bajo
- **Tipo**: UX/UI
- **Dónde**: menú lateral (Audit Repartidor, Audit Rol Mínimo, Audit Vendedor en su primer ingreso)
- **Pasos para reproducir**:
  1. Entrar por primera vez como Audit Repartidor.
- **Qué debería hacer**: mostrar abiertos los grupos (el menú los declara abiertos por defecto, `navigation.registry.ts`, `defaultOpen: true`), sobre todo cuando hay una sola opción.
- **Qué hace**: el menú muestra solo «POS ⌄» cerrado. El repartidor tiene que abrirlo para ver «Rutas de entrega».
- **Evidencia**: `shots/roles/u3-landing.png`, `shots/roles/u5-landing.png`, `shots/roles/u4-landing.png`
- **Responsable probable**: Frontend.

### ROLES-21 · En modo lectura, el detalle de producto parece editable y muestra costo y margen a roles de consulta
- **Severidad**: Bajo
- **Tipo**: UX/UI
- **Dónde**: `/pos/products/:id` con Audit Vendedor y Audit Rol Mínimo
- **Pasos para reproducir**:
  1. Entrar como Audit Vendedor y abrir un producto.
- **Qué debería hacer**: un aviso «Solo lectura» o campos con aspecto claramente bloqueado. Además, decidir si un vendedor debe ver el **costo** y el **margen**.
- **Qué hace**: los campos están bloqueados (no se puede escribir, correcto), pero se ven casi como campos normales y nada explica por qué no responden. El panel derecho muestra «Costo $72.00 · Margen 44%» a roles de solo consulta.
- **Evidencia**: `shots/roles/u4-product-detail.png`, `shots/roles/u5-product-detail.png`
- **Responsable probable**: Frontend (aspecto). Por definir (owner: visibilidad del costo).

### ROLES-22 · El permiso «Decisiones pendientes» sigue en el editor aunque su pantalla ya no existe
- **Severidad**: Bajo
- **Tipo**: Permisos
- **Dónde**: `/admin/roles` → «Permisos» → «Decisiones pendientes» (asignado a Cashier y Manager)
- **Pasos para reproducir**:
  1. Abrir «Permisos» de Cashier: «Decisiones pendientes 1 de 2».
  2. Abrir `/pos/decisiones-pendientes`: redirige a Chatbot → Solicitudes.
- **Qué debería hacer**: si el módulo se reemplazó por «Solicitudes del chatbot», quitar o explicar el permiso viejo (`router/index.ts:362-363` redirige la ruta vieja).
- **Qué hace**: sigue ofrecido y asignado. Un admin no sabe si hace falta.
- **Evidencia**: `shots/roles/perm-cashier-expanded.png`
- **Responsable probable**: Por definir (Backend confirma si el permiso sigue en uso).

## No probado

- **Confirmar la apertura de un turno de caja con el Cajero**: se verificó que aparece «Abrir un turno» y el flujo «Abrir caja · Elige la caja y confirma el fondo» (`shots/roles/u1-caja-abrir-turno.png`), pero no se abrió para no interferir con las cajas «Audit Caja …» del área de caja.
- **Atender solicitudes del chatbot** con Cashier/Manager: envía WhatsApp. Solo se confirmó que la pantalla abre. No probado (envía WhatsApp; lo prueba el owner).
- **Eliminar un rol con usuarios asignados** y **eliminar usuarios**: se abrió la confirmación y se canceló, para no dejar usuarios de otros auditores sin permisos.
- **Cambiar de sucursal** con un usuario con roles en dos sucursales distintas: todos los usuarios creados están solo en Sucursal Centro.
- **Guardar cambios en los roles de fábrica** («Seleccionar todo», «Deseleccionar todo»): no se modificaron los permisos de Cashier, Manager, Vendedor ni repartidor porque otros auditores usan esos roles. Solo se guardó el rol propio «Audit Rol Mínimo».
- **Selección masiva / exportar clientes** con roles de consulta: no se encontró la casilla de selección con el script. Queda para el área de clientes.

## Datos creados

| Tipo | Nombre | Detalle |
|---|---|---|
| Rol | Audit Rol Mínimo | Sucursal Centro; descripción «Solo ver productos (auditoría)»; 1 permiso (`product:read`) |
| Usuario | Audit Cashier | `nocheblanca92+audit-roles-1@gmail.com` · rol Cashier · Sucursal Centro |
| Usuario | Audit Manager | `nocheblanca92+audit-roles-2@gmail.com` · rol Manager · Sucursal Centro |
| Usuario | Audit Repartidor | `nocheblanca92+audit-roles-3@gmail.com` · rol repartidor · Sucursal Centro |
| Usuario | Audit Vendedor | `nocheblanca92+audit-roles-4@gmail.com` · rol Vendedor · Sucursal Centro |
| Usuario | Audit Rol Mínimo | `nocheblanca92+audit-roles-5@gmail.com` · rol Audit Rol Mínimo · Sucursal Centro |
| Usuario | Audit Multirol | `nocheblanca92+audit-roles-6@gmail.com` · roles Vendedor + repartidor · Sucursal Centro |
| Cotización | C-202612-000002 | borrador vacío creado al abrir `/pos/cotizaciones/nueva` como Audit Manager (ROLES-15) |
| Cotización | C-202612-000007 | borrador vacío creado al abrir `/pos/cotizaciones/nueva` como Super Admin (ROLES-15) |

Intento sin efecto: Audit Vendedor intentó asignarse como vendedor de la venta #16 y el backend lo rechazó (403); la venta no cambió.
Contraseñas de los usuarios: solo en `/tmp/houndfe-audit/roles/users.json` (fuera del repositorio).
Scripts: `odd/audit/scripts/roles/` (`01`–`14`; `dbg-*` son de diagnóstico).
