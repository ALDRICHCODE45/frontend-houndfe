# Auditoría · Entrada, perfil, shell, tablero y RR.HH. (`auth-rrhh`)

- **Área**: auth-rrhh (T3 de `odd/tasks/system-audit.md`).
- **Pantallas cubiertas**: `/login`, `/select-tenant`, `/perfil`, `/403`, 404, shell (buscador Ctrl K, campana, tema, barra lateral, menú de usuario, selector de sucursal, memoria de última ruta, sesión/refresh, cerrar sesión), `/dashboard`, `/admin/colaboradores`, `/admin/colaboradores/:id` (8 pestañas), `/admin/colaboradores/documentos-vencer`, `/admin/colaboradores/aprobaciones-pendientes`.
- **Usuarios usados**: Super Admin (credenciales del owner, sucursal Centro y modo «(Global)»); **Audit Multi** (rol Manager en Centro y Norte); **Audit RRHH Lector** (rol propio «Audit Rol RRHH Lector»: solo lectura de RR.HH. + tablero).
- **Entorno**: preview `:4173` (build development) + backend `:3003`, base dev. Escritorio 1440×900, móvil 390×844, tema claro y oscuro.
- **Fecha**: 2026-12-05. Scripts en `odd/audit/scripts/auth-rrhh/`, capturas en `odd/audit/shots/auth-rrhh/`.

## Resumen

| Severidad | Cantidad |
| --- | --- |
| Crítico | 0 |
| Alto | 4 |
| Medio | 11 |
| Bajo | 13 |
| **Total** | **28** |

**Lo que funciona bien**

- Login con contraseña: credenciales malas y correo desconocido dan el mismo mensaje genérico (no revela si la cuenta existe). Mostrar/ocultar contraseña funciona.
- Sesión: la renovación silenciosa funciona. Con la pestaña inactiva 16,5 min (el token dura 15 min) la siguiente navegación renovó la sesión sin sacar al usuario (`session-05-after-idle.png`).
- Memoria de la última pantalla: al abrir `/` vuelve a la última sección usada, por usuario y sucursal (colaboradores, ventas, validaciones).
- Selección de sucursal: búsqueda con estado vacío, «Continuar» deshabilitado hasta elegir y aterrizaje en la primera pantalla permitida (Manager → Ventas; `/dashboard` sin permiso → 403).
- Permisos en RR.HH.: el lector no ve «Nuevo colaborador», «Editar perfil», «Subir» ni «Solicitar ausencia». La pestaña Compensación desaparece (también con `?tab=compensacion`). El motivo de una incapacidad sale como «Motivo médico reservado». `/admin/users` → 403.
- Tablero: los 8 importes cuadran 1 a 1 con el backend y con la lista de ventas (suma de los 10 tickets de diciembre = $7,952.64). La serie diaria cuadra día por día, en horario de Ciudad de México. Para un usuario sin `read:Sale` no se piden ni se muestran los paneles de ventas.
- Ausencias: solicitar → aparece en «Validaciones pendientes» → aprobar desde la bandeja y rechazar desde la ficha. El saldo se recalcula (Usadas 3, Disponibles 9).
- PIN de autorización: valida que coincidan, que tenga de 4 a 6 dígitos y la contraseña actual, con mensajes claros en español. «Avisos por correo» se guarda al instante y sigue así al recargar.
- Buscador Ctrl K: acciones, páginas, sucursales y tema. Coincidencia exacta por folio, y Enter abre la venta.
- Sin desbordes horizontales en 390 px en ninguna pantalla del área. El tema oscuro es legible en el tablero, en colaboradores y en el perfil.

## Hallazgos

### AUTH-RRHH-01 · La fecha de ingreso solo acepta hoy o fechas futuras y luego no se puede corregir
- **Severidad**: Alto
- **Tipo**: Funcional / Datos
- **Dónde**: `/admin/colaboradores` → «Nuevo colaborador» → «Fecha de ingreso»; `/admin/colaboradores/:id` → «Editar perfil»
- **Pasos para reproducir**:
  1. Colaboradores → «Nuevo colaborador».
  2. Abrir «Elegir fecha de ingreso».
  3. Intentar elegir cualquier día anterior a hoy (por ejemplo, 1 dic 2026).
  4. Crear con fecha de hoy y abrir «Editar perfil».
