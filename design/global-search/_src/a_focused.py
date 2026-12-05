"""Artboards 04–06 on top of direction A: sale context, states, phone 390."""
from lib import *  # noqa: F401,F403
from a_directions import L, prod_row, cust_row, sale_row, act_row, page_row, a_cro_list


def ctx_rows(customer=None, active=0, total=CART_TOTAL):
    if customer:
        items = [('user', 'Cambiar cliente', f'Ahora: {customer} · mascota Max', ''),
                 ('ext', f'Ver ficha de {customer.split()[0]}', '14 compras · última 3 dic', ''),
                 ('truck', 'Pasar a pedido', 'Dirección guardada: Av. Álvaro Obregón 120, Roma Norte', ''),
                 ('list', 'Cambiar lista de precios', 'Ahora: PUBLICO', ''),
                 ('percent', 'Descuento a toda la venta', 'Porcentaje o monto, con motivo', ''),
                 ('wallet', f'Cobrar {money(total)}', '6 unidades', kbd('F8'))]
    else:
        items = [('user', 'Asignar cliente', 'Busca por nombre, teléfono o mascota', ''),
                 ('truck', 'Pasar a pedido', 'Paquetería, reparto propio o recoger en tienda', ''),
                 ('list', 'Cambiar lista de precios', 'Ahora: PUBLICO', ''),
                 ('percent', 'Descuento a toda la venta', 'Porcentaje o monto, con motivo', ''),
                 ('wallet', f'Cobrar {money(total)}', '6 unidades', kbd('F8'))]
    return [act_row(i, t, c, shortcut=s, on=(k == active), oid=f'ctx{k}') for k, (i, t, c, s) in enumerate(items)]


RECENT = [row('user', 'Bruno Hernández', f'<span class="fig">55 1234 5678</span><span class="dot">·</span>{ic("paw")}Max<span class="dot">·</span>cliente', '', '', oid='r1', lead='<span class="gs-ic av">BH</span>'),
          row('receipt', 'A-202612-000123', 'Venta · Bruno Hernández · hoy 12:10', '<b class="fig">$1,867.70</b><span class="gs-badge ok">Pagada</span>', '', oid='r2'),
          row('bone', 'Alimento Premium para Perro Adulto 15 kg', 'Producto · Pro Plan', price_meta(1249, 66), '', oid='r3')]
FREQ = [act_row('sale', 'Nueva venta', 'POS', oid='f1'), page_row('package-open', 'Pedidos', 'POS · 4 por entregar', oid='f2'), act_row('banknote', 'Hacer corte de caja', 'Caja', oid='f3')]


def clear_link():
    return '<button type="button" class="gs-more" style="color:var(--hf-muted)">Borrar recientes</button>'


def recent_group(rows=RECENT, gid='rc'):
    return (f'<div class="gs-grp" role="group" aria-labelledby="g-{gid}"><div class="gs-gh"><span id="g-{gid}">Recientes</span>{clear_link()}</div>{"".join(rows)}</div>')


