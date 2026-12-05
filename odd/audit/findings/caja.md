# Auditoría · Caja

- **Área**: `caja`
- **Pantallas cubiertas**: `/pos/caja` «Caja» (Tu turno, Sesiones de la sucursal / Mis sesiones, Administrar cajas, línea de tiempo con Abrir caja, Vender y registrar entradas o salidas, Iniciar conteo, Declarar a ciegas, Entregar el efectivo, Verificar el conteo, Liberar el cajón, Cerrar caja, Corte de caja, Cortes, PDF), `/pos/caja/recepciones` «Recepciones de caja», y la parte de caja del cobro en `/pos/ventas/nueva` (selector «Sesión de caja»). De apoyo: `/admin/roles`, `/admin/users` (alta de roles y usuarios), `/pos/ventas/:id`.
- **Usuarios usados**: Audit Cajero (rol «Audit Rol Cajero Caja»: vende, abre, cuenta, entradas/salidas, declara entregas; **sin** CashVerification ni lectura/recepción de entregas ni cortes), Audit Supervisor (rol «Audit Rol Supervisor Caja»: cajas, sesiones, auditoría, verificación, entregas, cortes), Super Admin (solo para verificar/recibir/cerrar la sesión que abrió el supervisor). Sucursal Centro.
- **Entorno**: preview :4173 (modo development), API :3003, base dev. 1440×900 claro, 390×844 en pantallas principales, oscuro en dos pantallas.
- **Fecha**: 2026-12-05 (todas las horas en hora de Ciudad de México).

## Resumen

| Severidad | Cantidad |
|---|---|
| Crítico | 0 |
| Alto | 2 |
| Medio | 17 |
| Bajo | 7 |

**Lo que funciona bien** (verificado de punta a punta en 4 ciclos completos, dos con diferencia):
- Las cuentas cuadran. Ciclo 1: fondo $500.00 + efectivo de ventas $124.00 ($200.00 recibidos − $76.00 de cambio) + $100.00 + entrada $200.00 − salida $50.50 = **esperado $873.50**; declarado $863.50 → **−$10.00 faltante**. Lo esperado por canal (Tarjeta de débito $249.00, Transferencia SPEI $149.00) también es correcto. Ciclo 2: sobrante +$5.00 bien calculado.
- Las 3 ventas cobradas con «Sesión de caja = Audit Caja A» quedaron ligadas a la sesión, incluidos el pago mixto (efectivo + SPEI) y el cambio entregado.
- Montos en pesos con formato MXN (`$1,500.00`) en toda la sección; los importes se escriben en pesos (nunca en centavos); la validación rechaza vacío, negativos, letras y más de 2 decimales.
- Conteo ciego real: el cajero no ve ventas, esperado ni movimientos hasta declarar; tras una entrada o salida solo ve la confirmación de esa última («Entrada de $200.00 registrada a las 08:54 a.m. · …»).
- Contador de denominaciones con «Coincide con Efectivo»; el resumen de errores bloquea un canal vacío (el cero debe ser explícito).
- Reglas de personas respetadas: el cajero ve «Sin permiso para verificar»; el supervisor no puede cerrar su propia caja («La cierra un supervisor… distinto de quien abrió»); «Liberar cajón» bloqueado mientras falten recepciones; un cajero sin permiso de recepciones recibe 403 en `/pos/caja/recepciones`.
- Fondo para el siguiente turno (FLOAT): el supervisor lo recibió y abrió «Audit Caja B» con «Fondo recibido · $200.00», que exige coincidir con lo recibido.
- Lista de verificación de «Cerrar caja» clara (declaración, otra persona, cajón liberado, verificación, diferencia explicada, entregas recibidas, efectivo asignado); diálogo de confirmación; corte con folio, detalle y PDF descargable (`corte-caja-CC-000001.pdf`, %PDF válido, 1 página, bien maquetado).
- «Cortes»: lista con filtros por caja, persona y fechas; diferencia «−$10.00 · faltante».
- Persistencia tras recargar: sesión, estado, entregas y corte se conservan. Vista 390 usable (barra fija inferior con la acción principal). Modo oscuro legible.

## Hallazgos

### CAJA-01 · Después de verificar, el panel vuelve a pedir el recuento como si no se hubiera hecho
- **Severidad**: Alto
- **Tipo**: Funcional
- **Dónde**: `/pos/caja` → sesión declarada → paso «Verificar el conteo» → panel «Verificación independiente»
- **Pasos para reproducir**:
  1. Como Audit Supervisor, en «Sesiones de la sucursal» elegir la sesión declarada de Audit Caja A.
  2. Abrir «Verificar el conteo», capturar Efectivo $863.50, Tarjeta de débito $249.00, Transferencia SPEI $149.00 y pulsar «Enviar verificación» (respuesta 201, «Verificación enviada.»).
  3. Recargar la página y volver a abrir «Verificar el conteo».
  4. Capturar los importes y una nota y pulsar otra vez «Enviar verificación».
