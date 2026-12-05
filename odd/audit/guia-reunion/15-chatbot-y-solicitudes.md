
---

## 15. Chatbot de WhatsApp y solicitudes al equipo

### Para qué sirve

El chatbot platica con los clientes por WhatsApp. Contesta solo lo que puede: precios, existencias, horarios y pedidos. Cuando algo necesita a una persona, deja una **solicitud** en el sistema y el equipo la atiende desde la pantalla de solicitudes.

### Cómo se conecta

- **Productos y precios:** el chatbot usa los mismos productos, precios y existencias del sistema.
- **Promociones:** ofrece las promociones marcadas como «Disponible para el chatbot (WhatsApp)».
- **Datos bancarios:** envía las cuentas activas al cliente que quiere pagar por transferencia.
- **Envíos:** usa las mismas zonas y el mismo apoyo de envío. Si no conoce un código postal, pide al equipo decidir la zona.
- **Ventas:** puede crear apartados para pagar en tienda, y el equipo confirma comprobantes de transferencia.
- **Pedidos por reposición:** anota a los clientes que esperan un producto agotado.
- **Clientes:** el cliente que escribe puede quedar registrado con sus mascotas.
- **Campana de avisos:** el equipo recibe aviso de las solicitudes nuevas y por vencer.

### Tipos de solicitud que llegan al equipo

| Tipo (como aparece en pantalla) | Qué significa |
|---|---|
| Reposición | Un cliente pide un producto agotado y quiere saber cuándo vuelve. |
| Caducidad | Se consulta la fecha de caducidad de un producto. |
| Zona de entrega | El cliente quiere envío a un código postal que todavía no tiene zona. |
| Comprobante | El cliente mandó el comprobante de una transferencia y hay que confirmarlo. |
| Hablar con una persona | El cliente pide atención humana, ahora o a una hora agendada. |
| Queja | Una queja que requiere seguimiento. |
| Pregunta del bot | Una pregunta que el chatbot no supo contestar. |
| Descuento | El cliente pide un descuento. |
| Revisión de cobro de envío | El chatbot pide a una persona aprobar el cobro de envío de un pedido. |

Cada solicitud tiene un folio (por ejemplo «S-000016») y un tiempo para atenderla. Ese reloj solo corre dentro del horario de atención del chatbot.

### Qué se puede hacer

- Ver todas las solicitudes en una bandeja, con lo más urgente primero.
- Filtrar por «Mías», «Sin responsable», «Vencidas» y «Ventana por cerrar».
- Abrir una solicitud y ver el cliente, lo que necesita, la conversación y el historial.
- Tomar, responder, resolver, pasar a otra persona o reagendar una solicitud.
- Configurar el horario de atención, las fechas cerradas y los plazos de cada tipo.
- Configurar la plantilla de WhatsApp y las conversaciones agendadas.
- Revisar los pedidos por reposición.

### Cómo hacerlo

**Revisar la bandeja de solicitudes**
1. En el menú, abra «Chatbot» → «Solicitudes».
2. Arriba verá el resumen, por ejemplo «18 abiertas · 18 nuevas · 0 en atención».
3. Use las pestañas «Abiertas», «Agendadas», «Resueltas · 7 días», «Canceladas · 7 días» e «Historial».
4. Pulse «Vencidas» para ver lo urgente o «Sin responsable» para ver lo que nadie ha tomado.
5. Busque en «Folio o nombre del cliente».
6. El color de cada solicitud indica su tiempo: a tiempo, pasó la mitad, cerca de vencer, vencida, en pausa o agendada.

**Abrir una solicitud**
1. Pulse una fila.
2. Verá el «Cliente», «Qué necesita el cliente» (el resumen del chatbot) y los datos según el tipo (producto, código postal o comprobante).
3. Verá la «Conversación» entre el cliente y el chatbot, si su rol lo permite.
4. Verá el «Tiempo límite» y el «Historial de la solicitud».
5. En «Qué hacer» aparecen solo los botones que esa solicitud y su rol permiten.
6. Casi todos esos botones le escriben al cliente por WhatsApp. En una demostración, úselos solo con un número de prueba.

**Revisar los pedidos por reposición**
1. Abra «POS» → «Pedidos por reposición».
2. Use las pestañas «En espera», «Apartados», «Confirmados», «Vencidos» y «Cancelados».
3. En «En espera» verá el lugar de cada cliente en la fila.
4. Cuando llega mercancía, el sistema aparta las piezas por orden de llegada. El cliente tiene 24 horas para confirmar.
5. Toque el folio para ver el detalle, con el teléfono del cliente para llamarle.
6. Para cancelar un pedido, pulse «Cancelar pedido» y escriba un motivo amable. El cliente lo recibe por WhatsApp.

### Atención del chatbot

Se abre en «Sistema» → «Atención del chatbot». Es **por sucursal** y tiene cinco pestañas: «Horario», «Fechas cerradas», «Plazos», «Ventana y plantilla» y «Agendadas». Al cambiar algo, abajo aparece «N cambios sin guardar». Pulse siempre «Guardar cambios» antes de salir.