# ─────────────────────────── 04 · Context on the sale screen ───────────────────────────
def a04():
    hints = [(kbd('↑', '↓'), 'Navegar'), (kbd('↵'), 'Ejecutar'), (kbd('F8'), 'Cobrar'), (kbd('Esc'), 'Cerrar')]
    lst1 = (f'<div class="gs-list" role="listbox" id="gs-list">' + group('En esta venta · Venta 1', ctx_rows(), gid='ev') + recent_group()
            + group('Frecuentes', FREQ, gid='fq') + '</div>')
    p1 = palette(gs_input('', aid='ctx0', placeholder='Busca productos, clientes, ventas o una acción') + lst1 + footer(hints), top=40, left=L, height=688)
    f1 = pos(overlay=p1) + pin(1, 108, L - 12) + pin(2, 120, L + 650) + pin(3, 356, L + 610) + pin(4, 432, L - 12) + pin(5, 600, L - 12)
    # frame 2: «bru» on the sale, dark
    bru = (group('Clientes · 2', [row('user', '[[Bru]]no Hernández', f'<span class="fig">55 1234 5678</span><span class="dot">·</span>{ic("paw")}Max<span class="dot">·</span>14 compras',
                                      '', f'<button type="button" class="btn sm primary">{ic("user", "xs")}Asignar a esta venta<span class="kbd">Ctrl ↵</span></button>', on=True, oid='b1', lead='<span class="gs-ic av">BH</span>'),
                                  row('user', 'Diana Paz Olvera', f'<span class="fig">55 3321 0098</span><span class="dot">·</span>{ic("paw")}[[Bru]]no<span class="dot">·</span>2 compras', '',
                                      f'<button type="button" class="ibtn sm out" aria-label="Asignar a Diana Paz Olvera a esta venta" title="Asignar a esta venta">{ic("user")}</button>', oid='b2', lead='<span class="gs-ic av">DP</span>')], gid='bc')
           + group('Productos · 1', [row('paw', 'Cepillo de cerdas suaves para perro', 'Sin marca · coincide con «[[bru]]sh» (etiqueta)', price_meta(129, 14), add_btn(False, 'Cepillo de cerdas suaves para perro'), oid='b3')], gid='bp')
           + group('Ventas · 2', [sale_row('A-202612-000123', '[[Bru]]no Hernández<span class="dot">·</span>hoy 12:10<span class="dot">·</span>Mostrador', 1867.70, 'Pagada', 'ok', oid='b4'),
                                  sale_row('A-202612-000115', '[[Bru]]no Hernández<span class="dot">·</span>3 dic, 18:12<span class="dot">·</span>Mostrador', 1249, 'Pagada', 'ok', oid='b5')], gid='bs'))
    p2 = palette(gs_input('bru', aid='b1', count='5 resultados') + f'<div class="gs-list" role="listbox" id="gs-list">{bru}</div>' + footer([(kbd('↑', '↓'), 'Navegar'), (kbd('↵'), 'Abrir ficha'), (kbd('Ctrl', '↵'), 'Asignar a esta venta'), (kbd('Esc'), 'Cerrar')]),
                 top=64, left=L)
    toast = ''
    f2 = pos(overlay=p2) + pin(6, 150, L + 650) + pin(7, 150, L - 12)
    # frame 3: with customer, light
    lst3 = (f'<div class="gs-list" role="listbox" id="gs-list">' + group('En esta venta · Bruno Hernández', ctx_rows('Bruno Hernández', active=2), gid='ev3')
            + recent_group(RECENT[1:], gid='rc3') + '</div>')
    toast = (f'<div class="toastx" role="status" style="right:24px;top:72px;z-index:40"><span class="ti">{ic("check", "")}</span><span><b>Cliente asignado</b><p>Bruno Hernández · se aplicó «Regalo de bienvenida» −5 %</p></span>'
             f'<button type="button" class="btn sm">{ic("undo", "xs")}Deshacer</button><span class="bar"></span></div>')
    p3 = palette(gs_input('', aid='ctx2', placeholder='Busca productos, clientes, ventas o una acción') + lst3 + footer(hints), top=40, left=L - 120, height=600)
    f3 = pos('Bruno Hernández', overlay=p3 + toast) + pin(8, 108, L - 132) + pin(9, 226, L + 530) + pin(10, 80, 1340)
    body = (board_head('Contexto en la pantalla de venta',
                       'Abrir el buscador en la venta, sin escribir nada, muestra primero lo que se puede hacer <b>con esta venta</b>, en el orden en que suele hacerse; luego recientes y frecuentes. Al escribir, el grupo «En esta venta» se filtra como cualquier otro y los clientes ofrecen «Asignar a esta venta».',
                       ['S2 (3)', 'S2 (4)', 'S3'])
            + frame('1 · Venta sin cliente, campo vacío', '«En esta venta» arriba, la primera acción resaltada; ↵ la ejecuta.', f1)
            + legend([(1, 'El nombre de la venta en el encabezado del grupo («Venta 1» o el cliente) para que quede claro sobre qué venta se actúa.'),
                      (2, '«Asignar cliente» lleva al alcance Clientes con el campo listo; elegir un cliente lo asigna y cierra.'),
                      (3, '«Cobrar $1,673.00» muestra el total y el atajo real <kbd class="kbd">F8</kbd>. Sin productos, «Cobrar» y «Pasar a pedido» no aparecen (no hay nada que cobrar), en lugar de mostrarse deshabilitados.'),
                      (4, 'Recientes: lo último que abriste desde el buscador (por usuario y sucursal, en este equipo). «Borrar recientes» los quita.'),
                      (5, 'Frecuentes: lo que más usas; se aprende solo. Las acciones sin permiso nunca entran en recientes ni en frecuentes.')])
            + frame('2 · «bru» en la venta', 'Tema oscuro. Los clientes ofrecen «Asignar a esta venta»; ↵ abre la ficha.', f2, theme='dark')
            + legend([(6, 'Acción principal en la fila resaltada con <kbd class="kbd">Ctrl ↵</kbd>; las demás filas de cliente tienen un botón de icono con nombre accesible.'),
                      (7, 'El cliente coincide por nombre, teléfono o mascota: «Diana Paz Olvera» sale porque su mascota se llama Bruno.')])
            + frame('3 · Venta con cliente', 'Tras asignar a Bruno: el grupo cambia a acciones sobre su venta y aparece el aviso con «Deshacer».', f3)
            + legend([(8, 'Con cliente: «Cambiar cliente», «Ver ficha de Bruno» y «Pasar a pedido» propone su dirección guardada.'),
                      (9, 'La acción resaltada recuerda la última que usaste en esta venta.'),
                      (10, 'El aviso dice qué cambió (promoción aplicada) y permite deshacer; no se anuncia éxito antes de que el servidor responda.')]))
    return '04-contexto-venta.html', 'Contexto en la venta', body


