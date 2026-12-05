# Guía de reunión · Productos e inventario

## Para qué sirve esta parte

Aquí vive todo lo que la tienda vende: productos (croquetas, juguetes, medicinas…) y servicios (baño, consulta, paseo). Cada producto guarda su nombre, códigos, precios, impuestos, fotos y existencias por sucursal. Lo que se captura aquí se usa en otras partes:

- **Punto de venta (Nueva venta):** los productos con «Vender en punto de venta» encendido aparecen en el catálogo de venta, con su precio y sus existencias. Cada venta descuenta piezas solas.
- **Tienda en línea (catálogo público):** los productos con «Incluir en catálogo en línea» encendido se ven en la página pública de la sucursal, con fotos, precio y disponibilidad.
- **Inventario:** cada entrada o salida de piezas (alta, ajuste o venta) queda anotada en un historial, el kárdex.
- **Compras, envíos y cotizaciones** usan estos mismos productos, precios y medidas de empaque.

Cada sucursal tiene sus propias existencias.

---

## Catálogo de productos

**Qué puedes hacer:** ver todos los productos de la sucursal con estado, tipo, categoría, marca, precio y existencias; buscar, filtrar, ordenar y elegir columnas.

**Cómo hacerlo**
1. En el menú izquierdo abre **POS → Productos**.
2. Para buscar, escribe en **«Buscar productos...»** el nombre, el SKU o el código de barras. Escribe las palabras como aparecen en el nombre: «alimento gato» solo encuentra los nombres que tienen esas dos palabras juntas.
3. Para ver solo productos o solo servicios, usa **«Tipo · Todos»**.
4. Para ordenar, abre el menú de la columna (por ejemplo **Precio**) y elige **«Ordenar ascendente»** u **«Ordenar descendente»**.
5. Con **«Columnas»** eliges qué columnas ver, su orden, si se fijan a un lado y la densidad (Compacta, Normal o Cómoda). **«Restablecer columnas»** regresa al diseño original.
6. Abajo eliges cuántos productos ver por página y cambias de página.
7. En cada fila, el botón **⋮** («Acciones de…») ofrece **Ver detalles**, **Editar** y **Eliminar…**.

**Cómo leer la lista**
- Estado **Activo** o **Sin stock**. En Stock, un aviso amarillo marca pocas piezas y uno rojo, cero.
- Un producto con variantes dice, por ejemplo, «8 · 2 variantes».
- En el celular la lista se ve como tarjetas, con **Filtros** y orden arriba.

**Quién puede:** cualquiera con permiso de ver productos. El rol Vendedor solo ve la lista y las fichas, sin crear, editar ni eliminar.

---

## Crear un producto

Hay dos formas.

### Alta rápida (lo básico para vender ya)
1. En **POS → Productos** pulsa **«Nuevo producto»**. Se abre un panel a la derecha.
2. Llena **Nombre** (mínimo 2 letras) y, si los tienes, **SKU**, **Código de barras**, **Categoría**, **Marca**, **Precio de venta**, **Stock**, **Stock mínimo**, **Descripción** y **Ubicación en almacén**.
3. Revisa los interruptores: **Usar stock**, **Vender en POS**, **Catálogo online**, **Cobrar impuestos**.
4. Pulsa **«Crear producto»**. Si el SKU o el código de barras ya existen, el campo se marca en rojo: «Ya existe un producto o variante con ese SKU».

### Editor completo (todos los datos)
1. Pulsa **«Nuevo producto»** y, al final del panel, en **«Más opciones»**, usa **«ir al editor completo»**. El editor se divide en pestañas: **Identidad**, **Presentaciones** y **Contenido**.
2. **Identidad:**
   - Elige **Tipo**: Producto o Servicio. Un servicio no lleva inventario.
   - Llena **Nombre**, **Unidad** (Unidad, Caja, Bolsa, Metro, Kilogramo, Gramo, Litro…), **Categoría**, **Marca**, **Ubicación en almacén** y **Descripción**.
   - En **Códigos** van el **Código de barras**, el **SKU** y la **Clave SAT** (escribe una palabra y elige de la lista).
   - En **Dónde se vende** están **Vender en punto de venta**, **Incluir en catálogo en línea** y **Requerir receta médica**.