**Horario: cuándo atiende el equipo**

Son los días y horas en que el equipo atiende las solicitudes del chatbot. Fuera de ese horario, el reloj de las solicitudes se pausa y la solicitud dice «En pausa · se reanuda…». Este horario es solo del chatbot; el horario para recoger en tienda está en «Sistema» → «Envíos» → «Horario».

**Mensaje fuera de horario:** si un cliente escribe cuando el equipo no atiende, el chatbot le contesta con el horario real. Por ejemplo: «En este momento estamos fuera de horario. Volvemos a atender el lunes a las 9:00 a. m.; ya dejé su solicitud y le escriben en cuanto abramos.»

1. Abra la pestaña «Horario».
2. Encienda o apague cada día («Abierto» / «Cerrado»).
3. Haga clic en la hora y escriba. El campo se ilumina mientras lo edita.
4. Para cortar el día (por ejemplo, la comida), use «Agregar horario». Para repetir un día en otros, use «Copiar a…».
5. Para empezar con el horario de la tienda, pulse «Copiar horario de recolección».
6. A la derecha, el «Resumen» dice si está abierto ahora, la próxima fecha cerrada y cuántas horas a la semana se atiende.
7. Pulse «Guardar cambios».

**Fechas cerradas: días sin atención**
1. Abra la pestaña «Fechas cerradas».
2. En «Nueva fecha cerrada», elija el día y pulse «Agregar fecha».
3. Si quiere, escriba un motivo, por ejemplo «Navidad».
4. Las fechas pasadas se quitan juntas con «Quitar N pasadas».
5. Pulse «Guardar cambios». Ese día el reloj de las solicitudes se pausa completo.

**Plazos: cuánto tiempo hay para cada solicitud**

Cada tipo tiene dos plazos: «Atender en» (que alguien la tome) y «Resolver en» (cerrarla). Solo cuentan las horas de atención. Por ejemplo: una reposición, 1 hora para tomarla y 4 horas para resolverla. Un comprobante vence al cierre del día en que llega.

1. Abra la pestaña «Plazos».
2. En cada tipo, escriba el número y elija «min» o «h».
3. Pulse «Guardar cambios». Las solicitudes abiertas se recalculan.

**Ventana de 24 horas de WhatsApp y plantilla**

WhatsApp permite escribirle gratis a un cliente durante 24 horas desde su último mensaje. Después, solo se le puede escribir con una **plantilla** aprobada por WhatsApp, y eso tiene un costo para el negocio.

1. Abra la pestaña «Ventana y plantilla».
2. En «Avisar antes de que se cierre la ventana de WhatsApp», elija con cuánta anticipación una solicitud entra al filtro «Ventana por cerrar».
3. En «Plantilla de WhatsApp», escriba el nombre de la plantilla aprobada y su idioma. Con la plantilla puesta, en las solicitudes aparece el botón «Enviar plantilla».
4. En «Texto de costo al enviar una plantilla», escriba la advertencia que verá el equipo antes de enviarla.
5. En «Espera al tomar una conversación en vivo», elija cuántos segundos espera el chatbot antes de dejar la plática a la persona.
6. Pulse «Guardar cambios».

**Conversaciones agendadas**

El cliente puede pedir que una persona lo atienda a una hora que elige entre las que el chatbot le ofrece.

1. Abra la pestaña «Agendadas».
2. Encienda «Permitir conversaciones agendadas».
3. Elija la «Duración de cada horario (min)», cuántos «Horarios que se ofrecen» al cliente y el «Máximo por horario».
4. Pulse «Guardar cambios».
5. Si después cierra un día y una cita ya no cabe, la solicitud queda «Por reagendar». Alguien debe elegir otra hora con «Reagendar…» desde la solicitud.

**Copiar la configuración a otras sucursales**
1. Guarde primero los cambios.
2. Pulse «Aplicar a todas mis sucursales». Antes de confirmar, el sistema muestra a qué sucursales llegaría.
3. Se copian horario, fechas cerradas, plazos y agendadas. La plantilla y su idioma se quedan por sucursal.

### Quién puede hacerlo

- **Ver solicitudes:** ver la bandeja y el detalle.
- **Atender solicitudes:** tomar, responder, resolver y reagendar.
- **Asignar solicitudes:** pasar una solicitud a otra persona.
- **Ver conversaciones:** leer lo que se escribieron el cliente y el chatbot.
- **Ver el teléfono completo:** sin este permiso, el teléfono se ve oculto («55 **** 4444»).
- **Configurar la atención del chatbot:** en una sucursal, o en todas con «Aplicar a todas mis sucursales».
- El cajero puede atender solicitudes. El gerente puede cancelar pedidos por reposición.
- Quien solo puede ver la configuración encuentra el aviso «Solo lectura».