- **Qué debería hacer**: permitir registrar a una persona que ya trabaja (fecha de ingreso pasada, como los colaboradores existentes de 2020–2023) y poder corregir un error de captura (criterio UX/negocio: la antigüedad y las vacaciones dependen de esta fecha).
- **Qué hace**: los días anteriores a hoy salen deshabilitados (en el DOM, 2026-11-29…2026-12-04 con `data-disabled`) y no se puede retroceder de mes a fechas válidas. En «Editar colaborador» la fecha aparece como «5 dic 2026 (no editable)». Resultado: todo colaborador dado de alta desde la pantalla queda con antigüedad «< 1 año, desde hoy», sin forma de arreglarlo.
- **Evidencia**: `shots/auth-rrhh/colab-c1-04-date-popover.png`, `shots/auth-rrhh/edit-01-open.png`, `shots/auth-rrhh/det-audit-colaborador-1-01-Resumen.png`
- **Responsable probable**: Frontend (el selector de fecha compartido cae a «hoy» como mínimo cuando la pantalla pasa «sin mínimo»; el mismo caso ya se corrigió para la fecha de nacimiento, ver `docs/redesign/employee-birthdate-verification.md`). Por definir si el backend también bloquea editar la fecha de ingreso.

### AUTH-RRHH-02 · Ninguna otra fecha de RR.HH. permite el pasado (incapacidades, sueldos, puestos, bajas, documentos vencidos)
- **Severidad**: Alto
- **Tipo**: Funcional
- **Dónde**: ficha del colaborador → «Solicitar ausencia» (Fecha inicio), «Nuevo ajuste» (Fecha de vigencia), «Nuevo» posición (Fecha de vigencia), «Subir» documento (Fecha de vencimiento); lista → «Dar de baja…» (Fecha de baja)
- **Pasos para reproducir**:
  1. Ficha de «Audit Colaborador 1» → Ausencias → «Solicitar ausencia» → Tipo «Enfermedad» → abrir «Fecha inicio».
  2. Repetir en Compensación → «Nuevo ajuste» → «Elegir fecha».
  3. Repetir en «Dar de baja…» → «Elegir fecha de baja».
- **Qué debería hacer**: registrar hechos ya ocurridos: una incapacidad de ayer, un aumento retroactivo, la baja de alguien que dejó de venir, o subir un documento ya vencido para que aparezca en «Documentos por vencer» (criterio de negocio).
- **Qué hace**: en los cinco calendarios, los días anteriores al 5 dic 2026 salen deshabilitados (medido: 2026-11-29…2026-12-04 deshabilitados en todos).
- **Evidencia**: `shots/auth-rrhh/past-01-ausencia-enfermedad-calendar.png`, `shots/auth-rrhh/past-02-sueldo-calendar.png`, `shots/auth-rrhh/term-01-dialog.png`
- **Responsable probable**: Frontend (mismo selector de fecha que en AUTH-RRHH-01; las pantallas pasan «sin mínimo» y el componente lo interpreta como «hoy»).

### AUTH-RRHH-03 · «Editar perfil» no guarda si «Tipo de documento» está vacío (error técnico en inglés y lejos del botón)
- **Severidad**: Alto
- **Tipo**: Funcional / UX/UI
- **Dónde**: `/admin/colaboradores/:id` → «Editar perfil» → «Guardar cambios»
- **Pasos para reproducir**:
  1. Abrir un colaborador recién creado (sin documento de identidad).
  2. «Editar perfil» → cambiar cualquier dato (por ejemplo, el horario) → «Guardar cambios».
- **Qué debería hacer**: guardar, porque «Tipo de documento» es opcional. Si algo falla, el mensaje debe estar en español y junto al campo visible.
- **Qué hace**: no envía nada (no sale ninguna petición) y el panel queda abierto, aparentemente sin reacción. Arriba, fuera de la vista, aparece: «Invalid enum value. Expected 'INE' | 'PASSPORT' | 'DRIVER_LICENSE' | 'MILITARY_ID' | 'OTHER', received ''». Solo al elegir «INE» se guarda (PATCH 200).
- **Evidencia**: `shots/auth-rrhh/edit-04-after-save.png`, `shots/auth-rrhh/edit-05-enum-error.png`
- **Responsable probable**: Frontend (la validación del formulario trata el «sin elegir» como un valor inválido).

### AUTH-RRHH-04 · «Subir CV» siempre falla
- **Severidad**: Alto
- **Tipo**: Funcional
- **Dónde**: `/admin/colaboradores/:id?tab=cv` → «Subir CV»
- **Pasos para reproducir**:
  1. Pestaña CV → «Subir CV» → elegir un PDF válido.
- **Qué debería hacer**: subir el archivo y mostrar «Descargar / Reemplazar».
- **Qué hace**: muestra «No se pudo subir el CV. Verifica el archivo e inténtalo de nuevo.». El backend responde 404 a `POST /files/upload` (la ruta no existe). El mismo PDF sí se sube en Documentos.
- **Evidencia**: `shots/auth-rrhh/cv-01-after.png`
- **Responsable probable**: Frontend + Backend (contrato: la pantalla usa una ruta de subida genérica que el backend no expone).

