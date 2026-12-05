
---

## 7. Caja

### Para qué sirve

Controla el dinero físico de cada mostrador: con cuánto empieza cada turno, cuánto entró por ventas, qué se sacó o se metió, cuánto se contó al final y quién se llevó el efectivo. Al terminar se genera un **corte de caja** con folio y PDF.

Dos palabras clave:
- **Caja:** el mostrador o cajón físico («Caja Principal», «Caja Express»). Se da de alta una vez.
- **Turno:** el tiempo en que una persona trabaja con esa caja, desde que la abre con un fondo hasta que se cierra con su corte.

### Cómo se conecta

- **Ventas:** al cobrar, en «Sesión de caja» se elige la caja abierta. Así los cobros y el cambio entregado cuentan para ese turno.
- **Reembolsos:** un reembolso en efectivo puede salir de la caja del cajero.
- **Roles:** lo que cada persona puede hacer en la caja depende de los permisos de su rol.
- **Control entre personas:** el cajero cuenta a ciegas, otra persona verifica y un supervisor cierra. Nadie revisa su propio turno.

### Los pasos de un turno

La pantalla muestra estos pasos como una línea de tiempo. Arriba siempre aparece el «Siguiente paso» con su botón.

1. Abrir caja con el fondo inicial.
2. Vender y registrar entradas o salidas de efectivo.
3. Iniciar conteo (la caja se congela).
4. Declarar a ciegas lo contado.
5. Entregar el efectivo y que quien lo recibe lo confirme.
6. Verificar el conteo (otra persona).
7. Liberar el cajón.
8. Cerrar caja (un supervisor) y generar el corte.

### Qué se puede hacer

- Dar de alta, desactivar y activar cajas.
- Abrir un turno con su fondo inicial.
- Registrar entradas y salidas de efectivo que no son ventas.
- Contar a ciegas al final del turno, por método de pago y por billetes y monedas.
- Entregar el efectivo como fondo para el siguiente turno o como retiro.
- Recibir y confirmar entregas.
- Verificar el conteo con otra persona.
- Cerrar el turno y descargar el corte en PDF.
- Consultar todos los cortes anteriores.

### Cómo hacerlo

**Dar de alta una caja**
1. Vaya a «POS» → «Caja».
2. En «Abrir caja», abajo de la lista, pulse «Administrar cajas».
3. Escriba el nombre en «Nombre de la nueva caja» y pulse «Crear caja».
4. Para dejar de usarla: menú «⋮» → «Desactivar» («Activar» para volver a usarla).

**Abrir caja**
1. Vaya a «POS» → «Caja». Verá «Abre tu turno».
2. En «1. Caja», elija una caja que diga «Disponible para abrir». Las ocupadas dicen quién la tiene.
3. En «2. Fondo inicial», escriba el dinero con el que empieza (por ejemplo 500).
4. Si alguien le dejó un fondo, aparece como «Fondo recibido»: selecciónelo.
5. En «3. Confirma lo que cuentas en el cajón», pulse «Confirmar fondo inicial».
6. Pulse «Abrir caja con $500.00». La caja queda «Abierta».
7. Desde aquí el cajero trabaja a ciegas: no ve lo esperado hasta que declara su conteo.

**Vender con la caja abierta**
1. Vaya a «Nueva venta», agregue productos y pulse «Cobrar».
2. Elija el método de pago.
3. En «Sesión de caja», elija su caja.
4. Pulse «Confirmar cobro».

**Registrar una entrada o salida de efectivo**
1. En «POS» → «Caja», con su caja abierta, pulse «Registrar entrada o salida».
2. Escriba el «Importe (pesos)» y el «Motivo» (por ejemplo «compra de bolsas»).
3. Pulse «Registrar ingreso» o «Registrar retiro».

**Contar al final del turno**
1. Abra el paso «Iniciar conteo» y pulse «Iniciar conteo y congelar caja». Desde aquí ya no se cobra en efectivo en esa caja.
2. Pulse «Declarar conteo».
3. Escriba lo contado en cada método (Efectivo, Tarjeta de débito, Transferencia…). Si un método no tiene nada, escriba 0.
4. Si quiere, en «Denominaciones de Efectivo» anote cuántos billetes y monedas hay de cada valor.
5. Si sabe que hay diferencia, escriba una nota.
6. Pulse «Enviar conteo ciego».
7. Ahora verá «Esperado en efectivo» y «Diferencia (declarado − esperado)». Puede agregar una nota con «Agregar nota».

**Entregar el efectivo**
1. Después de declarar, pulse «Entregar efectivo».
2. Elija el «Tipo de entrega»: «Fondo» (para el siguiente turno) o «Retiro».
3. Elija la «Persona que recibe».
4. Escriba el importe y pulse «Declarar entrega».
5. Repita hasta repartir todo el efectivo contado.

**Recibir una entrega**
1. La persona que recibe va a «POS» → «Recepciones de caja».
2. En cada tarjeta, escribe el «Monto recibido (pesos)» que contó.
3. Si no coincide, escribe la nota de recepción.
4. Pulsa «Recibir $…». Los fondos recibidos quedan en «Fondos disponibles» para abrir otra caja.

**Verificar el conteo (supervisor)**
1. En «Sesiones de la sucursal», pulse «Por verificar o cerrar» y elija el turno.
2. Abra «Verificar el conteo». Arriba verá lo que declaró el cajero.
3. En «Tu recuento», escriba lo que usted cuenta en cada método.
4. Pulse «Enviar verificación». Verá la comparación: esperado, declarado y verificado, con faltantes o sobrantes.

**Liberar el cajón**
1. Cuando todas las entregas están recibidas, el cajero pulsa «Liberar cajón».
2. La caja queda libre para el siguiente turno.

**Cerrar caja y sacar el corte (supervisor)**
1. En «Sesiones de la sucursal» → «Por verificar o cerrar», elija el turno.
2. Abra «Cerrar caja». Verá la lista de lo necesario para cerrar.
3. Si quiere, escriba una «Nota de cierre».
4. Pulse «Cerrar [nombre de la caja]» y confirme con «Cerrar caja».
5. Aparece el «Corte de caja» con folio (por ejemplo «CC-000001»): quién abrió, contó, verificó y cerró, y el detalle por método.
6. Pulse «Descargar PDF» o «Ver PDF».
7. Los cortes anteriores están en la tarjeta «Cortes», con filtros por caja, persona y fechas.

### Quién puede hacerlo

- **Cajero:** abrir su turno, vender, registrar entradas y salidas, contar, entregar y liberar su cajón.
- **Supervisor o gerente:** dar de alta cajas, recibir entregas, verificar y cerrar turnos, y ver los cortes.
- Quien declaró no puede verificar su propio turno. Quien abrió la caja no la puede cerrar.
