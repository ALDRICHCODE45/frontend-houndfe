# Guía · Caja

La Caja es donde se controla el dinero físico de cada mostrador: con cuánto empieza cada turno, cuánto entró por ventas, qué se sacó o se metió, cuánto se contó al final y quién se llevó el efectivo. Al terminar se genera un **corte de caja** con folio y PDF.

Se encuentra en el menú **POS → Caja** y **POS → Recepciones de caja**.

## Qué es la caja y las sesiones

- **Caja**: el mostrador o cajón físico («Caja Principal», «Caja Express»…). Se dan de alta una vez.
- **Turno (sesión)**: el periodo en que una persona trabaja con esa caja, desde que la abre con un fondo hasta que se cierra con su corte. Cada turno pasa por estos pasos, visibles en la pantalla como una línea de tiempo:
  1. Abrir caja (con el fondo inicial confirmado).
  2. Vender y registrar entradas o salidas de efectivo.
  3. Iniciar conteo (la caja se congela).
  4. Declarar a ciegas lo contado.
  5. Entregar el efectivo y que quien lo recibe lo confirme.
  6. Verificar el conteo (otra persona).
  7. Liberar el cajón.
  8. Cerrar caja (un supervisor) → Corte de caja.
- Cada paso indica **quién lo hace** (Cajera/o, Otra persona, Supervisor) y su estado (Hecho, En curso, Siguiente, Bloqueado). Arriba siempre aparece el **«Siguiente paso»** con su botón.
- **Una persona, un turno a la vez**: mientras tu caja no esté liberada, la pantalla te muestra solo ese turno.

**Cómo se conecta con el resto**
- **Ventas (POS → Nueva venta)**: al cobrar, en «Sesión de caja» se elige la caja abierta. Así los cobros (en efectivo, tarjeta, transferencia u otros métodos) y el cambio entregado suman a lo esperado de ese turno. Si se deja en «Sin caja», el cobro no cuenta para ninguna caja.
- **Usuarios y roles (Admin)**: lo que cada persona puede hacer en la caja depende de los permisos de su rol.

**Administrar cajas**
1. Ir a **POS → Caja**.
2. En «Abrir caja», abajo de la lista, pulsar **«Administrar cajas»**.
3. Escribir el nombre en «Nombre de la nueva caja» y pulsar **«Crear caja»**.
4. Para dejar de usar una caja: menú **⋮** de la fila → **«Desactivar»** (y «Activar» para volver a usarla).

Quién: quien tenga permiso de crear o editar cajas (normalmente gerente o supervisor).

## Abrir caja

1. Ir a **POS → Caja**. Si no tienes turno verás «Abre tu turno».
2. En **«1. Caja»** elige una caja que diga «Disponible para abrir». Las ocupadas muestran quién la tiene y desde cuándo («Ocupada por … desde …») con el enlace «Ver la sesión»; las inactivas no se pueden elegir.
3. En **«2. Fondo inicial»** escribe el dinero con el que empiezas, en pesos (por ejemplo 500 o 350.00; el cero también vale).
   - Si alguien te entregó un **fondo para el siguiente turno**, aparece como «Fondo recibido · $200.00»: selecciónalo y el importe debe coincidir.
4. En **«3. Confirma lo que cuentas en el cajón»** pulsa **«Confirmar fondo inicial»** (queda «Fondo de $500.00 confirmado»).
5. Pulsa **«Abrir caja con $500.00»**.

Listo: la caja queda «Abierta». A partir de aquí trabajas **a ciegas**: no ves ventas, lo esperado ni la lista de movimientos hasta que declares tu conteo.

**Vender con la caja abierta**
1. Ir a **Nueva venta**, agregar productos y pulsar **«Cobrar»**.
2. Elegir el método (Efectivo, Tarjeta débito, Transferencia…). Se pueden combinar.
3. En **«Sesión de caja»** elegir tu caja (por ejemplo «Audit Caja A · abierta 8:49»).
4. Pulsar **«Confirmar cobro»**. El sistema muestra el folio y el cambio a entregar.

Quién: cajeros con permiso de abrir turnos y vender.

## Entradas y salidas de efectivo

Sirven para registrar dinero que entra o sale del cajón sin ser una venta (más cambio del banco, pago de un garrafón, compra de bolsas…).

1. En **POS → Caja**, con tu caja abierta, pulsa **«Registrar entrada o salida»**.
2. Escribe el **Importe (pesos)** y el **Motivo** (obligatorio).
3. Pulsa **«Registrar ingreso»** (entra dinero) o **«Registrar retiro»** (sale dinero).
4. Verás solo la confirmación del último movimiento, por ejemplo «Entrada de $200.00 registrada a las 08:54 a.m. · cambio adicional del banco».

Estos movimientos sí cuentan para lo esperado. Ya no se pueden registrar después de iniciar el conteo.

Quién: el cajero dueño del turno (permisos de entradas y salidas).

## Arqueo / corte

**Iniciar conteo (congelar)**
1. Cuando termines de vender, abre el paso **«Iniciar conteo»** y pulsa **«Iniciar conteo y congelar caja»**.
2. Desde ese momento la caja no acepta cobros en efectivo ni movimientos. No se puede deshacer.