### AUTH-RRHH-05 · Mensajes de validación en inglés y técnicos en los formularios de RR.HH.
- **Severidad**: Medio
- **Tipo**: UX/UI
- **Dónde**: «Nuevo colaborador», «Agregar contacto de emergencia», «Registrar ajuste de sueldo», «Solicitar ausencia», «Dar de baja…», respuesta del backend al crear
- **Pasos para reproducir**:
  1. «Nuevo colaborador» → «Crear colaborador» sin datos.
  2. Escribir «correo-malo» en correo, «abc» en teléfono y «-5» en días de vacaciones → «Crear colaborador».
  3. Crear otro colaborador con un número de empleado repetido (AUD-RRHH-1).
- **Qué debería hacer**: mensajes en español y claros junto a cada campo («Escribe el nombre», «Correo no válido», «El número de empleado ya existe») (criterio UX; el resto de la app sí usa español).
- **Qué hace**: «String must contain at least 1 character(s)» (en nombre, apellido, número de empleado, fecha, motivo…), «Invalid email», «Required» para «-5» (que no está vacío). El teléfono «abc» se acepta sin error. En el contacto de emergencia sale un solo «String must contain…» debajo del correo opcional, sin decir qué campo falta. El número repetido muestra el aviso del servidor en inglés: «Employee number "AUD-RRHH-1" already exists in this tenant» (y el aviso tapa el botón «Crear colaborador»).
- **Evidencia**: `shots/auth-rrhh/colab-c1-02-empty-validation.png`, `shots/auth-rrhh/colab-c1-03-invalid-values.png`, `shots/auth-rrhh/contact-01-empty-validation.png`, `shots/auth-rrhh/term-02-empty-submit.png`, `shots/auth-rrhh/colab-06-duplicate-number.png`
- **Responsable probable**: Frontend (mensajes por defecto de la librería de validación) + Backend (texto del error de duplicado).

### AUTH-RRHH-06 · «Tipo de contrato» y «Modalidad» muestran «Seleccionar» pero se guardan como «Indefinido» y «Presencial»
- **Severidad**: Medio
- **Tipo**: Datos
- **Dónde**: «Nuevo colaborador» → Datos de empleo
- **Pasos para reproducir**:
  1. Crear un colaborador sin tocar «Tipo de contrato» ni «Modalidad» (ambos muestran «Seleccionar»).
  2. Abrir su ficha → pestaña Laboral.
- **Qué debería hacer**: guardar «sin dato» o exigir que se elija (no inventar el tipo de contrato).
- **Qué hace**: la ficha muestra «Tipo de contrato: Indefinido» y «Modalidad: Presencial».
- **Evidencia**: `shots/auth-rrhh/colab-c1-05-filled.png`, `shots/auth-rrhh/det-audit-colaborador-1-03-Laboral.png`
- **Responsable probable**: Por definir (valores por defecto en el formulario o en el backend).

### AUTH-RRHH-07 · El buscador de colaboradores no encuentra por nombre completo
- **Severidad**: Medio
- **Tipo**: Funcional
- **Dónde**: `/admin/colaboradores` → «Buscar colaborador…» (también la bandeja de validaciones)
- **Pasos para reproducir**:
  1. Escribir «Luis Andrade».
  2. Escribir «Luis» o «Andrade».
- **Qué debería hacer**: encontrar a la persona escribiendo nombre y apellido (lo más natural).
- **Qué hace**: «Luis Andrade» → «Ningún resultado para «Luis Andrade»»; «Luis» o «Andrade» → 1 resultado. Lo mismo con «Audit Colaborador 1».
- **Evidencia**: `shots/auth-rrhh/colab-05-search-fullname.png`, `shots/auth-rrhh/colab-07-search-full-seeded.png`
- **Responsable probable**: Backend (la búsqueda compara cada campo por separado).

### AUTH-RRHH-08 · Un cambio de puesto con fecha futura se aplica hoy
- **Severidad**: Medio
- **Tipo**: Datos
- **Dónde**: ficha → Compensación → «Historial de posiciones» → «Nuevo»
- **Pasos para reproducir**:
  1. Registrar el puesto «Cajero» con fecha de vigencia 6 dic 2026 (hoy es 5 dic).
  2. Ver la pestaña Laboral y el encabezado.
- **Qué debería hacer**: seguir mostrando el puesto actual hasta la fecha de vigencia.
- **Qué hace**: «Puesto actual: Cajero» y el encabezado «Cajero · Tienda Centro» desde ese momento.
- **Evidencia**: `shots/auth-rrhh/comp-03-after.png`, `shots/auth-rrhh/m-04-detalle.png`
- **Responsable probable**: Backend (actualiza el puesto al registrar el cambio).