- **Qué debería hacer**: una vez verificada, mostrar la verificación hecha (quién, cuándo, importes, comparación) en solo lectura y sin botón de envío. Fuente: `odd/tasks/cash-redesign.md` L4 («verification (another person) keeps the state») y L12 (verificación con faltante/sobrante); criterio UX.
- **Qué hace**: la línea de tiempo dice «Verificada por otra persona · Hecho», pero el panel muestra otra vez «Tu recuento», campos vacíos y «Enviar verificación» activo, sin la comparación. Al reenviar: 422 `CASH_ALREADY_VERIFIED` → «No se pudo enviar · La sesión ya fue verificada.». Se repitió en los 4 ciclos.
- **Evidencia**: `shots/caja/m-sup-verify-after-reload.png`, `shots/caja/u-m390-verified.png`, `shots/caja/j-sup-verify-nonotes.png`
- **Responsable probable**: Frontend (el detalle de la API ya trae el conteo `VERIFICATION`; el panel no lo usa para cambiar a solo lectura).

### CAJA-02 · Si el cajero declara una diferencia sin nota, el verificador queda bloqueado con una instrucción que no sirve
- **Severidad**: Alto
- **Tipo**: Funcional
- **Dónde**: `/pos/caja` → «Verificar el conteo» (verificador) y «Siguiente paso» (cajero)
- **Pasos para reproducir**:
  1. Como Audit Cajero abrir Audit Caja A con $100.00, «Iniciar conteo y congelar caja», declarar Efectivo $90.00 sin nota y entregar $90.00 a Audit Supervisor.
  2. Como Audit Supervisor abrir «Verificar el conteo», capturar $90.00 y «Enviar verificación».
  3. Escribir una nota en el recuento y volver a enviar.
  4. Mirar la pantalla del cajero.
- **Qué debería hacer**: al declarar con diferencia, avisar al cajero que la nota es obligatoria (y pedírsela en ese momento o como siguiente paso). Si aun así falta, decirle al verificador que es la **nota de la declaración del cajero** la que falta y quién debe escribirla. Fuente: `odd/tasks/cash-redesign.md` L13 («declaration/verification notes are required, CASH_DISCREPANCY_NOTES_REQUIRED»); `design/cash-redesign/BRIEF.md` punto 5 («nota requerida»).
- **Qué hace**: el verificador recibe 422 `CASH_DISCREPANCY_NOTES_REQUIRED` (`stage: DECLARATION`) y ve «Hay una diferencia entre lo declarado y lo esperado: agrega una nota que la explique.»; con nota en su recuento, mismo error. Además le revela que hay diferencia aunque el panel diga «Recuenta sin mirar la diferencia». Al cajero no se le avisa nada: después de declarar el «Siguiente paso» es «Entregar efectivo» (botón secundario «Agregar nota»), y mientras el verificador está bloqueado ve «En espera · Falta 1 recepción»; cuando las entregas están recibidas pasa a «Liberar cajón». La sesión solo avanzó cuando el cajero entró por su cuenta a «Declarar a ciegas → Nota explicativa».
- **Evidencia**: `shots/caja/y-c4-verifier-blocked.png`, `shots/caja/y-c4-verifier-blocked-with-note.png`, `shots/caja/y-c4-cashier-after-declare.png`, `shots/caja/y-c4-cashier-no-signal.png`, `shots/caja/s-b-sup-before-note.png`
- **Responsable probable**: Frontend (texto del error y aviso al cajero); Por definir si la nota debe pedirse antes de enviar la declaración.

### CAJA-03 · Tras verificar sin diferencia nueva aparece «el recuento requiere una nota»
- **Severidad**: Medio
- **Tipo**: UX/UI
- **Dónde**: `/pos/caja` → «Verificar el conteo», justo después de enviar
- **Pasos para reproducir**:
  1. Sesión con faltante declarado y con nota (ciclo 1: −$10.00).
  2. Verificar con el mismo importe que declaró el cajero ($863.50) y sin nota.
- **Qué debería hacer**: confirmar la verificación y mostrar la comparación; pedir nota del verificador solo si el recuento difiere de lo declarado. La API responde `requiresVerificationNotes: false`.
- **Qué hace**: dice «Verificación enviada.» y al mismo tiempo «La declaración tiene diferencia: el recuento requiere una nota que la explique.», relabela el campo como «Nota (obligatoria por la diferencia)» y deja el formulario y el botón activos (enviar otra vez → CAJA-01). Pasó también en el ciclo 2 (sobrante).
- **Evidencia**: `shots/caja/j-sup-verify-nonotes.png`
- **Responsable probable**: Frontend.

