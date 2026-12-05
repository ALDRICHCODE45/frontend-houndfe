# Guía para la reunión · Chatbot y Catálogo en línea

Esta parte del sistema une tres cosas: el **chatbot de WhatsApp**, que platica con los clientes; las **pantallas del equipo**, donde se atiende lo que el bot no puede resolver solo; y la **tienda en línea**, donde cualquier persona ve productos, precios y disponibilidad sin crear cuenta.

---

## 1. Qué hace el chatbot con el sistema (las solicitudes que llegan al equipo)

El chatbot contesta solo lo que puede: precios, existencias, horarios, pedidos. Cuando algo necesita a una persona, el bot **deja una solicitud** en el sistema y el equipo la ve en **Chatbot › Solicitudes**. Cada solicitud tiene folio (por ejemplo «S-000016»), cliente, tipo y un tiempo para atenderla.

**Tipos de solicitud** (así aparecen en pantalla):

| Tipo | Qué significa | Con qué parte del sistema se conecta |
|---|---|---|
| Reposición | Un cliente pide un producto agotado y quiere saber cuándo vuelve. | Productos y existencias; «Pedidos por reposición» en POS. |
| Caducidad | Se consulta la fecha de caducidad de un producto. | Productos (lotes y caducidades). |
| Zona de entrega | El cliente quiere envío a una dirección fuera de las zonas. La decisión vale para todos los que preguntaron por ese código postal. | Envíos (zonas de entrega). |
| Comprobante | El cliente mandó el comprobante de una transferencia y hay que confirmarlo. | Ventas (pagos de la venta). |
| Hablar con una persona | El cliente pide atención humana en vivo, ahora o en un horario agendado. | Atención del chatbot (horario y agendadas). |
| Queja | Una queja que requiere seguimiento. | — |
| Pregunta del bot | Una pregunta que el bot no supo contestar. | — |
| Descuento | El cliente pide un descuento. | Listas de precios. |
| Revisión de cobro de envío | El bot pide a una persona aprobar el cobro de envío de un pedido. | Envíos y ventas. |

**El reloj de cada solicitud.** Cada tipo tiene dos plazos: **atender** (que alguien la tome) y **resolver** (cerrarla). El reloj solo corre dentro del **horario de atención del chatbot**. Fuera de ese horario y en las **fechas cerradas** se detiene, y la solicitud dice «En pausa · se reanuda…».

**Quién puede hacer qué** (se asigna en Admin › Roles › «Asignar permisos»):

- **Ver solicitudes del chatbot:** ver la bandeja, el historial y el detalle, sin la conversación.
- **Atender solicitudes del chatbot:** tomar, liberar las propias, resolver, responder, chatear, enviar archivos y plantillas, finalizar y reagendar.
- **Asignación de solicitudes del chatbot:** pasar una solicitud a otra persona.
- **Conversaciones del chatbot:** leer lo que el cliente y el bot se escribieron.
- **Teléfono completo del cliente:** sin este permiso el teléfono se ve oculto («55 **** 4444»).
- **Configuración del chatbot:** ver o editar «Atención del chatbot» de la sucursal.
- **Configuración del chatbot en todas las sucursales:** usar «Aplicar a todas mis sucursales».

> Importante para la demo: casi todos los botones de una solicitud (Atender, Responder, Resolver, Cancelar, Reagendar, Enviar plantilla, chat en vivo) **le escriben al cliente por WhatsApp**. En una demo, úsalos solo con el número de prueba.

---

## 2. Bandeja de solicitudes

**Para qué sirve:** ver en un solo lugar todo lo que el bot pasó al equipo, con lo más urgente primero.

**Qué se ve:**

- Arriba, el resumen: «18 abiertas · 18 nuevas · 0 en atención · 18 vencidas».
- Pestañas: **Abiertas**, **Agendadas**, **Resueltas · 7 días**, **Canceladas · 7 días** e **Historial**. Las resueltas y canceladas se quedan una semana en su pestaña; después pasan al Historial.
- Filtros rápidos: **Mías**, **Sin responsable**, **Vencidas** y **Ventana por cerrar** (clientes a los que pronto ya no se les podrá escribir gratis; ver el punto 3).
- **Tipo · Todos**: un tipo de solicitud a la vez.
- Las solicitudes del mismo cliente van agrupadas bajo su nombre y teléfono.
- El semáforo del tiempo, con su leyenda al pie: A tiempo · Pasó la mitad del tiempo · Cerca de vencer · Vencida · En pausa fuera de horario · Agendada.

**Cómo hacerlo**