3. **Presentaciones:** costo, impuestos, existencias y precios (ver la sección siguiente).
4. Pulsa **«Crear producto»**. El botón se activa cuando el producto tiene nombre.
5. A la derecha, un resumen muestra precio, costo, margen y stock, y una lista de **Datos operativos** (nombre, precio, categoría y, ya creado, al menos una imagen).

**Fotos:** se suben después de crear el producto. En la ficha, ve a **Presentaciones → Imágenes**, pulsa **«Subir fotos»** o arrastra los archivos (JPG, PNG, WEBP o GIF, máx. 10 MB). La primera foto es la principal: la que se ve en la venta y en la tienda. Con **«Ver imagen completa»** la ves en grande. Desde ahí puedes **«Marcar como principal»** o **«Eliminar…»**.

**Editar:** abre el producto, cambia lo que necesites y pulsa **«Guardar»**. Si intentas salir sin guardar, el sistema pregunta **«¿Salir sin guardar?»**.

**Eliminar:** en la lista, **⋮ → «Eliminar…» → «Eliminar»**. Un producto que ya tuvo ventas no se puede eliminar. Para retirarlo, apaga **Vender en punto de venta** e **Incluir en catálogo en línea**.

**Quién puede:** gerentes y administradores (rol Manager o Super Admin).

---

## Precios y variantes

### Costo e impuestos
1. En **Presentaciones → Costo e impuestos** elige si el costo que escribes es **«Neto · sin impuestos»** o **«Bruto · con impuestos»**, y escribe el **Costo**.
2. Con **«Cobrar impuestos»** encendido eliges **IVA** (16 %, 8 %, 0 % o Exento) e **IEPS**.

### Precios por lista
- Cada producto puede tener un precio distinto en cada lista: **PUBLICO**, **Empleados**, **Mayoreo**, **Veterinarias**.
- Los precios se escriben **con impuestos incluidos**. La tabla muestra al lado el margen y la ganancia por pieza.
- Ojo para la reunión: hoy el margen se calcula sobre el precio con IVA, así que la ganancia que muestra incluye el IVA.
- En la venta, si la lista elegida no tiene precio para un producto, se usa el de PUBLICO y el sistema lo avisa.
- Para agregar una lista que el producto no tiene, usa **«Agregar lista de precios»**.

### Variantes (tallas, colores, sabores…)
1. En **Presentaciones** enciende **«Tiene variantes»**. Desde ese momento el stock se maneja por variante.
2. Pulsa **«Agregar variante»**. Elige la **Opción** (Tamaño, Color, Material, Estilo), escribe el **Valor** (por ejemplo «Chico») y, si quieres, el SKU, el código de barras, las existencias, el mínimo y el costo propio. Pulsa **«Agregar variante»**.
3. En la tabla de variantes escribe el **Precio público** de cada una. **Importante:** hoy una variante sin precio propio se vende a $0.00 y no aparece en la tienda en línea. Ponle precio a todas.
4. En la ficha, el precio de cada variante se guarda solo al salir del campo o al pulsar Enter.

**Quién puede:** gerentes y administradores.

---

## Inventario: existencias, ajustes y kárdex

**Cómo entran y salen las piezas**
- **Alta:** las piezas que pones al crear el producto quedan como movimiento **«Inicial»**.
- **Ventas:** cada venta descuenta piezas sola y queda anotada como **«Venta»**.
- **Ajustes:** cualquier otro cambio se hace con un ajuste y un motivo. En la ficha, el número de existencias ya no se puede escribir a mano («Se ajusta desde Inventario»).