### AUTH-RRHH-09 · Vacaciones: se pueden pedir más días de los disponibles y se cuentan días naturales
- **Severidad**: Medio
- **Tipo**: Funcional / Datos
- **Dónde**: ficha → Ausencias → «Solicitar ausencia»
- **Pasos para reproducir**:
  1. Con saldo de 12 días, pedir Vacaciones del 7 al 9 dic y del 14 al 25 dic.
- **Qué debería hacer**: avisar o bloquear cuando la solicitud supera el saldo, y contar los días hábiles (en México las vacaciones son días laborables; el 25 dic es feriado) (criterio de negocio; Por definir con el owner).
- **Qué hace**: acepta ambas. El saldo queda «Asignadas 12 · Pendientes 15 · Disponibles 12» (los disponibles no restan lo pendiente). «14 dic – 25 dic» cuenta «12 días», con el fin de semana y el 25 dic incluidos.
- **Evidencia**: `shots/auth-rrhh/timeoff-01-list.png`
- **Responsable probable**: Por definir (regla de negocio; backend calcula los días).

### AUTH-RRHH-10 · Tablero: «Ventas netas» es mayor que «Ventas brutas» sin explicación
- **Severidad**: Medio
- **Tipo**: Datos / UX/UI
- **Dónde**: `/dashboard` → héroe «Ventas netas» y tarjeta «Ventas brutas»
- **Pasos para reproducir**:
  1. Abrir el tablero en Sucursal Centro, «Este mes».
- **Qué debería hacer**: que un dueño entienda la relación entre las cifras (normalmente netas ≤ brutas) o ver una ayuda que diga qué incluye cada una (`odd/tasks/dashboard-analytics-redesign.md:64` pide «clear section rhythm»; criterio UX).
- **Qué hace**: «Ventas netas $7,952.64» frente a «Ventas brutas $7,837.00» (respuesta del backend: 795264 contra 783700 centavos). El 2 dic: netas $1,281.14 y brutas $912.00. Las netas cuadran con la suma de los totales de los tickets, que incluyen el envío, y las brutas no. No hay ninguna nota que lo explique.
- **Evidencia**: `shots/auth-rrhh/dash-01-full.png`, `shots/auth-rrhh/shell-01-landing.png`
- **Responsable probable**: Por definir (definición de «brutas» en el backend + rótulo o ayuda en el frontend).

### AUTH-RRHH-11 · Tablero: el periodo personalizado usa «Hasta (excluyente)» y elegir un solo día da error
- **Severidad**: Medio
- **Tipo**: UX/UI
- **Dónde**: `/dashboard` → botón de calendario «Personalizar periodo»
- **Pasos para reproducir**:
  1. Abrir «Personalizar periodo» con «Este mes» activo.
  2. Ver que «Hasta (excluyente)» dice 6/12/2026 aunque el encabezado dice «1 dic – 5 dic 2026».
  3. Elegir «Hasta» = 1 dic (querer ver solo el 1 de diciembre).
- **Qué debería hacer**: elegir «desde» y «hasta» como lo haría cualquier persona (ambos incluidos) (criterio UX para usuarios no técnicos).
- **Qué hace**: hay que elegir el día siguiente para ver un día. Con el mismo día sale «El rango no es válido…», el encabezado cambia a texto técnico «2026-12-01 → 2026-12-01», desaparecen todas las cifras, el título se parte en dos líneas y el mensaje queda cortado detrás del calendario abierto.
- **Evidencia**: `shots/auth-rrhh/dash-05-invalid-range.png`, `shots/auth-rrhh/dash-09-after-invalid-closed.png`
- **Responsable probable**: Frontend.

### AUTH-RRHH-12 · Tablero: «Ventas con deuda» y «Reembolsos pendientes» no siguen el periodo y contradicen las tarjetas
- **Severidad**: Medio
- **Tipo**: UX/UI
- **Dónde**: `/dashboard` → paneles inferiores
- **Pasos para reproducir**:
  1. Tablero, «Este mes».
- **Qué debería hacer**: dejar claro qué periodo cubre cada bloque (por ejemplo, «Todas las fechas»), o filtrar por el periodo elegido.
- **Qué hace**: «Deuda pendiente $0.00» y «Obligaciones de reembolso pendientes $0.00» en las tarjetas del mes, mientras el panel «Ventas con deuda» lista 5 ventas de noviembre (por ejemplo, $1,599.00, «Vence 21/11/2026») y «Reembolsos pendientes» lista 3 (uno de $16,611.70 del 4 nov). Nada indica que esos paneles no son del mes. Las deudas ya vencidas no tienen marca de «vencida».
- **Evidencia**: `shots/auth-rrhh/dash-07-panels.png`, `shots/auth-rrhh/dash-01-full.png`
- **Responsable probable**: Frontend (rótulos o composición; los datos son correctos).