1. En el menú, abre **Chatbot › Solicitudes**.
2. Para ver solo lo urgente, pulsa **Vencidas**. Para ver lo que nadie ha tomado, pulsa **Sin responsable**.
3. Para buscar, escribe en «Folio o nombre del cliente» el folio completo (por ejemplo «S-000016»), el nombre o el teléfono.
4. Pulsa una fila para abrir la solicitud.
5. En el detalle verás:
   - **Cliente:** nombre o «Cliente sin vincular», teléfono y, si es cliente registrado, sus pedidos.
   - **Qué necesita el cliente:** el resumen que dejó el bot.
   - **Datos de la solicitud** según el tipo: producto y existencias; código postal y cuántos clientes preguntaron; comprobante con **Abrir original** y **Ver venta**.
   - **Conversación:** lo que se escribieron el cliente y el bot (solo con el permiso correspondiente).
   - **Otras solicitudes abiertas de este cliente**, **Avisos al cliente** e **Historial de la solicitud** (quién hizo qué y cuándo).
   - **Tiempo límite:** hasta cuándo hay para tomarla y para resolverla.
   - **Qué hacer:** solo los botones que esa solicitud y tu rol permiten. Si falta un permiso, el botón aparece apagado con «No tienes permiso para hacerlo».
6. Para volver, usa la flecha o «Solicitudes» en la parte de arriba.

**Detalle útil:** la dirección vieja «Decisiones pendientes» del POS lleva ahora a esta misma bandeja.

---

## 3. Atención del chatbot

**Para qué sirve:** decirle al sistema cuándo atiende el equipo y cuánto tiempo hay para cada tipo de solicitud. Es **por sucursal**. Se abre en **Sistema › Atención del chatbot** y tiene cinco pestañas. Al cambiar algo, aparece abajo una barra con «N cambios sin guardar», **Descartar cambios** y **Guardar cambios**. Al guardar se ve «Cambios guardados · Versión N. Las solicitudes abiertas se recalculan.»

> Ojo: si sales de la pantalla sin pulsar «Guardar cambios», lo que cambiaste se pierde (hoy no pregunta).

### Horario

**En palabras simples:** los días y horas en que el equipo atiende las solicitudes del chatbot. Fuera de ese horario el reloj de las solicitudes se pausa. Este horario **es solo del chatbot**. No cambia el horario de recolección en tienda, que está en Sistema › Envíos › Horario.

**Cómo hacerlo**

1. Pestaña **Horario**.
2. Prende o apaga cada día con su interruptor («Abierto» / «Cerrado»).
3. Haz clic en la hora y escribe. El campo se ilumina para indicar qué parte estás editando.
4. Para cortar el día (por ejemplo, comida), usa **Agregar horario**. Para repetir un día en otros, usa **Copiar a…**.
5. Para empezar con el mismo horario de la tienda, pulsa **Copiar horario de recolección** (después cada horario va por su lado).
6. A la derecha, el **Resumen** dice si está abierto ahora, la próxima fecha cerrada y cuántas horas a la semana se atiende.
7. Pulsa **Guardar cambios**.

### Fechas cerradas

**En palabras simples:** días completos sin atención, como feriados o inventario. Ese día el reloj de las solicitudes se pausa todo el día.

**Cómo hacerlo**

1. Pestaña **Fechas cerradas**.
2. En «Nueva fecha cerrada», elige el día en el calendario y pulsa **Agregar fecha**.
3. Opcional: escribe un motivo (hasta 80 letras), por ejemplo «Navidad».
4. Las fechas ya pasadas se marcan «Pasada» y se quitan juntas con **Quitar N pasadas**.
5. Pulsa **Guardar cambios**.

### Plazos

**En palabras simples:** cuánto tiempo hay, por tipo de solicitud, para que alguien la **tome** («Atender en») y para **cerrarla** («Resolver en»). Se cuentan solo en horas de atención.

- Ejemplos actuales: Reposición, 1 h para tomarla y 4 h para resolverla. Hablar con una persona, 10 min para tomarla y sin límite para cerrarla.
- **Comprobante** no tiene plazo para tomarlo: vence al cierre del día en que llega. Si llega a menos de 1 h del cierre («Margen antes del cierre»), vence al cierre del siguiente día hábil.
- Si alguien **libera** una solicitud, el plazo para tomarla vuelve a empezar; el de resolverla no.
- Al guardar se recalculan las solicitudes abiertas. Las cerradas no cambian.

**Cómo hacerlo:** pestaña **Plazos** → escribe el número y elige «min» o «h» en cada tipo → **Guardar cambios**. Si «Resolver» queda antes que «Atender», la pantalla avisa.

### Ventana de WhatsApp y plantilla

**En palabras simples:** WhatsApp deja escribirle gratis a un cliente **durante 24 horas** desde su último mensaje. Pasado ese tiempo solo se le puede escribir con una **plantilla** aprobada por WhatsApp, y eso **le cuesta al negocio**.