### CAJA-04 · Crear una caja con un nombre que ya existe no muestra error y borra lo escrito
- **Severidad**: Medio
- **Tipo**: Funcional
- **Dónde**: `/pos/caja` → «Administrar cajas» → «Nombre de la nueva caja» → «Crear caja»
- **Pasos para reproducir**:
  1. Como Audit Supervisor abrir «Administrar cajas».
  2. Escribir «Audit Caja A» (ya existe) y pulsar «Crear caja».
- **Qué debería hacer**: mostrar «Ya existe una caja con ese nombre.» (el texto existe en `cashErrorCopy.ts:68`) junto al campo y conservar lo escrito.
- **Qué hace**: la API responde 422 `CASH_REGISTER_NAME_CONFLICT`, pero no aparece ningún mensaje y el campo queda vacío; parece que se creó. El error solo se muestra si falla la carga de la lista.
- **Evidencia**: `shots/caja/c-register-dup-feedback.png`
- **Responsable probable**: Frontend (`registersErrorMessage` solo se usa en el estado de error de carga de `CashOpeningPanel`).

### CAJA-05 · «Efectivo contado disponible para asignar» no baja al registrar entregas
- **Severidad**: Medio
- **Tipo**: Datos
- **Dónde**: `/pos/caja` → «Entregar el efectivo y recibirlo» → «Entrega de efectivo»
- **Pasos para reproducir**:
  1. Con $863.50 declarados, registrar un Retiro de $663.50 y un Fondo de $200.00 para Audit Supervisor.
  2. Leer el texto «disponible para asignar».
- **Qué debería hacer**: mostrar lo que falta por asignar ($200.00 tras el retiro y $0.00 al final).
- **Qué hace**: sigue diciendo «Efectivo contado disponible para asignar: $863.50.» después de las dos entregas (también tras recargar).
- **Evidencia**: `shots/caja/i-handover-float-done.png`, `shots/caja/i-handover-after-reload.png`
- **Responsable probable**: Frontend.

### CAJA-06 · Entregar más de lo contado da un error que no explica el problema
- **Severidad**: Medio
- **Tipo**: UX/UI
- **Dónde**: `/pos/caja` → «Entrega de efectivo» → «Importe declarado (pesos)»
- **Pasos para reproducir**:
  1. Con $863.50 disponibles, elegir «Retiro», persona «Audit Supervisor», importe `900` y «Declarar entrega».
- **Qué debería hacer**: decir que el importe supera el efectivo disponible ($863.50).
- **Qué hace**: no envía nada y muestra «Ingresa el importe declarado en pesos (mayor a cero, con hasta dos decimales).», aunque 900 cumple eso. Además el campo no tiene `$`/`MXN` como el resto de importes y el nombre del rol se sale de la tarjeta («Audit Rol Supervisor Caja»).
- **Evidencia**: `shots/caja/i-handover-over.png`
- **Responsable probable**: Frontend.

### CAJA-07 · El cajero no puede ver lo que declaró ni las notas que guardó
- **Severidad**: Medio
- **Tipo**: UX/UI
- **Dónde**: `/pos/caja` → paso «Declarar a ciegas» → «Ver» (cajero)
- **Pasos para reproducir**:
  1. Declarar con nota «Audit: faltan 10 pesos…».
  2. Pulsar «Agregar nota», escribir otra y «Guardar nota» («Nota agregada a la declaración.»).
  3. Recargar y abrir «Declarar a ciegas → Ver».
- **Qué debería hacer**: mostrar la declaración enviada (importes por canal) y el historial de notas con autor y hora («La nota queda registrada con tu nombre y la hora»).
- **Qué hace**: solo aparece el formulario «Nota explicativa / Guardar nota». No se ven los importes declarados ni ninguna nota previa; tras recargar la nota nueva no aparece en ninguna parte de la pantalla del cajero (sí existe en la API como revisión 2).
- **Evidencia**: `shots/caja/h-cajero-step3.png`, `shots/caja/h-cajero-note-saved.png`
- **Responsable probable**: Frontend.

### CAJA-08 · El corte y su PDF solo guardan la última nota de la declaración
- **Severidad**: Medio
- **Tipo**: Datos
- **Dónde**: corte (paso «Corte de caja») y PDF `corte-caja-CC-000001.pdf` → «Notas de diferencia»
- **Pasos para reproducir**:
  1. Declarar con nota «Audit: faltan 10 pesos, posible error al dar cambio».
  2. Agregar otra nota «Audit nota posterior: …».
  3. Verificar, recibir, liberar y cerrar; abrir el corte y el PDF.
- **Qué debería hacer**: conservar todas las explicaciones (rastro de auditoría), al menos la original y las agregadas. Fuente: «Solo se agregan notas; el conteo original no cambia» (texto de la propia pantalla).
- **Qué hace**: el corte y el PDF muestran solo «Audit nota posterior: revisé la venta…»; la explicación original del faltante desaparece. «Verificación: Sin notas de verificación.»
- **Evidencia**: `shots/caja/m-close-after.png`, `shots/caja/n-corte-pdf-1.png`
- **Responsable probable**: Backend (la foto del corte toma la última revisión de la declaración).