### AUTH-RRHH-13 · Tablero en modo «(Global)» del superadmin muestra «sin actividad» en lugar de pedir una sucursal
- **Severidad**: Medio
- **Tipo**: UX/UI / Datos
- **Dónde**: selector de sucursal → «(Global)» → `/dashboard`
- **Pasos para reproducir**:
  1. Como Super Admin, en el selector de sucursal elegir «(Global)».
  2. Abrir Resumen.
- **Qué debería hacer**: decir que el tablero es por sucursal y pedir elegir una, o mostrar el total real de todas.
- **Qué hace**: «Sin actividad en el periodo», «No hay ventas confirmadas en el periodo», «No hay ventas con deuda pendiente», «No hay reembolsos pendientes», aunque Centro tiene $7,952.64 y 3 reembolsos pendientes. Además desaparece la campana.
- **Evidencia**: `shots/auth-rrhh/dash-10-branch-_Global_.png`
- **Responsable probable**: Frontend.

### AUTH-RRHH-14 · Al bloquear por demasiados intentos, el login dice «Verifica credenciales»
- **Severidad**: Medio
- **Tipo**: UX/UI
- **Dónde**: `/login` → «Ingresar»
- **Pasos para reproducir**:
  1. Hacer varios inicios de sesión seguidos desde la misma red (en la auditoría pasó con logins legítimos de varios auditores).
  2. Ingresar con la contraseña correcta.
- **Qué debería hacer**: decir que hay demasiados intentos y cuánto esperar (el backend responde 429 «Too Many Requests»). Patrón ya definido para el OTP en `odd/tasks/email-login-otp.md:16`.
- **Qué hace**: con la contraseña correcta muestra «No se pudo iniciar sesión. Verifica credenciales.». La persona cree que se equivocó de contraseña y lo vuelve a intentar, lo que alarga el bloqueo.
- **Evidencia**: `shots/auth-rrhh/login-08-rate-limited.png`
- **Responsable probable**: Frontend.

### AUTH-RRHH-15 · No hay forma de recuperar ni de cambiar la contraseña
- **Severidad**: Medio
- **Tipo**: UX/UI / Funcional
- **Dónde**: `/login` y `/perfil`
- **Pasos para reproducir**:
  1. Abrir el login: no hay «¿Olvidaste tu contraseña?».
  2. Abrir Mi perfil: Cuenta solo muestra nombre y correo.
- **Qué debería hacer**: permitir que un empleado recupere o cambie su propia contraseña (criterio UX; hoy depende de que un administrador la cambie).
- **Qué hace**: no existe ninguna de las dos opciones.
- **Evidencia**: `shots/auth-rrhh/login-01-initial.png`, `shots/auth-rrhh/perfil-01-full.png`
- **Responsable probable**: Por definir (funcionalidad nueva frontend + backend).

### AUTH-RRHH-16 · Sesión vencida: vuelve al login sin avisar por qué
- **Severidad**: Bajo
- **Tipo**: UX/UI
- **Dónde**: cualquier pantalla con la sesión ya inválida
- **Pasos para reproducir**:
  1. Con la sesión invalidada (tokens inválidos), usar cualquier botón del sistema.
- **Qué debería hacer**: mostrar «Tu sesión terminó, vuelve a entrar».
- **Qué hace**: aparece el login vacío (con `?redirect=` a la pantalla anterior), sin ningún mensaje.
- **Evidencia**: `shots/auth-rrhh/session-02-expired.png`
- **Responsable probable**: Frontend.

### AUTH-RRHH-17 · Al elegir sucursal, un usuario normal ve «Hola, equipo» y no su correo
- **Severidad**: Bajo
- **Tipo**: UX/UI
- **Dónde**: `/select-tenant`
- **Pasos para reproducir**:
  1. Entrar como «Audit Multi» (2 sucursales).
- **Qué debería hacer**: saludar por el nombre y mostrar «Sesión iniciada como …», igual que con el Super Admin.
- **Qué hace**: «Hola, equipo» y no aparece la línea del correo (con el Super Admin sí: «Hola, Super Admin» + correo).
- **Evidencia**: `shots/auth-rrhh/multi-02-select-tenant.png`, `shots/auth-rrhh/login-07-after-login.png`
- **Responsable probable**: Frontend (antes de elegir sucursal no tiene los datos del usuario).