- **Avisar antes de que se cierre la ventana de WhatsApp** (hoy 2 h): con cuánta anticipación una solicitud entra al filtro «Ventana por cerrar» de la bandeja. Con 0 se apaga el aviso.
- **Plantilla de WhatsApp:** el nombre de la plantilla aprobada. Si está vacío (hoy lo está), el botón «Enviar plantilla» no aparece.
- **Idioma de la plantilla:** el idioma con que se aprobó (hoy «es_MX»).
- **Espera al tomar una conversación en vivo:** segundos (30 a 600; hoy 120) que espera el bot para confirmar que dejó de contestar cuando una persona toma la conversación.
- **Texto de costo al enviar una plantilla:** la advertencia que ve quien va a enviarla (hoy «Enviar la plantilla tiene un costo para el negocio.»).
- Estos cuatro datos son por sucursal: «Aplicar a todas» no los copia.

**Cómo hacerlo:** pestaña **Ventana y plantilla** → cambia el dato → **Guardar cambios**.

### Agendadas

**En palabras simples:** el cliente puede pedir que una persona lo atienda **a una hora** que elige entre las que el bot le ofrece.

- **Permitir conversaciones agendadas:** prende o apaga la opción.
- **Duración de cada horario (min):** de 5 a 240 (hoy 30).
- **Horarios que se ofrecen:** cuántas opciones le da el bot al cliente, de 1 a 10 (hoy 3).
- **Máximo por horario:** cuántas conversaciones caben a la misma hora, de 1 a 50 (hoy 3).
- Si después cierras ese día o cambias el horario y una cita ya no cabe, la solicitud queda **«Por reagendar»**. Nadie le avisa al cliente: alguien debe elegir otra hora con **Reagendar…** desde la solicitud.

**Cómo hacerlo:** pestaña **Agendadas** → ajusta los números → **Guardar cambios**.

### Aplicar a varias sucursales y solo lectura

- **Aplicar a todas mis sucursales** copia la configuración **guardada** de esta sucursal (horario, fechas cerradas, plazos, etc.) a las demás sucursales de la persona y recalcula sus solicitudes abiertas. Antes de confirmar muestra a qué sucursales llegaría. No copia la plantilla, su idioma, el texto de costo ni la espera. Requiere el permiso de todas las sucursales.
- Quien solo puede ver la configuración encuentra el aviso «Solo lectura» y el horario en texto, sin botones de guardar.

---

## 4. Catálogo en línea para clientes

**Para qué sirve:** cualquier persona, sin cuenta, consulta los productos de una sucursal: presentaciones, precio y si hay existencias. Desde ahí puede pedir por WhatsApp, cuando la sucursal tiene número configurado. El chatbot y la tienda usan los mismos productos, precios y existencias del sistema.

**Cómo se conecta con el resto**

- **Sistema › Catálogo online** (sucursal): publicar o despublicar la tienda, qué listas de precios se ofrecen y cuál sale primero, y cómo se muestran las existencias. Un cambio puede tardar hasta un minuto en verse.
- **Ficha de cada producto:** «Incluir en catálogo en línea» (si está apagado, el producto no sale) y la opción de ocultar el precio, que entonces dice «Consultar precio».
- Una sucursal sin catálogo publicado muestra «Esta sucursal aún no publica su catálogo» y ofrece ver otra.

**Cómo hacerlo (como cliente)**

1. Abre la dirección de la tienda (`/catalogo`). Arriba a la derecha, en **Sucursal · Elegir sucursal**, elige la sucursal (hoy solo Sucursal Centro está publicada).
2. **Buscar:** escribe en «Buscar productos o marcas» y pulsa **Buscar**. Hoy conviene buscar con una sola palabra, por ejemplo «croqueta» o «Royal».
3. **Categorías:** usa el botón **Categorías** de arriba o la lista **Filtrar por › Categoría** de la izquierda (**Ver más** muestra todas). En celular están en **Filtros** y se confirman con **Ver N productos**.
4. **Ordenar por:** **Novedades**, **Precio menor** o **Precio mayor**.
5. **Precios:** elige la lista (por ejemplo «Mayoreo»). Solo aparecen los productos que tienen precio en esa lista.
6. Abajo cambias de página con **Anterior**, los números y **Siguiente** («Mostrando 21–40 de 92 productos»).
7. Pulsa **Ver detalle** (o **Elegir presentación** si tiene varias) para ver el producto:
   - fotos, con **Ampliar imagen** para verlas grandes;
   - precio en MXN, o «Consultar precio»;
   - disponibilidad: «Disponible», «Pocas piezas» o «Agotado en Sucursal Centro»;
   - presentaciones, con su precio y disponibilidad;
   - datos de la sucursal: dirección, «Abierto hoy …», «Recoger en sucursal» y «Envío a domicilio · Según tu zona»;
   - **Compartir**, que copia el enlace del producto («Enlace copiado»).
8. **Pedir por WhatsApp** (o **Preguntar por WhatsApp** si está agotado): abre WhatsApp con el mensaje ya escrito, por ejemplo «Hola, quiero Croqueta … · Sucursal Centro» y el enlace del producto. El pie tiene **Pedidos y dudas por WhatsApp**. *Hoy estos botones no aparecen porque la sucursal no tiene número de WhatsApp capturado.*
9. **Volver al catálogo** regresa a la lista.