### CAJA-09 · Después de declarar, el cajero solo ve la diferencia en efectivo, sin desglose por método ni texto de faltante
- **Severidad**: Medio
- **Tipo**: UX/UI
- **Dónde**: `/pos/caja` → columna «Detalle del turno» (cajero, sesión declarada)
- **Pasos para reproducir**:
  1. Declarar Efectivo $863.50, Tarjeta de débito $249.00, Transferencia SPEI $149.00.
  2. Ver el detalle del turno.
- **Qué debería hacer**: tabla Declarado / Esperado / Diferencia por método de pago después de declarar, con el faltante en tono de advertencia y en palabras. Fuente: `design/cash-redesign/BRIEF.md` punto 5; `odd/tasks/cash-redesign.md` L4 (agrupar por método tras la ventana ciega).
- **Qué hace**: solo «Esperado en efectivo $873.50» y «Diferencia (declarado − esperado) −$10.00», sin la palabra «faltante» ni color; tarjeta y SPEI no aparecen aunque la API los manda (`channelSnapshot`). El supervisor sí ve «$10.00 faltante».
- **Evidencia**: `shots/caja/h-cajero-declared-top.png`
- **Responsable probable**: Frontend.

### CAJA-10 · La tabla de movimientos suma todos los métodos en un total sin sentido
- **Severidad**: Medio
- **Tipo**: Datos
- **Dónde**: `/pos/caja` → «Vender y registrar entradas o salidas» → «Ver» (tras declarar) → tabla «Movimientos de efectivo»
- **Pasos para reproducir**:
  1. Sesión del ciclo 1 declarada; abrir la tabla de movimientos.
- **Qué debería hacer**: totales separados por canal, o al menos el total del efectivo; el título dice «Movimientos de efectivo».
- **Qué hace**: lista también los cobros con Tarjeta de débito ($249.00) y Transferencia SPEI ($149.00) y muestra «7 movimientos · Esta página · $771.50», que mezcla efectivo, tarjeta y transferencia y no coincide ni con lo esperado en efectivo ($873.50) ni con los movimientos de efectivo ($373.50).
- **Evidencia**: `shots/caja/h-cajero-step1.png`
- **Responsable probable**: Frontend.

### CAJA-11 · No se puede saber qué ventas entraron en una caja (ni desde la venta, ni desde el corte)
- **Severidad**: Medio
- **Tipo**: Datos
- **Dónde**: tabla de movimientos, corte, PDF y `/pos/ventas/:id`
- **Pasos para reproducir**:
  1. Cobrar la venta A-202612-000011 ligada a Audit Caja A.
  2. Ver la tabla de movimientos, el corte CC-000001 y el PDF; abrir la venta en `/pos/ventas/ecc51d52-…`.