# ─────────────────────────── 05 · States ───────────────────────────
def spec(title, cap, box, theme='light'):
    th = 'Claro' if theme == 'light' else 'Oscuro'
    return f'<div class="spec"><p class="cap"><b>{title}</b> <span class="badge nodot">{th}</span><br>{cap}</p><div class="spec-stage {theme}">{box}</div></div>'


def sk_row():
    return ('<div class="gs-r" aria-hidden="true"><span class="sk" style="width:32px;height:32px;border-radius:8px"></span><span class="gs-t" style="gap:6px">'
            '<span class="sk" style="width:62%;height:12px"></span><span class="sk" style="width:40%;height:10px"></span></span><span class="sk" style="width:64px;height:12px"></span></div>')


def a05():
    H = [(kbd('↑', '↓'), 'Navegar'), (kbd('↵'), 'Abrir'), (kbd('Esc'), 'Cerrar')]
    # 1 empty outside the sale
    s1 = palette_box(gs_input('') + f'<div class="gs-tip">{ic("info", "xs")}Escribe <kbd class="kbd">&gt;</kbd> para acciones · <kbd class="kbd">#</kbd> para folios y guías · <kbd class="kbd">@</kbd> para clientes</div>'
                     + f'<div class="gs-list" role="listbox" id="l1">{recent_group(gid="s1r")}{group("Frecuentes", FREQ, gid="s1f")}</div>' + footer(H))
    # 2 loading
    s2 = palette_box(gs_input('croq', aid='', count='Buscando productos, clientes y ventas…')
                     + '<div class="gs-list" role="listbox" id="l2" aria-busy="true">'
                     + group('Acciones · 1', [act_row('package', '[[Cr]]ear producto', 'Productos', on=True, oid='l2a')], gid='s2a')
                     + f'<div class="gs-grp"><div class="gs-gh"><span>Productos, clientes y ventas</span><span class="row g4 xsmall muted">{ic("refresh", "xs")}Buscando…</span></div>{sk_row()}{sk_row()}{sk_row()}</div></div>'
                     + footer(H))
    # 3 no results in a scope
    s3 = palette_box(gs_input('croqetas', token=('user', 'Clientes'), count='Sin resultados en Clientes. 23 en Todo.')
                     + f'<div class="gs-empty">{ic("search-x", "")}<h3>No encontramos «croqetas» en Clientes</h3><p>Busca por nombre, teléfono o mascota. En los demás tipos sí hay resultados.</p></div>'
                     + '<div class="gs-list" role="listbox" id="l3">' + group('Prueba con', [row('search', 'Buscar «croqetas» en Todo', '23 productos · 1 cotización', '', kbd('⌫'), on=True, oid='l3a', tone='act'),
                                                                                            act_row('user-plus', 'Crear cliente «croqetas»', 'Clientes · abre el formulario con ese nombre', oid='l3b')], gid='s3a') + '</div>'
                     + footer([(kbd('↵'), 'Elegir'), (kbd('⌫'), 'Quitar filtro'), (kbd('Esc'), 'Cerrar')]))
    # 4 no results anywhere
    s4 = palette_box(gs_input('xoloitzcuintle', count='Sin resultados')
                     + f'<div class="gs-empty">{ic("search-x", "")}<h3>No encontramos «xoloitzcuintle»</h3><p>Revisa la ortografía o busca por SKU, código de barras, teléfono o folio («A-», «C-»).</p></div>'
                     + '<div class="gs-list" role="listbox" id="l4">' + group('Puedes', [act_row('package', 'Crear producto «xoloitzcuintle»', 'Productos', on=True, oid='l4a'),
                                                                                          act_row('user-plus', 'Crear cliente «xoloitzcuintle»', 'Clientes', oid='l4b')], gid='s4a') + '</div>' + footer(H))
    # 5 error
    s5 = palette_box(gs_input('cro', count='No se pudo buscar en productos, clientes ni ventas.')
                     + f'<div class="gs-err" role="alert">{ic("wifi-off")}<span class="grow"><b>No pudimos buscar productos, clientes ni ventas</b><br>Revisa tu conexión e intenta de nuevo. Las páginas y acciones de abajo sí funcionan.</span>'
                     f'<button type="button" class="btn sm">{ic("refresh", "xs")}Reintentar</button></div>'
                     + '<div class="gs-list" role="listbox" id="l5">' + group('Acciones · 2', [act_row('package', '[[Cr]]ear producto', 'Productos', on=True, oid='l5a'), act_row('user-plus', '[[Cr]]ear cliente', 'Clientes', oid='l5b')], gid='s5a') + '</div>' + footer(H))
    # 6a no permission: no read:Customer, no create:Product / create:Customer
    p_rows = [prod_row(0, on=True), prod_row(1), prod_row(2)]
    s6a = palette_box(gs_input('cro', aid='p0', count='26 resultados') + '<div class="gs-list" role="listbox" id="l6a">'
                      + group('Productos · 23', p_rows, more='Ver los 23', gid='s6p')
                      + group('Ventas y pedidos · 1', [sale_row('A-202612-000121', f'Ana [[Cro]]tte Ruiz<span class="dot">·</span>hoy 11:42<span class="dot">·</span>{ic("package")}Paquetería', 1438, 'Por entregar', 'warn', icon='package-open', oid='s6s')], gid='s6s')
                      + '</div>' + footer(DEFAULT_HINTS))
    # 6b phone masked
    s6b = palette_box(gs_input('cro', aid='c0', count='2 clientes', token=('user', 'Clientes')) + '<div class="gs-list" role="listbox" id="l6b">'
                      + group('Clientes · 2', [cust_row(0, on=True, masked=True), cust_row(1, masked=True)], gid='s6c') + '</div>'
                      + footer([(kbd('↑', '↓'), 'Navegar'), (kbd('↵'), 'Abrir ficha'), (kbd('Ctrl', '↵'), 'Asignar a esta venta'), (kbd('Esc'), 'Cerrar')]))
    # 7 long names
    long_t = 'Alimento Húmedo Premium Sabor Salmón y Arroz Integral para Gato Adulto Esterilizado Caja con 12 Sobres de 85 g'
    s7 = palette_box(gs_input('salmon', aid='lg0', count='3 resultados') + '<div class="gs-list" role="listbox" id="l7">'
                     + group('Productos · 2', [row('cat', f'<span class="gs-ti wrap">{hl(long_t.replace("Salmón", "[[Salmón]]"))}</span>', "Purina Pro Plan · SKU PP-HGE-SAL-12X85 · variante Caja con 12", price_meta(1189, 4),
                                                   add_btn(True, long_t), on=True, oid='lg0'),
                                               row('fish', hl('Aceite de [[Salmón]] Omega 3 para Perro y Gato 250 ml'), 'Sin marca · Salud y farmacia', price_meta(249, 20), add_btn(False, 'Aceite de Salmón'), oid='lg1')], gid='s7p')
                     + group('Clientes · 1', [row('user', 'María Guadalupe Fernández de la Garza [[Salm]]erón Villaseñor', f'<span class="fig">55 4410 9087</span><span class="dot">·</span>{ic("paw")}Pelusa, Canela, Chocolate y 2 más', '', '', oid='lg2', lead='<span class="gs-ic av">MF</span>')], gid='s7c')
                     + '</div>' + footer(DEFAULT_HINTS))
    # 8 scanner exact
    s8 = palette_box(gs_input('850006317512', aid='sc0', count='Coincidencia exacta por código de barras', end=f'<span class="gs-badge info">{ic("barcode")}Escáner</span>{kbd("Esc")}') + '<div class="gs-list" role="listbox" id="l8">'
                     + group('Coincidencia exacta', [row('bone', 'Premios de Entrenamiento Mini Hígado 200 g', 'Código 0850006317512 · leído como UPC-A', price_meta(89, 30),
                                                         add_btn(True, 'Premios'), on=True, oid='sc0')], gid='s8e')
                     + '</div>' + footer([(kbd('↵'), 'Agregar a la venta'), (kbd('Esc'), 'Cerrar')]))
    toast = (f'<div class="toastx" role="status" style="position:relative;width:100%;margin-top:16px"><span class="ti">{ic("check", "")}</span><span><b>Agregado a la venta</b><p>Premios de Entrenamiento Mini Hígado 200 g · 1 × $89.00</p></span>'
             f'<button type="button" class="btn sm">{ic("undo", "xs")}Deshacer</button><span class="bar"></span></div>')
    # 9 scanner not found
    s9 = palette_box(gs_input('7509876543210', aid='nf0', count='Ningún producto tiene ese código', end=f'<span class="gs-badge info">{ic("barcode")}Escáner</span>{kbd("Esc")}')
                     + f'<div class="gs-empty">{ic("barcode", "")}<h3>Ningún producto vendible en POS tiene el código 7509876543210</h3><p>Puede ser un producto que no está dado de alta o que no se vende en POS.</p></div>'
                     + '<div class="gs-list" role="listbox" id="l9">' + group('Puedes', [act_row('package', 'Crear producto con el código 7509876543210', 'Productos · el código queda capturado', on=True, oid='nf0'),
                                                                                          act_row('search', 'Buscar «7509876543210» como texto', 'En nombres, SKU y folios', oid='nf1')], gid='s9a') + '</div>'
                     + footer([(kbd('↵'), 'Elegir'), (kbd('Esc'), 'Cerrar')]))
    body = (board_head('Estados',
                       'Todos sobre la dirección A. Las páginas y acciones son locales (no dependen del servidor) y siempre responden; los grupos de productos, clientes y ventas vienen de <code>GET /search</code>.',
                       ['S2 (4)', 'S2 (7)', 'S3'])
            + '<div class="specs">'
            + spec('1 · Vacío fuera de la venta', 'Recientes y frecuentes; la ayuda de prefijos se muestra hasta que los usas. Con 0 recientes, solo frecuentes.', s1)
            + spec('2 · Cargando', 'Lo local aparece al instante; lo del servidor ocupa su espacio con esqueletos (sin saltos). Se busca desde 2 caracteres, 150 ms después de dejar de escribir; una respuesta vieja nunca reemplaza a una nueva. El conteo se anuncia al llegar.', s2, 'dark')
            + spec('3 · Sin resultados en un alcance', 'Conserva el texto y el filtro, dice dónde sí hay resultados y ofrece quitar el filtro. «Crear cliente» solo si tienes permiso para crear clientes.', s3)
            + spec('4 · Sin resultados en ningún lado', 'Explica qué se puede buscar y ofrece crear (cada acción según su permiso; sin permisos no hay grupo «Puedes»).', s4)
            + spec('5 · Error del servidor', 'Panel de error con <code>role="alert"</code>: qué falló y «Reintentar». Lo local sigue funcionando y se conserva lo escrito.', s5, 'dark')
            + spec('6a · Sin permisos (se ocultan, no se deshabilitan)', 'Usuario sin <code>read:Customer</code>, sin crear productos ni clientes: no hay grupo Clientes ni «Crear…». Nada aparece gris ni con candado: el buscador solo muestra lo que puedes usar. Los mismos permisos que el menú lateral.', s6a)
            + spec('6b · Sin permiso para ver teléfonos', 'El cliente sí aparece, con el teléfono enmascarado «55 **** 4410» (lo enmascara el servidor). Buscar por teléfono completo no revela el número.', s6b, 'dark')
            + spec('7 · Nombres muy largos', 'El título de producto llega a 2 líneas y luego se corta con «…»; el precio, las existencias y la acción nunca se cortan. Contexto en una línea con «…»; el nombre completo está en el nombre accesible.', s7)
            + spec('8 · Escáner: coincidencia exacta', 'Se quitan espacios y UPC-A ↔ EAN-13 con un 0 inicial cuenta como el mismo código. En la venta, si la lectura llega como escáner (rápida y con ↵), se agrega directo, el buscador se cierra y aparece el aviso con «Deshacer». Fuera de la venta, abre el producto.', s8 + toast)
            + spec('9 · Escáner: código desconocido', 'Dice el código leído y por qué puede no estar; ofrece crear el producto con el código ya capturado (si tienes permiso) o buscarlo como texto.', s9, 'dark')
            + '</div>')
    return '05-estados.html', 'Estados', body