### AUTH-RRHH-18 · Buscador: la fecha de una venta no es la misma que en el tablero y los pedidos muestran un código largo como guía
- **Severidad**: Bajo
- **Tipo**: Datos / UX/UI
- **Dónde**: Ctrl K → buscar un folio
- **Pasos para reproducir**:
  1. Buscar «A-202612-000007».
  2. Comparar con «Ventas recientes» del tablero.
  3. Buscar «A-202612-000010».
- **Qué debería hacer**: la misma fecha que en el resto del sistema (la de la venta confirmada) y la guía en un formato legible.
- **Qué hace**: el buscador dice «3 dic, 11:22» (fecha de creación del ticket) y el tablero «4 dic, 03:22» (confirmación). En el pedido 000010 el subtítulo dice «Paquetería · Treggo · 2ac96253-8c37-4be2-a9f9-1dae1d0c1c37».
- **Evidencia**: `shots/auth-rrhh/search-09-folio-000007.png`, `shots/auth-rrhh/search-04-folio.png`, `shots/auth-rrhh/dash-07-panels.png`
- **Responsable probable**: Frontend (qué fecha muestra) + Por definir (formato de la guía de Treggo).

### AUTH-RRHH-19 · Buscador: el conteo «3 resultados» contradice «Productos · 23»
- **Severidad**: Bajo
- **Tipo**: UX/UI
- **Dónde**: Ctrl K → «croqueta»
- **Pasos para reproducir**:
  1. Buscar «croqueta».
- **Qué debería hacer**: un solo número claro («3 de 23 productos»).
- **Qué hace**: «3 resultados: 3 productos» arriba y «Productos · 23 · Ver los 23» en el grupo.
- **Evidencia**: `shots/auth-rrhh/search-03-croqueta.png`
- **Responsable probable**: Frontend.

### AUTH-RRHH-20 · El área principal no está marcada para lectores de pantalla
- **Severidad**: Bajo
- **Tipo**: UX/UI (accesibilidad)
- **Dónde**: shell de todas las pantallas
- **Pasos para reproducir**:
  1. Abrir cualquier pantalla y contar las regiones de la página (inspección del DOM).
- **Qué debería hacer**: tener una región principal (`main`) para saltar el menú (criterio de accesibilidad básica).
- **Qué hace**: 0 regiones `main`, 5 cabeceras y 2 menús de navegación. También hay dos botones con el mismo nombre «Colapsar barra lateral».
- **Evidencia**: `shots/auth-rrhh/shell-01-landing.png` (medición con el script `07-shell2.mjs`)
- **Responsable probable**: Frontend.

### AUTH-RRHH-21 · Login: errores rojos con solo pasar por los campos y sin foco visible en «Mostrar contraseña»
- **Severidad**: Bajo
- **Tipo**: UX/UI
- **Dónde**: `/login`
- **Pasos para reproducir**:
  1. Abrir el login y pulsar Tab tres veces sin escribir.
- **Qué debería hacer**: validar al enviar, con el mensaje «Escribe tu correo» si está vacío, y mostrar el foco en cada control.
- **Qué hace**: aparecen «Email inválido» y «La contraseña debe tener al menos 8 caracteres» sin haber escrito nada. «Email inválido» sale también con el campo vacío. El botón del ojo enfocado no muestra borde de foco.
- **Evidencia**: `shots/auth-rrhh/login-09-focus-visible.png`, `shots/auth-rrhh/login-02-empty.png`
- **Responsable probable**: Frontend.

### AUTH-RRHH-22 · Al cerrar sesión, el login conserva la última pantalla del usuario anterior
- **Severidad**: Bajo
- **Tipo**: UX/UI / Permisos
- **Dónde**: menú de usuario → «Cerrar sesión»
- **Pasos para reproducir**:
  1. En `/admin/colaboradores`, cerrar sesión.
- **Qué debería hacer**: llevar a `/login` limpio (en una caja compartida, la siguiente persona no debería caer en la pantalla del anterior).
- **Qué hace**: la dirección queda `/login?redirect=/admin/colaboradores`. Además, tras salir se siguen disparando consultas al servidor que fallan con 401 (`/admin/employees/...`).
- **Evidencia**: `shots/auth-rrhh/session-03-after-logout.png`
- **Responsable probable**: Frontend.

### AUTH-RRHH-23 · Campana: cada aviso muestra dos estados a la vez y el vacío se repite
- **Severidad**: Bajo
- **Tipo**: UX/UI
- **Dónde**: campana → «Notificaciones»
- **Pasos para reproducir**:
  1. Abrir la campana con avisos de solicitudes ya cerradas.
  2. Elegir «Sin leer» sin avisos pendientes.