**Declarar a ciegas**
1. Pulsa **«Declarar conteo»**.
2. Escribe lo que contaste en **cada método** que aparece (Efectivo, Tarjeta de débito, Transferencia…). Si un método no tiene nada, escribe **0**: dejarlo vacío no se acepta.
3. Opcional: en «Denominaciones de Efectivo» escribe cuántos billetes y monedas hay de cada valor; el total debe coincidir con el efectivo («Coincide con Efectivo»).
4. Escribe una nota si sabes que hay diferencia (recomendado: si hay faltante o sobrante, la nota es obligatoria para poder verificar y cerrar).
5. Pulsa **«Enviar conteo ciego»**. Ya no podrás cambiar los importes, solo agregar notas.

**Después de declarar**
- En «Detalle del turno» ves **«Esperado en efectivo»** y **«Diferencia (declarado − esperado)»** (por ejemplo −$10.00 = faltante).
- Para explicar una diferencia: paso **«Declarar a ciegas» → «Ver»** (o el botón «Agregar nota») → «Nota explicativa» → **«Guardar nota»**.
- En «Vender y registrar entradas o salidas → Ver» aparece la lista de movimientos del turno (cobros, cambios, entradas y salidas).

**Cerrar caja y corte** (supervisor)
1. Como supervisor, en **«Sesiones de la sucursal»** pulsa **«Por verificar o cerrar»** y elige el turno.
2. Abre **«Cerrar caja»**. Verás una lista con lo que se necesita: declaración enviada, que cierre otra persona, cajón liberado, verificación hecha, diferencia explicada, entregas recibidas y efectivo asignado.
3. Opcional: escribe una «Nota de cierre».
4. Pulsa **«Cerrar [nombre de la caja]»** y confirma con **«Cerrar caja»**.
5. Aparece el **Corte de caja** con folio (por ejemplo CC-000001): quién abrió, declaró, verificó y cerró, fondo inicial, esperado, declarado y verificado, detalle por método, entregas y notas.
6. **«Descargar PDF»** guarda el comprobante (`corte-caja-CC-000001.pdf`); **«Ver PDF»** lo abre.
7. Todos los cortes se consultan en la tarjeta **«Cortes»** (filtros por caja, persona y fechas).

Quién: cierra un supervisor con permiso de cierre que **no** haya abierto esa caja. Ver cortes requiere el permiso de cortes.

## Verificación

Es el recuento independiente: otra persona cuenta de nuevo lo que declaró el cajero.

1. Como supervisor, en **«Sesiones de la sucursal» → «Por verificar o cerrar»** elige el turno «Declarada».
2. Abre **«Verificar el conteo»**. Arriba se ve la «Declaración original» del cajero.
3. En **«Tu recuento»** escribe lo que cuentas en cada método (el cero también se escribe) y, si hace falta, una nota.
4. Pulsa **«Enviar verificación»**.
5. Aparece la **Comparación**: Esperado, Declarado, «Diferencia de declaración» (por ejemplo «$10.00 faltante» o «$5.00 sobrante»), Verificado y «Diferencia de verificación».

Reglas: quien declaró no puede verificar su propio turno. La verificación se hace una sola vez. Si el cajero declaró una diferencia sin nota, primero el cajero debe agregar su nota.

Quién: supervisor con permiso de verificación y de auditoría de sesiones.

## Entrega y recepción de caja

Al terminar, el efectivo contado se reparte: una parte puede quedarse como **fondo para el siguiente turno** y el resto se entrega como **retiro** (a resguardo de un supervisor). Cada entrega la debe **confirmar quien la recibe**.

**Entregar (cajero)**
1. Después de declarar, pulsa **«Entregar efectivo»**.
2. Elige el **Tipo de entrega**: «Fondo» (para el siguiente turno) o «Retiro».
3. Elige la **Persona que recibe** (por nombre y puesto).
4. Escribe el **Importe declarado (pesos)** y, si quieres, una nota.
5. Pulsa **«Declarar entrega»**. Repite hasta repartir todo el efectivo contado (por ejemplo $663.50 de retiro + $200.00 de fondo = $863.50).

**Recibir (supervisor u otra persona)**
1. Ir a **POS → Recepciones de caja** (o la tarjeta «Por recibir» en Caja, que muestra cuántas entregas y cuánto efectivo esperan).
2. En cada tarjeta («Retiro a resguardo» o «Fondo para el siguiente turno») escribe el **Monto recibido (pesos)** que contaste.
3. Si no coincide con lo declarado, escribe la **nota de recepción** (obligatoria).
4. Pulsa **«Recibir $…»**.
5. Los fondos recibidos quedan en **«Fondos disponibles»** para abrir otra caja con ellos.

**Liberar el cajón (cajero)**
1. Cuando todas las entregas están recibidas, el «Siguiente paso» es **«Liberar cajón»**.
2. Abre el paso «Liberar el cajón» y pulsa **«Liberar cajón»**.
3. La caja queda libre para el siguiente turno (aunque todavía falte el cierre del supervisor). El turno queda «Esperando cierre».

Quién: entrega el cajero (permiso de declarar entregas); recibe la persona elegida (permiso de recibir entregas); libera el cajero dueño del turno.