# ─────────────────────────── 06 · Phone 390 ───────────────────────────
def ph_status():
    return '<div class="ph-status"><span>12:14</span><span>5G · 82 %</span></div>'


def ph_head(query, chips_active='Todo', token=None):
    q = f'<span class="gs-val">{query}<span class="caret"></span></span>' if query else '<span class="gs-ph"><span class="caret"></span>Busca productos, clientes…</span>'
    clear = f'<button type="button" class="ibtn" aria-label="Borrar búsqueda">{ic("x")}</button>' if query else ''
    chips = [('Todo', '31'), ('Productos', '23'), ('Clientes', '2'), ('Ventas', '1'), ('Pedidos', '1'), ('Cotizaciones', '1')]
    ch = ''.join(f'<button type="button" class="chip" aria-pressed="{str(t == chips_active).lower()}">{t}<span class="n">{n}</span></button>' for t, n in chips)
    return (f'<header class="ph-head"><div class="ph-in"><button type="button" class="ibtn" aria-label="Cerrar buscador">{ic("arrow-l", "")}</button>'
            f'<div class="field-box" role="combobox" aria-expanded="true" aria-controls="phl">{ic("search")}{q}{clear}</div></div>'
            f'<div class="ph-chips" role="group" aria-label="Filtrar resultados">{ch}<span class="fade" aria-hidden="true">{ic("chev-r")}</span></div></header>')