- **Qué debería hacer**: que quede claro cuál es el estado actual.
- **Qué hace**: «Nueva solicitud» con las etiquetas «Nueva» y «Cerrada» juntas, o «Solicitud por vencer» con «Por vencer», «Por escalamiento» y «Cerrada». En «Sin leer» aparecen a la vez «Todo leído · No tienes avisos sin leer.» y «No hay avisos sin leer.».
- **Evidencia**: `shots/auth-rrhh/notif-01-open.png`, `shots/auth-rrhh/notif-02-unread.png`
- **Responsable probable**: Frontend.

### AUTH-RRHH-24 · Tablero: detalles de copia y diseño
- **Severidad**: Bajo
- **Tipo**: UX/UI
- **Dónde**: `/dashboard`
- **Pasos para reproducir**:
  1. Elegir «Hoy».
  2. Abrir «Ver datos en tabla».
  3. Ver el tablero en 390 px.
- **Qué debería hacer**: fechas legibles y presets completos.
- **Qué hace**: «Hoy» muestra «5 dic – 5 dic 2026». La tabla alternativa usa fechas técnicas «2026-12-01». En móvil el preset «Mes anterior» queda cortado fuera de la pantalla. Las filas de «Ventas recientes» no se pueden abrir: al hacer clic no pasa nada. Es intencional según `odd/tasks/dashboard-operational-insights.md:37`, pero no hay forma de ir desde ahí a la venta.
- **Evidencia**: `shots/auth-rrhh/dash-03-hoy-empty.png`, `shots/auth-rrhh/dash-06-table.png`, `shots/auth-rrhh/m-02-dashboard.png`
- **Responsable probable**: Frontend.

### AUTH-RRHH-25 · Colaborador sin sueldo registrado muestra «Sueldo actual $0.00»
- **Severidad**: Bajo
- **Tipo**: UX/UI
- **Dónde**: ficha → Resumen y Compensación
- **Pasos para reproducir**:
  1. Abrir un colaborador recién creado.
- **Qué debería hacer**: «Sin sueldo registrado».
- **Qué hace**: «Sueldo actual $0.00 MXN», como si ganara cero.
- **Evidencia**: `shots/auth-rrhh/det-audit-colaborador-1-01-Resumen.png`
- **Responsable probable**: Frontend.

### AUTH-RRHH-26 · Fechas sin año en «Validaciones pendientes» y «Documentos por vencer»
- **Severidad**: Bajo
- **Tipo**: UX/UI
- **Dónde**: `/admin/colaboradores/aprobaciones-pendientes`, `/admin/colaboradores/documentos-vencer`
- **Pasos para reproducir**:
  1. Abrir ambas bandejas.
- **Qué debería hacer**: mostrar el año cuando la fecha no es del año en curso o ya pasó.
- **Qué hace**: «5 jun», «10 ago – 14 ago» (solicitudes de hace meses que siguen pendientes) y «15 jun». No se sabe de qué año son.
- **Evidencia**: `shots/auth-rrhh/approvals-01-tray.png`, `shots/auth-rrhh/docsv-01-default.png`
- **Responsable probable**: Frontend.

### AUTH-RRHH-27 · Mi perfil: las líneas de la tarjeta «Cuenta» no están alineadas
- **Severidad**: Bajo
- **Tipo**: UX/UI
- **Dónde**: `/perfil` → Cuenta
- **Pasos para reproducir**:
  1. Abrir Mi perfil.
- **Qué debería hacer**: separadores alineados entre etiqueta y valor.
- **Qué hace**: los separadores de «Nombre/Correo» y de sus valores están a alturas distintas. La fila «Avisos del navegador» tiene otro margen interno que las filas de arriba.
- **Evidencia**: `shots/auth-rrhh/perfil-01-full.png`
- **Responsable probable**: Frontend.

### AUTH-RRHH-28 · Un enlace de colaborador mal formado dice «No se pudo cargar» en vez de «No encontramos al colaborador»
- **Severidad**: Bajo
- **Tipo**: UX/UI
- **Dónde**: `/admin/colaboradores/no-es-uuid`
- **Pasos para reproducir**:
  1. Abrir `/admin/colaboradores/no-es-uuid`.
  2. Abrir `/admin/colaboradores/00000000-0000-0000-0000-000000000000`.
- **Qué debería hacer**: el mismo «No encontramos al colaborador» en ambos casos.
- **Qué hace**: el segundo muestra el estado correcto. El primero dice «No se pudo cargar el colaborador» con «Reintentar» (que nunca funcionará; el backend responde 400).
- **Evidencia**: `shots/auth-rrhh/err-03-employee-bad-id.png`, `shots/auth-rrhh/err-02-employee-missing.png`
- **Responsable probable**: Frontend.

