# Guía de reunión · El ecosistema HoundFe

## Cómo usar esta guía

Esta guía explica qué hace HoundFe y cómo mostrarlo en vivo. Está escrita para personas que no son técnicas.

- Cada apartado tiene la misma forma: **Para qué sirve**, **Cómo se conecta**, **Qué se puede hacer**, **Cómo hacerlo** y **Quién puede hacerlo**.
- Los pasos de **Cómo hacerlo** están numerados. Se pueden seguir tal cual frente al cliente.
- Los nombres de pantallas y botones van entre «comillas», igual que aparecen en pantalla.
- Algunas palabras de pantalla vienen del inglés. En el menú, «POS» quiere decir punto de venta. «SKU» es el código interno de un producto y «Stock» son las existencias.
- Si tiene poco tiempo, empiece por «Un día en la tienda». Cuenta la historia completa en pocos minutos y le dice a qué apartado ir para cada parte.
- Al final hay preguntas frecuentes y un glosario.

---

## Qué es HoundFe

HoundFe es un sistema para manejar una tienda (por ejemplo, una tienda de mascotas) de punta a punta. Tiene **tres partes** que trabajan juntas:

1. **El sistema de la tienda.** Es donde trabaja el equipo. Tiene dos caras:
   - **Punto de venta**: vender en mostrador, cobrar, apartar, hacer cotizaciones, manejar la caja y los pedidos con envío.
   - **Administración**: productos e inventario, clientes, compras a proveedores, colaboradores, tablero de ventas, usuarios y configuración.
2. **La tienda en línea.** Es el catálogo que ven los clientes desde su celular o computadora. Muestra los productos, precios y existencias que se cargan en el sistema de la tienda.
3. **El chatbot de WhatsApp.** Atiende a los clientes por WhatsApp. Responde preguntas, muestra productos y, cuando hace falta una persona, crea una **solicitud** para el equipo.

### Cómo se conectan

```
            ┌──────────────────────────────────┐
            │       SISTEMA DE LA TIENDA       │
            │ Punto de venta + Administración  │
            │ (productos, precios, clientes,   │
            │  ventas, caja, pedidos, envíos)  │
            └──────┬────────────────────▲──────┘
   productos,      │                    │   solicitudes,
   precios y       │                    │   apartados y
   existencias     ▼                    │   conversaciones
  ┌──────────────────────┐   ┌──────────┴───────────┐
  │   TIENDA EN LÍNEA    │   │ CHATBOT DE WHATSAPP  │
  │ (catálogo para los   │──►│ (atiende clientes y  │
  │  clientes)           │   │  comparte productos) │
  └──────────────────────┘   └──────────────────────┘
        «Pedir por WhatsApp» lleva al cliente
        de la tienda en línea al chatbot.
```

En palabras simples:

- **Todo nace en el sistema de la tienda.** Un producto se da de alta una sola vez. Su precio y existencias se usan en el punto de venta, en la tienda en línea y en el chatbot.
- **Lo que se vende baja el inventario** en todos lados al mismo tiempo.
- **El chatbot trabaja para el equipo.** Lo que no puede resolver solo llega al sistema como una solicitud. Una persona la atiende desde la pantalla de solicitudes.
- **Los clientes son los mismos** en las tres partes: una compra en mostrador y una plática por WhatsApp quedan en la misma ficha del cliente.

### Sucursales

Una **sucursal** es cada tienda física del negocio. Cada sucursal tiene su propio inventario, su caja, sus ventas, sus colaboradores y su configuración. Al entrar, cada persona trabaja en una sucursal. Si trabaja en varias, la elige al entrar y puede cambiar de sucursal sin salir del sistema. Así, el encargado de una tienda solo ve lo de su tienda, y el dueño puede ver todas.

### Usuarios, roles y permisos

Cada persona entra con **su propio usuario** (correo y contraseña). Lo que puede ver y hacer depende de su **rol**. Un rol es un paquete de **permisos** con un nombre, por ejemplo «Cajero», «Gerente» o «Repartidor». Un permiso es una acción concreta, como «Registrar ventas» o «Abrir turno de caja». El sistema solo le muestra a cada persona las pantallas y botones que su rol permite. Así, un repartidor solo ve sus rutas y un cajero solo ve lo que necesita para vender.