def ph_row(icon, title, ctx, meta='', btn='', lead=None, on=False):
    ld = lead or f'<span class="gs-ic">{ic(icon)}</span>'
    m = f'<span class="gs-meta">{meta}</span>' if meta else ''
    return f'<div class="ph-r" role="option" aria-selected="{str(on).lower()}"{" style=background:var(--hf-active-soft)" if on else ""}>{ld}<span class="gs-t"><span class="gs-ti">{title}</span><span class="gs-cx">{ctx}</span></span>{m}{btn}</div>'


def plus_btn(name):
    return f'<button type="button" class="ibtn out" aria-label="Agregar {e(name)} a la venta">{ic("plus", "")}</button>'


def keyboard():
    rows = ['qwertyuiop', 'asdfghjklñ', 'zxcvbnm']
    out = ''.join('<div class="kr">' + ''.join(f'<span class="k">{c}</span>' for c in r) + '</div>' for r in rows)
    return f'<div class="kb" aria-hidden="true">{out}<div class="kr"><span class="k m">123</span><span class="k w">espacio</span><span class="k m">buscar</span></div></div>'


def a06():
    # P1 typing «cro» with keyboard
    prods = ''.join(ph_row(i, hl(t), stock(n) if n is not None else 'Servicio', f'<b class="fig">{money(p)}</b>', plus_btn(plain(t)) if n else '<span style="width:44px"></span>')
                    for t, cx, p, n, i in P_CRO[:3])
    m1 = (f'<div class="ph">{ph_status()}{ph_head("cro")}<div class="ph-list" role="listbox" id="phl"><div class="ph-gh"><span>Productos · 23</span><a href="#" class="gs-more">Ver todos</a></div>{prods}'
          f'<div class="ph-gh"><span>Clientes · 2</span></div>{ph_row("user", hl("Ana [[Cro]]tte Ruiz"), "55 8812 4410 · Lola", lead="<span class=\"gs-ic av\">AC</span>")}</div>{keyboard()}</div>'
          + pin(1, 52, 300) + pin(2, 150, 8) + pin(3, 250, 300))
    # P2 dark: sale context, keyboard down
    qa = [('user', 'Asignar cliente', 'Nombre, teléfono o mascota', ''), ('truck', 'Pasar a pedido', 'Envío o recoger', ''), ('list', 'Lista de precios', 'Ahora: PUBLICO', ''), ('percent', 'Descuento', 'A toda la venta', '')]
    qah = ''.join(f'<button type="button" class="qa">{ic(i)}<span>{t}<small>{s}</small></span></button>' for i, t, s, _ in qa)
    rec = (ph_row('user', 'Bruno Hernández', '55 1234 5678 · Max', lead='<span class="gs-ic av">BH</span>')
           + ph_row('receipt', 'A-202612-000123', 'Venta · hoy 12:10', '<b class="fig">$1,867.70</b>')
           + ph_row('bone', 'Alimento Premium para Perro Adulto 15 kg', '66 disponibles', '<b class="fig">$1,249.00</b>', plus_btn('Alimento Premium')))
    m2 = (f'<div class="ph">{ph_status()}<header class="ph-head"><div class="ph-in"><button type="button" class="ibtn" aria-label="Cerrar buscador">{ic("arrow-l", "")}</button>'
          f'<div class="field-box" style="border:1px solid var(--hf-border)">{ic("search")}<span class="gs-ph">Busca productos, clientes…</span></div></div></header>'
          f'<div class="ph-list"><div class="ph-gh"><span>Recientes</span><button type="button" class="gs-more" style="color:var(--hf-muted)">Borrar</button></div>{rec}'
          f'<div class="ph-gh"><span>Frecuentes</span></div>{ph_row("sale", "Nueva venta", "POS")}{ph_row("package-open", "Pedidos", "POS · 4 por entregar")}</div>'
          f'<div class="ph-gh" style="padding-top:8px;border-top:1px solid var(--hf-border)"><span>En esta venta · Venta 1</span></div>'
          f'<div class="ph-actions" style="border-top:0;padding-bottom:8px">{qah}</div>'
          f'<div class="ph-actions" style="grid-template-columns:1fr;padding-top:0;border-top:0"><button type="button" class="qa primary" style="justify-content:center">{ic("wallet")}Cobrar $1,673.00</button></div></div>'
          + pin(4, 110, 330) + pin(5, 580, 360) + pin(6, 760, 360))
    # P3 light: action sheet for a customer
    bg = (ph_row('user', hl('[[Bru]]no Hernández'), '55 1234 5678 · Max · 14 compras', lead='<span class="gs-ic av">BH</span>', on=True)
          + ph_row('user', 'Diana Paz Olvera', f'55 3321 0098 · {hl("[[Bru]]no")}', lead='<span class="gs-ic av">DP</span>')
          + ph_row('receipt', hl('A-202612-000123'), '[[Bru]]no Hernández · hoy'.replace('[[Bru]]', 'Bru'), '<b class="fig">$1,867.70</b>'))
    sheet = (f'<div class="scrim" style="z-index:20"></div><div class="ph-sheet" role="dialog" aria-label="Acciones para Bruno Hernández"><div class="grab"></div>'
             f'<div style="padding:8px 20px 12px"><b style="color:var(--hf-heading);font-size:16px">Bruno Hernández</b><br><span class="small muted">55 1234 5678 · Max · 14 compras</span></div>'
             f'<button type="button" class="mi primary">{ic("user", "")}Asignar a esta venta</button><button type="button" class="mi">{ic("ext", "")}Abrir ficha</button>'
             f'<button type="button" class="mi">{ic("phone", "")}Llamar al 55 1234 5678</button><button type="button" class="mi">{ic("receipt", "")}Ver sus ventas</button>'
             f'<div style="padding:12px 16px 0"><button type="button" class="btn block">{ic("x", "xs")}Cancelar</button></div></div>')
    m3 = (f'<div class="ph">{ph_status()}{ph_head("bru", "Todo")}<div class="ph-list"><div class="ph-gh"><span>Clientes · 2</span></div>{bg}</div>{sheet}</div>'
          + pin(7, 470, 350) + pin(8, 760, 350))
    # P4 dark: no results in scope, chips scrolled
    chips = [('Productos', '23'), ('Clientes', '0'), ('Ventas', '0'), ('Pedidos', '0'), ('Cotizaciones', '1')]
    ch = ''.join(f'<button type="button" class="chip" aria-pressed="{str(t == "Clientes").lower()}">{t}<span class="n">{n}</span></button>' for t, n in chips)
    m4 = (f'<div class="ph">{ph_status()}<header class="ph-head"><div class="ph-in"><button type="button" class="ibtn" aria-label="Cerrar buscador">{ic("arrow-l", "")}</button>'
          f'<div class="field-box">{ic("search")}<span class="gs-val">croqetas<span class="caret"></span></span><button type="button" class="ibtn" aria-label="Borrar búsqueda">{ic("x")}</button></div></div>'
          f'<div class="ph-chips" role="group" aria-label="Filtrar resultados" style="padding-left:0"><span class="fade" style="left:0;right:auto;justify-content:flex-start;padding-left:6px;background:linear-gradient(to left,transparent,var(--hf-surface) 70%);width:40px">{ic("chev-l")}</span><span style="width:28px;flex-shrink:0"></span>{ch}</div></header>'
          f'<div class="ph-list"><div class="gs-empty" style="padding-top:40px">{ic("search-x", "")}<h3>No encontramos «croqetas» en Clientes</h3><p>Hay 23 productos y 1 cotización con ese texto.</p></div></div>'
          f'<div class="ph-actions" style="grid-template-columns:1fr"><button type="button" class="qa">{ic("search")}<span>Ver 24 resultados en Todo<small>Quita el filtro Clientes</small></span></button>'
          f'<button type="button" class="qa">{ic("user-plus")}<span>Crear cliente «croqetas»<small>Abre el formulario de cliente</small></span></button></div></div>'
          + pin(9, 112, 8) + pin(10, 700, 350))
    frames = ''.join(f'<div class="frame-wrap" style="width:392px"><div class="frame-label"><b>{lbl}</b><span class="badge nodot">{"Oscuro" if th == "dark" else "Claro"}</span></div><div class="frame f390 {th}">{m}</div></div>'
                     for lbl, th, m in [('1 · «cro» con teclado', 'light', m1), ('2 · En la venta, campo vacío', 'dark', m2), ('3 · Acciones de un cliente', 'light', m3), ('4 · Sin resultados en Clientes', 'dark', m4)])
    body = (board_head('Teléfono 390',
                       'La misma lista de A en una pantalla completa: el campo queda fijo arriba, los alcances son chips desplazables con una pista visible, y las acciones quedan en la mitad inferior, al alcance del pulgar. Sin atajos de teclado en el pie: en teléfono no hay teclado físico.',
                       ['S2 (7)', 'S3'])
            + f'<div class="frames-m" style="display:flex;flex-wrap:wrap;gap:40px 48px">{frames}</div>'
            + legend([(1, 'Pantalla completa (no un modal flotante); ← cierra y regresa al botón que la abrió. Campo de 48 px fijo arriba, con ✕ para borrar.'),
                      (2, 'Chips de 44 px que se desplazan: el último queda cortado y hay un desvanecido con flecha para que se note que hay más. El chip activo se desplaza a la vista.'),
                      (3, 'Filas de 64 px con el nombre en hasta 2 líneas, precio y existencias visibles, y «+» de 44 px a la derecha (pulgar derecho). Tocar la fila abre el producto.'),
                      (4, 'Desde la venta el buscador abre sin teclado para que «En esta venta» quede a la vista; tocar el campo lo abre. Fuera de la venta abre con teclado (pregunta abierta).'),
                      (5, '«En esta venta» en una cuadrícula de 2 columnas en la parte baja, al alcance del pulgar; cada botón con icono, texto y un detalle.'),
                      (6, '«Cobrar» como acción primaria de ancho completo y con el total, justo encima del área segura.'),
                      (7, 'En teléfono no hay «Ctrl ↵»: tocar un cliente abre una hoja con sus acciones; la primaria (Asignar a esta venta) arriba y en color.'),
                      (8, '«Llamar» solo si puedes ver el teléfono completo; si no, no aparece.'),
                      (9, 'Chips desplazados: desvanecido y flecha también a la izquierda; cada chip conserva su conteo (0 incluido).'),
                      (10, 'Sin resultados: conserva el texto y el filtro; las salidas son botones grandes abajo (quitar el filtro, crear si tienes permiso).')]))
    return '06-telefono-390.html', 'Teléfono 390', body