## Observado fuera del área (para el auditor de Admin)

- `/admin/users` → «Crear usuario»: si se pulsa «Crear usuario» con el formulario vacío, después el selector «Rol» ya no se abre (ni con clic ni con teclado). Para crear el usuario hubo que reabrir el panel y elegir el rol antes de enviar. El error del rol vacío dice «ID de rol inválido» y el botón del selector se anuncia como «Show popup» (`shots/auth-rrhh/users-03-create-empty-validation.png`, `shots/auth-rrhh/users-04a-role-open.png`).
- `/admin/roles` → «Permisos»: muchos grupos tienen nombre en inglés o técnico («Analytics», «Backorder», «CashClosing», «Quotation», «SaleRefund») y cada permiso muestra su código interno (`employeetimeoff:read`) (`shots/auth-rrhh/role-03-perms.png`).

## No probado

- **Segundo paso por código al correo (OTP)**: en este entorno local no se pide para nadie (ni para el Super Admin ni para «Audit Multi»), aunque `odd/tasks/email-login-otp.md:5` lo declara obligatorio. Tampoco podríamos leer el código en el buzón. Falta confirmar si producción lo exige.
- **Correos reales** («Avisos por correo»): solo se probó que la preferencia se guarda. No se verificó la llegada de correos.
- **Avisos del navegador y sonido**: el navegador automatizado bloquea los permisos de notificación.
- **Llegada de avisos en tiempo real a la campana**: no se generó ningún evento nuevo (los avisos de chatbot mandan WhatsApp y no se tocaron).
- **Acciones masivas de la lista** (baja/reactivación en lote): la casilla de selección no respondió al clic automatizado. No se insistió para no dar de baja datos ajenos.
- **Editar y borrar un contacto de emergencia, descargar y borrar un documento, «Cancelar solicitud» de ausencia, tooltip del organigrama**: no hubo tiempo.
- **Caducidad real del token de actualización** (días) y cierre por inactividad largo: solo se probaron 16,5 min.
- **Notificaciones del chatbot**: se abrió la campana y un aviso de reposición (solo navegación). No se abrió ninguna solicitud del chatbot ni se hizo nada que envíe WhatsApp.

## Datos creados

| Tipo | Nombre / identificador | Detalle |
| --- | --- | --- |
| Usuario | Audit Multi · `nocheblanca92+audit-auth-rrhh-1@gmail.com` | Rol Manager en Sucursal Centro + miembro (Manager) de Sucursal Norte. PIN de autorización creado. «Avisos por correo» se apagó y se volvió a encender. |
| Usuario | Audit RRHH Lector · `nocheblanca92+audit-auth-rrhh-2@gmail.com` | Sucursal Centro, rol «Audit Rol RRHH Lector». |
| Rol | Audit Rol RRHH Lector (Sucursal Centro) | Permisos: analytics:read, employee:read, employeedocument:read, employeeemergencycontact:read, employeetimeoff:read. |
| Membresía | Audit Multi → Sucursal Norte | Agregada en `/admin/tenants/0d63bf4d-c72d-40a0-85ad-bebbc9bc933f/members`. |
| Colaborador | Audit Colaborador 1 · nº AUD-RRHH-1 · id `baed6292-eb30-4cb6-8e55-f991fe0559bc` | Correo `nocheblanca92+audit-auth-rrhh-11@gmail.com`. Editado: nacimiento 15/12/1996, INE AUDT900101HDFRRR01, domicilio «Av. Auditoría 100», horario y responsabilidades. |
| Contacto de emergencia | Audit Contacto Emergencia (de Audit Colaborador 1) | Hermana, `nocheblanca92+audit-auth-rrhh-20@gmail.com`. |
| Sueldo | Audit Colaborador 1 | $12,500.50 MXN vigente 5 dic 2026, «Sueldo inicial (Audit)». |
| Posición | Audit Colaborador 1 | «Cajero», Tienda Centro, vigente 6 dic 2026. |
| Documento | «Contrato Audit (vence 20/12)» (de Audit Colaborador 1) | Categoría Contrato, vence 20 dic 2026. |
| Ausencias | Audit Colaborador 1 | Vacaciones 7–9 dic (aprobada); Enfermedad 10 dic (pendiente); Vacaciones 14–25 dic (rechazada). |
| Colaborador | Audit Colaborador 2 · nº AUD-RRHH-2 | Correo `nocheblanca92+audit-auth-rrhh-12@gmail.com`. Dado de baja (5 dic, «Audit: baja de prueba») y reactivado. |

Las contraseñas de los usuarios Audit están solo en `/tmp/houndfe-audit/auth-rrhh/` (fuera del repo).