**Ver existencias y el historial (kárdex)**
1. Abre el producto y entra a la pestaña **Inventario**.
2. Arriba están **Total** y **Vendible**, y una fila por producto o por variante.
3. Abajo, **Movimientos** muestra cada entrada o salida: fecha, quién lo hizo, motivo, cambio (+/−) y cómo quedó el saldo. Con variantes puedes filtrar por cada una.

**Hacer un ajuste de stock**
1. En **Inventario**, junto a la fila del producto o la variante, pulsa **«Ajustar»**.
2. Elige el tipo:
   - **Sumar:** entran piezas.
   - **Restar:** salen piezas.
   - **Conteo físico:** escribes cuántas contaste y el sistema calcula la diferencia («Diferencia: −2»).
3. Escribe la **Cantidad**. Arriba ves **«Quedará en …»**.
4. Elige el **Motivo**: Conteo físico, Merma/daño, Caducado, Robo/pérdida, Corrección de captura u Otro. «Otro» pide una nota.
5. Pulsa **«Aplicar ajuste»**. El stock nunca puede quedar en negativo.

**Ejemplo comprobado en la auditoría:** entrada de 20 → conteo físico de 18 (−2) → una bolsa rota (−1) → venta de 2 = **15 piezas**. Así se ve en el kárdex, en la lista de productos y en la venta.

**Quién puede:** ver el inventario necesita el permiso de consultar inventario (gerentes). Hacer ajustes necesita además el permiso de ajustar. El rol Vendedor no ve la pestaña Inventario.

---

## Contenido para la tienda en línea (editorial) y publicar

**Para qué sirve:** escribir cómo se presenta el producto al cliente en la tienda en línea, separado de los datos del punto de venta: un título comercial, una descripción y datos como especie, etapa de vida, formato del alimento o peso neto. El punto de venta no cambia con esto.

**Cómo hacerlo**
1. Abre el producto y entra a la pestaña **Contenido** (o a su pantalla de contenido).
2. Pulsa **«Empezar ficha»**. Se crea un **Borrador**.
3. En **Familia** elige qué tipo de producto es: Accesorios, Alimento, Cuidado y salud, Higiene, Hábitat, Juguetes o Premios y snacks. La familia decide qué datos se piden. Por ejemplo, Alimento pide especie, formato, contenido y peso neto, y para cada dato la **Fuente** y la fecha de revisión.
4. Escribe el **Título comercial** (hasta 200 caracteres) y la **Descripción**.
5. Pulsa **«Guardar»**. Arriba aparece la lista de lo que falta para publicar, por ejemplo «Falta el título comercial.» o «Elige el tipo de producto.». **«Publicar»** solo se activa cuando no falta nada y no hay cambios sin guardar.
6. **«Historial»** muestra lo guardado y en qué cambia el borrador frente a lo publicado.
7. Pulsa **«Publicar»**. La ficha pasa a **«Publicado»**.
8. Para cambiarla después, pulsa **«Empezar desde lo publicado»**, edita, guarda y publica otra vez.
9. **«Descartar borrador»** borra el borrador (pide confirmación; lo publicado no cambia). **«Despublicar»** retira la ficha publicada.

**Cómo se conecta con la tienda en línea**
- La tienda (**/catalogo/«sucursal»**) muestra los productos con «Incluir en catálogo en línea», su foto principal, el precio de las listas públicas y si hay piezas.
- El título y la descripción de la ficha publicada solo se usan cuando, en **Sistema → Catálogo online**, está encendido **«Mostrar solo productos con ficha publicada»**. Con ese interruptor encendido, la tienda solo muestra los productos que tienen ficha publicada. Hoy está apagado en Sucursal Centro, así que la tienda sigue mostrando el nombre y la descripción del punto de venta, aunque se publique la ficha.
- En la tienda, el cliente puede ampliar la foto con **«Ampliar imagen»** y elegir la presentación (variante).

**Quién puede:** los permisos de contenido se asignan a mano y ningún rol los trae por defecto, ni siquiera Manager. Hoy solo el Super Admin puede escribir y publicar fichas. Hay tres permisos distintos: ver, editar y publicar.