- **Qué debería hacer**: que las ventas de la sesión aparezcan identificables (folio y enlace) en los movimientos o en el corte, y que la venta muestre en qué caja/sesión se cobró.
- **Qué hace**: los movimientos dicen solo «Cobro de venta» / «Cambio de venta» sin folio; el corte y el PDF no listan ventas ni entradas/salidas manuales; la venta («Venta #11») no menciona la caja.
- **Evidencia**: `shots/caja/h-cajero-step1.png`, `shots/caja/n-corte-pdf-1.png`, `shots/caja/x-sale-detail-s1.png`
- **Responsable probable**: Por definir (Frontend para mostrarlo; Backend si el corte debe incluir ventas y movimientos).

### CAJA-12 · Al cobrar, la caja empieza en «Sin caja»: el efectivo puede quedar fuera del corte sin aviso
- **Severidad**: Medio
- **Tipo**: UX/UI
- **Dónde**: `/pos/ventas/nueva` → «Cobrar» → «Sesión de caja»
- **Pasos para reproducir**:
  1. Como Audit Cajero con Audit Caja A abierta, agregar un producto y pulsar «Cobrar».
  2. Ver «Sesión de caja». Repetir con la caja ya congelada.
- **Qué debería hacer**: que un cobro en efectivo de alguien con su caja abierta no quede fuera de la caja por olvido (sugerirla, o advertir claramente antes de «Confirmar cobro»). Fuente: `odd/tasks/cash-register-pesos-and-sales-binding.md` S3/L3 (vinculación explícita, sin asignación automática) — decisión de producto vigente, pero el riesgo operativo no se comunica.
- **Qué hace**: el selector muestra «Sin caja» aunque haya una sola sesión propia abierta («Audit Caja A · abierta 8:49»); un cobro sin elegirla no suma a lo esperado y saldrá como diferencia al contar. Con la caja congelada el selector queda vacío («No hay sesiones de caja abiertas propias…») y aun así deja cobrar en efectivo sin caja.
- **Evidencia**: `shots/caja/e-pay-modal.png`, `shots/caja/e-frozen-probe.png`
- **Responsable probable**: Por definir (decisión del owner; Frontend para el aviso).

### CAJA-13 · Los folios de corte se reinician y conviven dos formatos
- **Severidad**: Medio
- **Tipo**: Datos
- **Dónde**: `/pos/caja` → «Cortes»
- **Pasos para reproducir**:
  1. Cerrar Audit Caja A y abrir «Cortes».
- **Qué debería hacer**: folios consecutivos con un solo formato por sucursal.
- **Qué hace**: el corte nuevo es «CC-000001» (luego CC-000002…000004) mientras los 6 cortes anteriores de la misma sucursal se llaman «CC-d17e17bc», «CC-bd9eb515», etc. El primer folio numérico no sigue a los anteriores.
- **Evidencia**: `shots/caja/n-cortes-list.png`
- **Responsable probable**: Backend (es posible que los antiguos vengan de datos de prueba).

### CAJA-14 · «Recepciones de caja» no confirma la recepción ni guarda historial
- **Severidad**: Medio
- **Tipo**: UX/UI
- **Dónde**: `/pos/caja/recepciones`
- **Pasos para reproducir**:
  1. Como Audit Supervisor capturar $663.50 y pulsar «Recibir $663.50».
  2. Recibir también el fondo de $200.00; recargar.
- **Qué debería hacer**: confirmar «Recibiste $663.50 de Audit Cajero (Audit Caja A)» y dejar consultar lo recibido (con hora), ya que esa persona ahora responde por ese efectivo.
- **Qué hace**: la tarjeta desaparece sin mensaje. Después solo queda «No hay entregas pendientes para ti»; los $663.50 recibidos no aparecen en ningún lado de la pantalla. También: el botón dice «Recibir $663.50» con el campo vacío y luego exige escribir el monto.
- **Evidencia**: `shots/caja/k-recep-withdrawal-done.png`, `shots/caja/w-dark-recepciones.png`, `shots/caja/k-recep-empty.png`
- **Responsable probable**: Frontend.

### CAJA-15 · Administrar cajas y el corte quedan apretados en la columna central a 1440
- **Severidad**: Medio
- **Tipo**: UX/UI
- **Dónde**: `/pos/caja` → «Administrar cajas»; paso «Corte de caja»
- **Pasos para reproducir**:
  1. A 1440×900 abrir «Administrar cajas»; luego abrir un corte cerrado.
- **Qué debería hacer**: usar el ancho disponible; la tabla de cajas sin cortar textos ni scroll horizontal en escritorio.
- **Qué hace**: la tabla aparece al final de la lista de cajas, en una columna de ~300 px, con «Desplaza la tabla de lado para ver todas las columnas», nombres cortados («Caja Bodega (en d…») y estado «Inacti…». El corte también se lee en esa columna angosta mientras la columna derecha queda vacía. Para llegar al fondo inicial hay que desplazarse por las 12 cajas (incluidas ocupadas e inactivas).
- **Evidencia**: `shots/caja/c-registers-admin.png`, `shots/caja/m-close-after.png`, `shots/caja/d-open-3dec.png`
- **Responsable probable**: Frontend.

### CAJA-16 · Los permisos de caja aparecen en inglés técnico al armar roles
- **Severidad**: Medio
- **Tipo**: Permisos
- **Dónde**: `/admin/roles` → «Permisos»; mensajes de falta de permiso en `/pos/caja`
- **Pasos para reproducir**:
  1. Abrir «Permisos» de cualquier rol y «Expandir todo».
  2. Como Audit Cajero pulsar «Ver corte».
- **Qué debería hacer**: nombres y descripciones en español claro, como el resto («Registrar ventas — Abrir borradores de venta y cobrarlos en el POS»), y que los mensajes de la caja usen los mismos nombres.
- **Qué hace**: los 9 grupos se llaman «CashClosing», «CashCount», «CashHandover», «CashIn», «CashOut», «CashRegister», «CashSession», «CashSessionAudit», «CashVerification», con opciones «Crear: CashClosing — Permiso del sistema para este recurso.». La caja pide «el permiso «Ver cortes»» o «permiso de verificación y acceso de auditoría», nombres que no existen en esa pantalla. No se entiende qué dar a un supervisor.
- **Evidencia**: `shots/caja/x-role-perms-Cashier.png`, `shots/caja/v-cajero-ver-corte-390.png`, `shots/caja/h-cajero-verify-step.png`
- **Responsable probable**: Frontend (`src/features/admin/roles/i18n/permissions.ts` no tiene etiquetas Cash*).

### CAJA-17 · Recién abierta la caja, la acción principal es «Iniciar conteo» y congela sin confirmar
- **Severidad**: Medio
- **Tipo**: UX/UI
- **Dónde**: `/pos/caja` → «Siguiente paso» tras abrir; panel «Iniciar conteo»
- **Pasos para reproducir**:
  1. Abrir Audit Caja A.
  2. Ver el bloque «Siguiente paso»; abrir «Iniciar conteo» y pulsar «Iniciar conteo y congelar caja».
- **Qué debería hacer**: tras abrir, orientar a vender (p. ej. «Ir a Nueva venta») y dejar el conteo como acción deliberada; congelar es irreversible (ya no admite cobros en efectivo ni movimientos), conviene un diálogo de confirmación como el de «Cerrar caja».
- **Qué hace**: el botón azul principal (y en 390 la barra fija) es «Iniciar conteo» desde el minuto uno; no hay enlace a vender. Al pulsar «Iniciar conteo y congelar caja» congela al instante, sin confirmación.
- **Evidencia**: `shots/caja/d-open-done.png`, `shots/caja/u-m390-open-done.png`, `shots/caja/g-count-start-panel.png`
- **Responsable probable**: Frontend.

### CAJA-18 · En el conteo, un canal vacío parece «0.00» y el resumen de errores no dice cuál falta
- **Severidad**: Medio
- **Tipo**: UX/UI
- **Dónde**: `/pos/caja` → «Declarar a ciegas» y «Verificación independiente»
- **Pasos para reproducir**:
  1. Capturar solo Efectivo $863.50 y «Enviar conteo ciego».
- **Qué debería hacer**: un campo vacío no debe verse igual que un cero (la regla es «el cero debe ser explícito»); el resumen debe nombrar el canal («Tarjeta de débito: ingresa el importe…»).
- **Qué hace**: los campos vacíos muestran el texto gris «0.00», que se lee como un cero ya capturado. El resumen dice dos veces «Ingresa el importe contado en pesos (el cero debe ser explícito).» sin decir qué canal. Otro mensaje usa jerga: «Declara primero el total de Efectivo (CASH).». El número se pega al sufijo («863.50MXN»).
- **Evidencia**: `shots/caja/g-declare-blank.png`, `shots/caja/g-declare-denom-mismatch.png`
- **Responsable probable**: Frontend.

### CAJA-19 · El PDF del corte llama «Totales del corte» a lo que es solo efectivo y usa términos en inglés
- **Severidad**: Medio
- **Tipo**: UX/UI
- **Dónde**: PDF `corte-caja-CC-000001.pdf` → «Detalle por canal» y «Custodia y entregas»
- **Pasos para reproducir**:
  1. Descargar el PDF de CC-000001.
- **Qué debería hacer**: si la fila suma solo efectivo, llamarla así; sin jerga.
- **Qué hace**: «Totales del corte $873.50 / $863.50 / $863.50», idénticos a la fila de Efectivo, aunque hubo $249.00 en tarjeta y $149.00 en SPEI. Usa «(FLOAT)», «(WITHDRAWAL)», «Fondo (FLOAT)» y «SES-67BE01E4».
- **Evidencia**: `shots/caja/n-corte-pdf-1.png`
- **Responsable probable**: Backend (genera el PDF).

### CAJA-20 · El cajero sin permiso de cortes ve «Ver corte» como acción principal
- **Severidad**: Bajo
- **Tipo**: Permisos
- **Dónde**: `/pos/caja` (cajero) → su sesión cerrada → barra «Ver corte» / paso «Corte de caja · Disponible»
- **Pasos para reproducir**:
  1. Como Audit Cajero (sin permiso de cortes) elegir en «Mis sesiones» la sesión cerrada y pulsar «Ver corte».
- **Qué debería hacer**: ocultar o deshabilitar la acción con la explicación, sin anunciarla como disponible. Fuente: `design/cash-redesign/BRIEF.md` («la acción se oculta o muestra un candado y el nombre del permiso»).
- **Qué hace**: botón azul «Ver corte» y paso «Corte de caja · Disponible»; al abrirlo: «Corte CC-000001 · Necesitas el permiso «Ver cortes» para ver el corte y su PDF.».
- **Evidencia**: `shots/caja/v-cajero-ver-corte-390.png`, `shots/caja/u-m390-open-selected.png`
- **Responsable probable**: Frontend.

### CAJA-21 · «Declaración original» muestra la hora de la última nota, no la de la declaración
- **Severidad**: Bajo
- **Tipo**: Datos
- **Dónde**: `/pos/caja` → «Verificación independiente» → tarjeta «Declaración original»
- **Pasos para reproducir**:
  1. Declarar a las 08:57 y agregar una nota a las 08:58.
  2. Abrir la verificación.
- **Qué debería hacer**: hora de la declaración original (08:57, como dice el corte en «Declaró»).
- **Qué hace**: «Audit Cajero · 5 dic, 08:58» (ciclo 2: 09:15 en lugar de 09:10).
- **Evidencia**: `shots/caja/j-sup-verify-panel.png`
- **Responsable probable**: Frontend.

### CAJA-22 · Textos inconsistentes o técnicos en la sección
- **Severidad**: Bajo
- **Tipo**: UX/UI
- **Dónde**: varios paneles de `/pos/caja`
- **Pasos para reproducir**: recorrer apertura, movimientos, cierre y movimientos de una sesión ajena.
- **Qué debería hacer**: un solo vocabulario y sin jerga (criterio UX; `odd/tasks/cash-register-v0-redesign-mx.md` S2, español neutro).
- **Qué hace**: «Abrir sesión» (botón deshabilitado) vs «Abrir caja con $500.00»; «Registrar entrada o salida» vs «Registrar ingreso / Registrar retiro»; checklist «— listo» con raya inicial; «Cada persona recibe desde su propia sesión, en «Por recibir»» (el supervisor no necesita sesión; la pantalla se llama «Recepciones de caja»); «Sin permiso de custodia no se listan tus fondos recibidos»; mensajes vacíos duplicados («Aún no hay movimientos… / Todavía no hay movimientos en esta sesión.»); el campo «Motivo» es tan angosto que el ejemplo se corta («Compra de b»); el importe de movimientos y entregas no lleva `$`/`MXN` a diferencia de apertura y conteo; candado junto a «Tienes permiso de verificación…» (se lee como restricción).
- **Evidencia**: `shots/caja/d-open-3dec.png`, `shots/caja/f-mov-panel.png`, `shots/caja/m-close-step.png`, `shots/caja/q-admin-sees-B-open-mov.png`, `shots/caja/c-sup-landing.png`
- **Responsable probable**: Frontend.

### CAJA-23 · La caja hace peticiones que el usuario no tiene permitidas (403 en consola)
- **Severidad**: Bajo
- **Tipo**: Permisos
- **Dónde**: `/pos/caja`
- **Pasos para reproducir**:
  1. Entrar como Audit Cajero (sin lectura de entregas) o como Audit Supervisor (sin permiso de clientes).
- **Qué debería hacer**: no pedir datos sin permiso.
- **Qué hace**: cajero: `GET /cash-handovers/custody?page=1&limit=25` → 403 (dos veces por carga). Supervisor: `GET /customers?page=1&limit=100` → 403. No se ve en pantalla, pero ensucia la consola y los registros.
- **Evidencia**: `shots/caja/i-handover-after-reload.png` (consola registrada en el script `70-handover.mjs`), `shots/caja/c-sup-landing.png`
- **Responsable probable**: Frontend.

### CAJA-24 · No se puede renombrar una caja y desactivarla no pide confirmación
- **Severidad**: Bajo
- **Tipo**: Funcional
- **Dónde**: `/pos/caja` → «Administrar cajas» → menú de fila
- **Pasos para reproducir**:
  1. Abrir el menú de «Audit Caja Temp».
- **Qué debería hacer**: permitir corregir el nombre (la API acepta `name` en la actualización) y confirmar antes de desactivar.
- **Qué hace**: el menú solo ofrece «Desactivar» (o «Activar»), que se aplica al instante.
- **Evidencia**: `shots/caja/c-register-rowmenu.png`, `shots/caja/c-register-after-deactivate.png`
- **Responsable probable**: Frontend.

### CAJA-25 · Tras declarar, la página salta al final y se pierde el contexto
- **Severidad**: Bajo
- **Tipo**: UX/UI
- **Dónde**: `/pos/caja` → «Enviar conteo ciego»
- **Pasos para reproducir**:
  1. Declarar en Audit Caja B (supervisor) a 1440×900.
- **Qué debería hacer**: llevar al usuario al resultado o al siguiente paso.
- **Qué hace**: la vista queda al fondo de la línea de tiempo («Cerrar caja / Corte de caja») con la lista de sesiones a la izquierda; el detalle con la diferencia queda fuera de la vista.
- **Evidencia**: `shots/caja/r-b-declared.png`
- **Responsable probable**: Frontend.

### CAJA-26 · El panel de verificación enseña lo declarado por el cajero antes del recuento
- **Severidad**: Bajo
- **Tipo**: UX/UI
- **Dónde**: `/pos/caja` → «Verificación independiente» → «Declaración original»
- **Pasos para reproducir**:
  1. Abrir la verificación de una sesión declarada.
- **Qué debería hacer**: si el recuento es independiente, conviene no ver las cifras del cajero hasta enviar (o justificarlo). Fuente: el propio panel («Recuenta sin mirar la diferencia»). Puede ser decisión del contrato (`odd/tasks/houndfe-caja-integration.md` L5).
- **Qué hace**: muestra Efectivo $863.50, Tarjeta $249.00, SPEI $149.00 arriba del formulario de recuento.
- **Evidencia**: `shots/caja/j-sup-verify-panel.png`
- **Responsable probable**: Por definir (owner).

## No probado

- **Cajero sin permiso para declarar entregas** (sin «crear entregas»): no se creó ese rol; por diseño no podría liberar el cajón. El cajero auditado no tenía verificación, lectura ni recepción de entregas, ni cortes.
- **Cobros con reembolso o abono de deuda ligados a caja** (`SettleRefundSlideover`, `DebtPaymentModal`): fuera del alcance pedido.
- **Recepción con monto distinto confirmada**: se probó la validación (sin nota → «agrega una nota»), pero se recibió el monto exacto para no dejar diferencia de custodia.
- **Desactivar una caja con sesión abierta** y **tenant switch con sesión abierta**: no probados.
- **«Ver PDF»** abre una pestaña nueva (`about:blank` al momento del evento, cargada después por blob); se validó la descarga, no el visor del navegador.
- **Sesiones ajenas** (Caja Express, Mostrador 2, nueva ui, Principal, QA rediseño T6 y Audit Caja Ventas de otro auditor): solo vistas; no se tocaron.
- **Observación fuera de área** (para auth): con el límite de intentos del login, el formulario dice «No se pudo iniciar sesión. Verifica credenciales.» aunque la API responde 429 `OTP_RATE_LIMITED` («Demasiados intentos…»). Lo detectamos al compartir el admin entre auditores; sin captura.

## Datos creados

| Tipo | Nombre / folio | Id |
|---|---|---|
| Rol | Audit Rol Cajero Caja | 7bf9c66f-e721-4e1e-ba66-56cf422df805 |
| Rol | Audit Rol Supervisor Caja | 70f40f89-1d23-4ef1-b13b-477319440a22 |
| Usuario | Audit Cajero · nocheblanca92+audit-caja-1@gmail.com | 0b70966c-11cb-488b-8ca3-c057b220f5a3 |
| Usuario | Audit Supervisor · nocheblanca92+audit-caja-2@gmail.com | 7e0ac836-5fea-4eb4-b1ee-e4d8d824cff0 |
| Caja | Audit Caja A | d2a346c2-684a-48d3-aa51-355be960801b |
| Caja | Audit Caja B | 5e48bbdb-6612-40f6-b18b-b70c915a98dd |
| Caja | Audit Caja Temp (desactivada) | efcd18b2-e2f2-47ea-9bfd-6f2ef1bf8318 |
| Sesión (cerrada) | Audit Caja A · ciclo 1 · corte CC-000001 | 67be01e4-bbad-459e-9898-9d42d1502e44 · cierre c613e5df-71fa-409c-818f-eb00740b3502 |
| Sesión (cerrada) | Audit Caja B · ciclo 2 (supervisor, fondo recibido) · corte CC-000002 | c896f5bc-43ff-4568-8d3d-37ee1a4ec35f · cierre 7b749cd3-bb18-4316-b158-60ba81af2956 |
| Sesión (cerrada) | Audit Caja A · ciclo 3 (móvil) · corte CC-000003 (la nota de cierre dice «faltante de $10.00» por error del script; ese ciclo cuadró) | 6bc3c78a-6222-4e30-aaad-3aefdbae1890 · cierre ecb2d6a5-7351-40f1-ba2e-4c870cd56c65 |
| Sesión (cerrada) | Audit Caja A · ciclo 4 (faltante sin nota) · corte CC-000004 | fa4e3028-0345-4a50-9249-fdb82c7679c7 · cierre 2feaf52c-1650-48fc-87ca-53b3f19c4b22 |
| Entregas | Retiro $663.50 y Fondo $200.00 (ciclo 1), Retiro $205.00 a Super Admin (ciclo 2), Retiro $100.00 (ciclo 3), Retiro $90.00 (ciclo 4) | 4d3acb20-…, 4d4a6c0a-…, e12b73da-…, ce3b72dc-…, ad3c6a84-… |
| Movimientos | Entrada $200.00 «Audit cambio adicional del banco», Salida $50.50 «Audit compra de bolsas» (ciclo 1) | 279e3007-…, db3ca98e-… |
| Ventas (Sucursal Centro, cajero Audit Cajero) | A-202612-000011 ($124.00, efectivo $200 / cambio $76), A-202612-000012 ($249.00, Tarjeta débito), A-202612-000013 ($249.00, efectivo $100 + Transferencia SPEI $149) | ecc51d52-a970-4baa-860c-09cd62054540, 5b7ba7ca-06cf-40aa-8e46-672cd42d3256, 531298ea-f6e6-43b5-a6f3-dfaaab8cdf06 |
| Borrador de venta | «Venta 1» con 1× Alimento en hojuelas Tetra TetraMin 200 g (sonda del cobro con la caja congelada, sin cobrar) | borrador abierto del Audit Cajero |

Contraseñas y sesiones del navegador: solo en `/tmp/houndfe-audit/caja/` (fuera del repositorio). Scripts: `odd/audit/scripts/caja/`.
