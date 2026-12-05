"""Artboards 01–03: three directions for the global search (Ctrl K)."""
from lib import *  # noqa: F401,F403

L = 343  # palette left inside a 1366 frame (680 wide, centred)


# ── shared row builders (direction A anatomy; B and C reuse some) ──
def prod_row(k, on=False, ctx='sale', oid=None):
    t, cx, p, n, i = P_CRO[k]
    if n is None:  # service: no stock
        meta = f'<b class="fig">{money(p)}</b><span class="gs-st" style="color:var(--hf-muted)">Servicio</span>'
    else:
        meta = price_meta(p, n)
    if n == 0:
        act = f'<span class="gs-badge danger">{ic("x")}No se puede agregar</span>' if on else ''
        act = act or f'<span class="ibtn sm" aria-hidden="true"></span>'
    else:
        act = add_btn(on, plain(t), ctx)
    return row(i, hl(t), hl(cx), meta, act, on=on, oid=oid or f'p{k}')


def cust_row(k, on=False, ctx='sale', masked=False):
    n, ph, pet, more = C_CRO[k]
    phone = ph[:2] + ' **** ' + ph[-4:] if masked else ph
    initials = ''.join(w[0] for w in plain(n).split()[:2])
    lead = f'<span class="gs-ic av">{initials}</span>'
    act = ''
    if on and ctx == 'sale':
        act = f'<button type="button" class="btn sm primary">{ic("user", "xs")}Asignar a esta venta<span class="kbd">Ctrl ↵</span></button>'
    cx = f'<span class="fig">{phone}</span><span class="dot">·</span>{ic("paw")}{hl(pet)}<span class="dot">·</span>{more}'
    return row('user', hl(n), cx, '', act, on=on, oid=f'c{k}', lead=lead)


def sale_row(folio, ctx, total, badge, tone, icon='receipt', on=False, oid='s'):
    meta = f'<b class="fig">{money(total)}</b><span class="gs-badge {tone}">{badge}</span>'
    return row(icon, hl(folio), ctx, meta, '', on=on, oid=oid)


def act_row(icon, title, ctx, shortcut='', on=False, oid='a'):
    return row(icon, hl(title), ctx, '', '', on=on, oid=oid, shortcut=shortcut, tone='act')


def page_row(icon, title, ctx, on=False, oid='pg'):
    return row(icon, hl(title), ctx, '', '', on=on, oid=oid)


# ─────────────────────────── 01 · A ───────────────────────────
def a_cro_list(ctx='sale'):
    prods = group('Productos · 23', [prod_row(0, on=True, ctx=ctx), prod_row(1, ctx=ctx), prod_row(2, ctx=ctx)], more='Ver los 23', gid='a-p')
    custs = group('Clientes · 2', [cust_row(0, ctx=ctx), cust_row(1, ctx=ctx)], gid='a-c')
    sales = group('Ventas y pedidos · 1', [sale_row('A-202612-000121', f'Ana [[Cro]]tte Ruiz<span class="dot">·</span>hoy 11:42<span class="dot">·</span>{ic("package")}Paquetería', 1438, 'Por entregar', 'warn', icon='package-open')], gid='a-s')
    quots = group('Cotizaciones · 1', [sale_row('C-202612-000087', 'Ana [[Cro]]tte Ruiz<span class="dot">·</span>3 dic<span class="dot">·</span>vence 10 dic', 2145, 'Vigente', 'info', icon='file')], gid='a-q')
    acts = group('Acciones · 2', [act_row('package', '[[Cr]]ear producto', 'Productos · abre el formulario con «cro» como nombre'), act_row('user-plus', '[[Cr]]ear cliente', 'Clientes')], gid='a-a')
    return f'<div class="gs-list" role="listbox" id="gs-list" aria-label="Resultados">{prods}{custs}{sales}{quots}{acts}</div>'


def a01():
    tip = f'<div class="gs-tip">{ic("info", "xs")}Filtra con <kbd class="kbd">&gt;</kbd> acciones · <kbd class="kbd">#</kbd> folios y guías · <kbd class="kbd">@</kbd> clientes · o <kbd class="kbd">Tab</kbd> para elegir</div>'
    p1 = palette(gs_input('cro', aid='p0', count='31 resultados') + tip + a_cro_list() + footer(DEFAULT_HINTS), top=48, left=L, height=664)
    f1 = (pos(overlay=p1) + pin(1, 62, L - 12) + pin(2, 70, L + 598) + pin(3, 156, L - 12) + pin(4, 176, L + 560) + pin(5, 230, L + 440)
          + pin(6, 370, L - 12) + pin(7, 156, L + 650) + pin(8, 690, L - 12))
    # frame 2: «#87» folio scope, dark, on the Ventas page
    rows2 = (group('Ventas · 1', [sale_row('A-202612-0000[[87]]', 'Venta en mostrador<span class="dot">·</span>Bruno Hernández<span class="dot">·</span>1 dic, 13:05', 948, 'Pagada', 'ok', on=True, oid='s1')], gid='b-s')
             + group('Pedidos · 1', [row('truck', 'A-202611-000391', f'Guía Estafeta 7700 4512 [[87]]30<span class="dot">·</span>Rocío Medina Treviño<span class="dot">·</span>{ic("package")}Paquetería',
                                         '<b class="fig">$2,140.50</b><span class="gs-badge info">En camino</span>', '', oid='o1')], gid='b-o')
             + group('Cotizaciones · 1', [sale_row('C-202612-0000[[87]]', 'Ana Crotte Ruiz<span class="dot">·</span>3 dic<span class="dot">·</span>vence 10 dic', 2145, 'Vigente', 'info', icon='file', oid='q1')], gid='b-q'))
    hints2 = [(kbd('↑', '↓'), 'Navegar'), (kbd('↵'), 'Abrir'), (kbd('⌫'), 'Quitar filtro'), (kbd('Esc'), 'Cerrar')]
    p2 = palette(gs_input('87', token=('hash', 'Folios y guías'), aid='s1', count='3 resultados') + f'<div class="gs-tip">{ic("info", "xs")}Busca en folios de venta (A-…), de cotización (C-…) y en números de guía</div><div class="gs-list" role="listbox" id="gs-list">{rows2}</div>'
                 + footer(hints2), top=96, left=L)
    f2 = shell(page_ventas(), overlay=p2) + pin(9, 110, L - 12) + pin(10, 220, L + 650) + pin(11, 290, L - 12)
    f2 = f2  # shell() already closed
    # frame 3: «>» command mode, light, on Clientes
    rows3 = (group('Acciones', [act_row('lock-open', 'Abrir [[ca]]ja', 'Caja · Sucursal Centro · hoy no se ha abierto', on=True, oid='x1'),
                                act_row('banknote', 'Hacer corte de [[ca]]ja', 'Caja · cierra el turno con conteo'),
                                act_row('building', '[[Ca]]mbiar sucursal', 'Ahora: Sucursal Centro · 3 sucursales', shortcut=kbd('S') + kbd('1–3')),
                                act_row('moon', '[[Ca]]mbiar tema', 'Ahora: claro', shortcut=kbd('T'))], gid='c-a')
             + group('Páginas', [page_row('banknote', '[[Ca]]ja', 'POS'), page_row('hand', 'Recepciones de [[ca]]ja', 'POS'), page_row('globe' if False else 'store', '[[Ca]]tálogo online', 'Sistema')], gid='c-p'))
    p3 = palette(gs_input('ca', token=('chevrons-r', 'Acciones'), aid='x1', count='7 resultados') + f'<div class="gs-list" role="listbox" id="gs-list">{rows3}</div>'
                 + footer([(kbd('↑', '↓'), 'Navegar'), (kbd('↵'), 'Ejecutar'), (kbd('⌫'), 'Salir del modo acciones'), (kbd('Esc'), 'Cerrar')]), top=96, left=L)
    f3 = shell(page_clientes(), current='Clientes', crumb=('POS', 'Clientes'), overlay=p3) + pin(12, 110, L - 12) + pin(13, 174, L + 650)
    body = (board_head('A · Lista única agrupada, con la acción principal en la fila',
                       'Un solo campo y una sola lista agrupada por tipo (productos, clientes, ventas y pedidos, cotizaciones, páginas, acciones). La fila resaltada muestra su acción principal con su atajo: en la venta, <b>Ctrl ↵ agrega el producto</b> o <b>asigna el cliente</b> sin salir del buscador; ↵ abre. El alcance se elige escribiendo un prefijo (<kbd class="kbd">&gt;</kbd> <kbd class="kbd">#</kbd> <kbd class="kbd">@</kbd>), con <kbd class="kbd">Tab</kbd>, o con «Ver los 23» de cada grupo; queda como una etiqueta dentro del campo.',
                       ['S1', 'S2 (1)–(7)', 'S3'], rec=True)
            + '<section class="sect"><h2>Por qué la recomiendo</h2>'
            + ncards([('La tarea más frecuente queda a una tecla', 'En caja, lo que más se busca es un producto para venderlo o un cliente para asignarlo. Aquí es «cro» → Ctrl ↵. Ni B (el panel no agrega nada que la fila no diga ya) ni C (primero eliges pestaña) son tan cortos.'),
                      ('Es la evolución natural de lo que ya existe', 'Hoy es <code>UDashboardSearch</code> con grupos «Páginas» y «Acciones». A conserva ese modelo (grupos, atajos visibles, resaltado) y agrega grupos que vienen del servidor y una ranura de fila más rica. Es la más barata de construir y de probar.'),
                      ('El mismo diseño funciona en 390', 'Una lista con filas de dos líneas se apila sin cambios en teléfono (tablero 06); el filtro pasa a chips con desplazamiento. B no cabe en teléfono y C necesita otra navegación para sus pestañas.')])
            + '</section>'
            + frame('1 · Escribiendo «cro» en la pantalla de venta', 'Resultados mezclados; la primera fila (producto) está resaltada con su acción.', f1)
            + legend([(1, 'El campo dice qué cubre: «Busca productos, clientes, ventas, páginas o acciones». El texto que escribes queda tal cual; nunca se reemplaza.'),
                      (2, '<kbd class="kbd">Esc</kbd> cierra y regresa el foco al botón que abrió el buscador (hoy se pierde con <code>blur()</code>).'),
                      (3, 'Ayuda de prefijos en una línea (se oculta después de usarlos 3 veces). <kbd class="kbd">&gt;</kbd> acciones, <kbd class="kbd">#</kbd> folios y guías, <kbd class="kbd">@</kbd> clientes; <kbd class="kbd">Tab</kbd> recorre los alcances.'),
                      (4, 'Anatomía de la fila: icono del módulo · título con la coincidencia resaltada (sin acentos ni mayúsculas: «cro» encuentra «Croquetas») · línea de contexto · precio PUBLICO y existencias a la derecha · acción.'),
                      (5, 'Fila resaltada = <code>aria-activedescendant</code>: fondo activo y barra a la izquierda, distinta del anillo de foco. Solo esa fila muestra «Agregar Ctrl ↵» (nombre accesible «Agregar … a la venta»); las demás llevan un botón «+» de 36 px con nombre accesible (sin depender del hover).'),
                      (6, '«Por qué salió»: si la coincidencia no está en el nombre (etiqueta, variante, código, mascota) la línea de contexto lo dice («coincide con «croquetas»»). Sin existencias: precio visible, acción reemplazada por el motivo.'),
                      (7, 'Cada grupo dice cuántos hay (el servidor limita a 10 y devuelve el total, «99+» si son más). «Ver los 23» aplica el alcance Productos sin borrar «cro».'),
                      (8, 'Pie con las teclas que funcionan en este estado. «Ctrl ↵ Agregar a la venta» solo aparece en la pantalla de venta.')])
            + frame('2 · Prefijo «#»: folios y guías', 'En Ventas, tema oscuro. «#87» encuentra folios de venta, de cotización y números de guía que terminan o contienen 87.', f2, theme='dark')
            + legend([(9, 'El prefijo se convierte en una etiqueta «Folios y guías» con ✕; <kbd class="kbd">⌫</kbd> con el campo vacío la quita. Lo mismo pasa con «Ver los 23» o <kbd class="kbd">Tab</kbd>.'),
                      (10, 'Pedidos = ventas con método de entrega: misma fila que una venta, con el número de guía y la paquetería en la línea de contexto y el estado del envío.'),
                      (11, 'Cotizaciones con su nuevo folio «C-202612-000087» (por sucursal y mes, como las ventas). Una coincidencia exacta de folio o guía va primero y ↵ la abre (campo <code>exact</code>).')])
            + frame('3 · Prefijo «&gt;»: modo acciones', 'En Clientes. Solo acciones y páginas; cada una aparece si tienes el permiso que pide, si no, no aparece.', f3)
            + legend([(12, 'Modo acciones: los grupos del servidor no se piden (no hay llamada), así que responde al instante.'),
                      (13, 'Atajos reales que ya existen en la app: <kbd class="kbd">T</kbd> tema, <kbd class="kbd">S</kbd> <kbd class="kbd">1–3</kbd> sucursal, <kbd class="kbd">F8</kbd> cobrar. No se inventan atajos nuevos en este diseño.')]))
    return '01-a-lista-agrupada.html', 'A · Lista agrupada (recomendada)', body


# ─────────────────────────── 02 · B ───────────────────────────
B_W = 720
BL = (1366 - B_W) // 2


def b_scope(active='Todo'):
    return scope_chips([('Todo', 31), ('Productos', 23), ('Clientes', 2), ('Ventas', 1), ('Pedidos', 1), ('Cotizaciones', 1), ('Acciones', 2)], active=active)


def b_list(on='p0'):
    def pr(k):
        t, cx, p, n, i = P_CRO[k]
        meta = f'<b class="fig">{money(p)}</b>'
        return row(i, hl(t), stock(n) if n is not None else 'Servicio', meta, '', on=(on == f'p{k}'), oid=f'p{k}')

    def cr(k):
        n, ph, pet, more = C_CRO[k]
        initials = ''.join(w[0] for w in plain(n).split()[:2])
        return row('user', hl(n), f'{ic("paw")}{hl(pet)}', '', '', on=(on == f'c{k}'), oid=f'c{k}', lead=f'<span class="gs-ic av">{initials}</span>')
    return (f'<div class="gs-list" role="listbox" id="gs-list">'
            + group('Productos · 23', [pr(0), pr(1), pr(2), pr(3)], more='Ver todos', gid='bp')
            + group('Clientes · 2', [cr(0), cr(1)], gid='bc')
            + group('Ventas y pedidos', [row('package-open', hl('A-202612-000121'), 'Ana Crotte · Por entregar', '', '', oid='bs')], gid='bs')
            + group('Cotizaciones', [row('file', hl('C-202612-000087'), 'Ana Crotte · 3 dic', '', '', oid='bq')], gid='bq')
            + '</div>')


def b_prev_product():
    return ('<section class="gs-prev" aria-label="Vista previa: Croquetas Pro Plan Cachorro Raza Mediana 3 kg"><div class="pv-b">'
            f'<div class="pv-hero"><span class="pv-img t2">{ic("bone", "")}</span><div class="stack g4"><h3>Croquetas Pro Plan Cachorro Raza Mediana 3 kg</h3><span class="small muted">Pro Plan · Alimento para perro</span></div></div>'
            '<dl class="pv-kv"><dt>Precio PUBLICO</dt><dd class="fig" style="font-size:16px;font-weight:600">$689.00</dd><dt>Existencias aquí</dt><dd style="color:var(--hf-success)">18 disponibles</dd>'
            '<dt>SKU</dt><dd class="fig">PP-CAC-3M</dd><dt>Código de barras</dt><dd class="fig">7501072201234</dd></dl>'
            '<div class="pv-sec"><h4>Otras sucursales <span class="gs-badge" style="margin-left:4px">Se carga al resaltar</span></h4>'
            '<div class="pv-row"><span>Sucursal Norte</span><span class="fig">7 disponibles</span></div><div class="pv-row"><span>Sucursal Sur</span><span class="fig danger-ink" style="font-weight:600">Sin existencias</span></div></div>'
            '<div class="pv-sec"><h4>Otras listas</h4><div class="pv-row"><span>Mayoreo</span><span class="fig">$629.00</span></div></div></div>'
            f'<div class="pv-f"><button type="button" class="btn primary block">{ic("plus", "xs")}Agregar a la venta<span class="kbd">Ctrl ↵</span></button>'
            f'<div class="row"><button type="button" class="btn sm grow">{ic("ext", "xs")}Abrir producto</button><button type="button" class="btn sm grow">{ic("boxes", "xs")}Ajustar inventario</button></div></div></section>')


def b_prev_customer():
    buys = [('A-202612-000121', 'hoy · Paquetería', '$1,438.00', 'Por entregar', 'warn'), ('A-202611-000402', '18 nov · Mostrador', '$612.00', 'Pagada', 'ok'),
            ('C-202612-000087', '3 dic · Cotización', '$2,145.00', 'Vigente', 'info')]
    rows = ''.join(f'<div class="pv-row"><span><b style="color:var(--hf-heading);font-weight:600" class="fig">{f}</b><br><span class="xsmall muted">{d}</span></span><span class="stack g4" style="justify-items:end"><span class="fig">{t}</span><span class="gs-badge {tn}">{s}</span></span></div>' for f, d, t, s, tn in buys)
    return ('<section class="gs-prev" aria-label="Vista previa: Ana Crotte Ruiz"><div class="pv-b">'
            '<div class="pv-hero"><span class="pv-img t1" style="border-radius:999px;font-size:20px;font-weight:600">AC</span><div class="stack g4"><h3>Ana Crotte Ruiz</h3>'
            f'<span class="small muted fig" style="white-space:nowrap">55 **** 4410</span><span class="xsmall muted row g4">{ic("lock", "xs")}Sin permiso para ver el teléfono</span></div></div>'
            f'<dl class="pv-kv"><dt>Mascotas</dt><dd><span class="ptag pet">{ic("paw")}Lola</span></dd><dt>Compras</dt><dd>6 · última hoy</dd><dt>Saldo pendiente</dt><dd class="fig">$0.00</dd></dl>'
            f'<div class="pv-sec"><h4>Últimos movimientos</h4>{rows}</div></div>'
            f'<div class="pv-f"><button type="button" class="btn primary block">{ic("sale", "xs")}Nueva venta para Ana<span class="kbd">Ctrl ↵</span></button>'
            f'<div class="row"><button type="button" class="btn sm grow">{ic("user", "xs")}Abrir ficha</button><button type="button" class="btn sm grow">{ic("receipt", "xs")}Ver sus ventas</button></div></div></section>')


def a02():
    hints = [(kbd('↑', '↓'), 'Navegar'), (kbd('↵'), 'Abrir'), (kbd('Ctrl', '↵'), 'Acción principal'), (kbd('→'), 'Ir al panel'), (kbd('Esc'), 'Cerrar')]
    p1 = palette(gs_input('cro', aid='p0', count='31 resultados') + b_scope() + f'<div class="gs-split">{b_list("p0")}{b_prev_product()}</div>' + footer(hints),
                 top=48, left=BL, width=B_W, height=664)
    f1 = pos(overlay=p1) + pin(1, 112, BL - 12) + pin(2, 250, BL - 12) + pin(3, 392, BL + 708) + pin(4, 590, BL + 700)
    p2 = palette(gs_input('cro', aid='c0', count='31 resultados') + b_scope() + f'<div class="gs-split">{b_list("c0")}{b_prev_customer()}</div>' + footer(hints),
                 top=48, left=BL, width=B_W, height=664)
    f2 = shell(page_ventas(), overlay=p2) + pin(5, 160, BL + 700) + pin(6, 330, BL + 700) + pin(7, 600, BL + 700)
    body = (board_head('B · Dos paneles: resultados y vista previa',
                       'Lista compacta de una línea a la izquierda y, a la derecha, el detalle de lo resaltado: existencias, otras sucursales y listas para un producto; teléfono, mascotas y últimos movimientos para un cliente. Las acciones viven en el panel. Gana cuando hay que <b>decidir</b> antes de actuar (¿hay en otra sucursal?, ¿qué compró la última vez?); pierde velocidad de escaneo y no cabe en teléfono.',
                       ['S2 (1)', 'S2 (5)', 'S2 (6)', 'S3'])
            + frame('1 · «cro» en la venta: producto resaltado', 'Chips de alcance con conteo arriba; la vista previa responde a ↑ ↓.', f1)
            + legend([(1, 'Alcance con chips y su conteo (total del servidor). Un chip a la vez; «Todo» regresa.'),
                      (2, 'Filas de una línea (44 px): con 332 px el nombre largo se corta antes que en A; el contexto se reduce a existencias.'),
                      (3, 'La vista previa necesita datos que la búsqueda no trae (otras sucursales, otras listas): se piden al resaltar, con un pequeño retraso para no disparar una llamada por cada ↓. Es una segunda llamada por fila.'),
                      (4, 'Acciones en el panel: una primaria (Agregar a la venta) y las secundarias según permiso (sin <code>create:InventoryAdjustment</code>, «Ajustar inventario» no aparece).')])
            + frame('2 · Cliente resaltado, fuera de la venta', 'En Ventas, tema oscuro. Usuario sin permiso para ver teléfonos.', f2, theme='dark')
            + legend([(5, 'Teléfono enmascarado «55 **** 4410» cuando no hay permiso; se explica con un candado, sin botón para revelarlo.'),
                      (6, 'Últimos movimientos: ventas, pedidos y la cotización «C-202612-000087». Requiere un resumen por cliente que hoy no da la búsqueda.'),
                      (7, 'Fuera de la venta la acción principal cambia a «Nueva venta para Ana»; en la venta sería «Asignar a esta venta».')])
            + '<section class="sect"><h2>Lo que cuesta</h2>'
            + ncards([('Más llamadas', 'Una por búsqueda y otra por cada fila que se resalta (con retraso). En conexiones lentas, el panel se queda en esqueleto mientras navegas.'),
                      ('No hay versión de teléfono', 'A 390 el panel se vuelve una pantalla aparte: dos diseños distintos para la misma función.'),
                      ('Rescatable para A', 'Una vista previa bajo demanda (→ sobre la fila) podría llegar después a A sin cambiar su estructura.')])
            + '</section>')
    return '02-b-dos-paneles.html', 'B · Dos paneles con vista previa', body


# ─────────────────────────── 03 · C ───────────────────────────
def c_tabs(active='Todo', counts=True):
    tabs = [('Todo', '31'), ('Productos', '23'), ('Clientes', '2'), ('Ventas', '3'), ('Páginas', '1'), ('Acciones', '2')]
    out = ''.join(f'<button type="button" role="tab" class="gs-tab" aria-selected="{str(t == active).lower()}">{t}{f"<span class=n>{n}</span>" if counts else ""}</button>' for t, n in tabs)
    return f'<div class="gs-tabs" role="tablist" aria-label="Alcance de la búsqueda">{out}</div>'


C_PRODS = [('[[Cro]]quetas Pro Plan Cachorro Raza Mediana 3 kg', 'PP-CAC-3M', 689, 18), ('[[Cro]]quetas Pedigree Adulto Raza Grande 4 kg', 'PD-ARG-4', 359, 40),
           ('[[Cro]]quetas Hill\'s Gato Esterilizado 2 kg', 'HL-GE-2', 389, 0), ('[[Cro]]quetas Nupec Adulto Raza Pequeña 2 kg', 'NP-ARP-2', 412, 9),
           ('[[Cro]]quetas Royal Canin Mini Puppy 3 kg · variante 3 kg', 'RC-MP-3', 798, 4), ('[[Cro]]quetas Ganador Premium Cachorro 4 kg', 'GN-PC-4', 329, 31),
           ('Mi[[cro]]chip de identificación con registro', 'SRV-MCH', 450, None), ('[[Cro]]quetas Diamond Naturals Gato 2.7 kg', 'DN-G-27', 539, 12),
           ('Alimento Premium para Perro Adulto 15 kg', 'PP-ADU-15 · coincide con «[[cro]]quetas» (etiqueta)', 1249, 66), ('[[Cro]]quetas Minino Plus Gato Adulto 1.5 kg', 'MN-GA-15', 189, 22)]
COLS = 'grid-template-columns:minmax(0,1fr) 96px 132px 44px'


def c_products():
    head = f'<div class="gs-colh" style="{COLS}"><span>Producto</span><span style="text-align:right">PUBLICO</span><span>Existencias</span><span class="sr">Agregar</span></div>'
    rows = ''
    for k, (t, sku, p, n) in enumerate(C_PRODS):
        st = 'Servicio' if n is None else stock(n)
        if n == 0:
            act = '<span></span>'
        else:
            act = f'<button type="button" class="ibtn sm{" out" if k else ""}" aria-label="Agregar {e(plain(t))} a la venta" style="{"background:var(--hf-action);color:var(--hf-on-action)" if k == 0 else ""}">{ic("plus")}</button>'
        rows += (f'<div class="gs-trow{" on" if k == 0 else ""}" role="option" aria-selected="{str(k == 0).lower()}" style="{COLS}"><span class="gs-t"><span class="gs-ti">{hl(t)}</span><span class="gs-cx fig">{sku}</span></span>'
                 f'<span class="num"><b>{money(p)}</b></span><span>{st}</span>{act}</div>')
    return head + f'<div class="gs-list" role="listbox" id="gs-list" style="padding-top:2px">{rows}</div>'


def a03():
    hints = [(kbd('↑', '↓'), 'Navegar'), (kbd('←', '→'), 'Cambiar pestaña'), (kbd('↵'), 'Agregar a la venta'), (kbd('Esc'), 'Cerrar')]
    p1 = palette(gs_input('cro', aid='cp0', count='23 productos') + c_tabs('Productos') + c_products()
                 + '<div class="gs-tip" style="border-top:1px solid var(--hf-border);border-bottom:0">Mostrando 10 de 23 por relevancia · <a href="#">Abrir los 23 en Productos</a></div>' + footer(hints), top=40, left=L, height=688)
    f1 = pos(overlay=p1) + pin(1, 108, L - 12) + pin(2, 152, L + 380) + pin(3, 196, L + 650) + pin(4, 652, L + 300)
    # frame 2: Todo, top 2 per scope, dark, Ventas page
    sub = ('<div class="row" style="padding:8px 12px 0"><div class="seg" role="group" aria-label="Tipo de venta">'
           + ''.join(f'<button type="button" aria-pressed="{str(t == "Todas").lower()}">{t}</button>' for t in ['Todas', 'Mostrador', 'Pedidos', 'Cotizaciones']) + '</div></div>')
    rows_v = (group('Pedidos', [sale_row('A-202612-000121', f'Ana [[Cro]]tte Ruiz<span class="dot">·</span>hoy 11:42<span class="dot">·</span>Estafeta 7700 4512 1190', 1438, 'Por entregar', 'warn', icon='package-open', on=True, oid='v1')], gid='cv1')
              + group('Mostrador', [sale_row('A-202611-000402', 'Ana [[Cro]]tte Ruiz<span class="dot">·</span>18 nov, 17:20', 612, 'Pagada', 'ok', oid='v2')], gid='cv2')
              + group('Cotizaciones', [sale_row('C-202612-000087', 'Ana [[Cro]]tte Ruiz<span class="dot">·</span>3 dic<span class="dot">·</span>vence 10 dic', 2145, 'Vigente', 'info', icon='file', oid='v3')], gid='cv3'))
    p2 = palette(gs_input('cro', aid='v1', count='3 ventas') + c_tabs('Ventas') + sub + f'<div class="gs-list" role="listbox" id="gs-list">{rows_v}</div>'
                 + footer([(kbd('↑', '↓'), 'Navegar'), (kbd('←', '→'), 'Cambiar pestaña'), (kbd('↵'), 'Abrir'), (kbd('Esc'), 'Cerrar')]), top=96, left=L)
    f2 = shell(page_ventas(), overlay=p2) + pin(5, 166, L + 520) + pin(6, 210, L - 12)
    # frame 3: command mode
    grp = lambda t, items, gid: group(t, [act_row(i, n, c, shortcut=s, on=o, oid=f'{gid}{k}') for k, (i, n, c, s, o) in enumerate(items)], gid=gid)
    rows3 = (grp('Venta', [('sale', 'Nueva venta', 'Abre una venta vacía en POS', '', True), ('file-plus', 'Nueva cotización', 'Cotizaciones', '', False)], 'k1')
             + grp('Caja', [('lock-open', 'Abrir caja', 'Sucursal Centro · sin abrir hoy', '', False), ('banknote', 'Hacer corte de caja', 'Cierra el turno con conteo', '', False)], 'k2')
             + grp('Inventario', [('package', 'Crear producto', 'Productos', '', False), ('boxes', 'Ajustar inventario', 'Entrada o salida con motivo', '', False)], 'k3')
             + grp('Sistema', [('building', 'Cambiar sucursal', 'Ahora: Sucursal Centro', kbd('S') + kbd('1–3'), False), ('moon', 'Cambiar tema', 'Ahora: claro', kbd('T'), False)], 'k4'))
    p3 = palette(gs_input('', token=('chevrons-r', 'Modo comando'), placeholder='Escribe una acción…', aid='k10', count='8 acciones')
                 + f'<div class="gs-list" role="listbox" id="gs-list">{rows3}</div>' + footer([(kbd('↑', '↓'), 'Navegar'), (kbd('↵'), 'Ejecutar'), (kbd('⌫'), 'Volver a buscar'), (kbd('Esc'), 'Cerrar')]),
                 top=56, left=L, height=640)
    f3 = shell(page_clientes(), current='Clientes', crumb=('POS', 'Clientes'), overlay=p3) + pin(7, 70, L - 12) + pin(8, 140, L + 650)
    body = (board_head('C · Primero el alcance: pestañas y modo comando',
                       'Pestañas fijas bajo el campo (Todo · Productos · Clientes · Ventas · Páginas · Acciones) con conteo, y cada pestaña usa la representación que le conviene: <b>Productos es una tabla</b> con precio y existencias alineados; <b>Ventas</b> separa mostrador, pedidos y cotizaciones. Escribir <kbd class="kbd">&gt;</kbd> cambia a un modo comando con todas las acciones agrupadas. Gana comparación y orden; pierde un paso (elegir pestaña) y espacio vertical.',
                       ['S2 (5)', 'S2 (6)', 'S2 (2)', 'S3'])
            + frame('1 · Pestaña Productos con «cro»', 'Tabla de 10 filas (el límite del servidor) con columnas alineadas; el resto en la página Productos.', f1)
            + legend([(1, 'Pestañas con conteo. <kbd class="kbd">←</kbd> <kbd class="kbd">→</kbd> cambian de pestaña sin salir del campo; recuerda la última usada (abre en Productos si fue la última).'),
                      (2, 'Columnas alineadas: precio PUBLICO a la derecha con cifras tabulares y existencias con palabra y color. Comparar 10 croquetas es más fácil que en A.'),
                      (3, 'La acción vive en la columna final; ↵ agrega la fila resaltada. Sin existencias: sin botón y la palabra en rojo.'),
                      (4, 'Límite honesto: «Mostrando 10 de 23» y un enlace a Productos con la búsqueda puesta. Nunca se presenta un subconjunto como todo el catálogo.')])
            + frame('2 · Pestaña Ventas con subfiltro', 'En Ventas, tema oscuro. Pedidos (ventas con entrega), mostrador y cotizaciones en una sola pestaña.', f2, theme='dark')
            + legend([(5, 'Subfiltro segmentado «Todas · Mostrador · Pedidos · Cotizaciones» que mapea a los alcances <code>sales</code>, <code>orders</code> y <code>quotations</code>.'),
                      (6, 'Los pedidos muestran guía y paquetería; la cotización su folio «C-202612-000087».')])
            + frame('3 · Modo comando «&gt;»', 'En Clientes. Todas las acciones a las que tienes permiso, agrupadas por área.', f3)
            + legend([(7, 'Modo comando como etiqueta en el campo; <kbd class="kbd">⌫</kbd> regresa a buscar. Sin llamada al servidor.'),
                      (8, 'Grupos por área (Venta, Caja, Inventario, Sistema). Solo se listan las acciones permitidas; la lista cambia de largo según el usuario.')])
            + '<section class="sect"><h2>Lo que cuesta</h2>'
            + ncards([('Un paso más para la tarea común', 'Para agregar un producto conviene estar en «Productos»; desde «Todo» la tabla no aplica y hay que cambiar de pestaña.'),
                      ('Seis pestañas no caben en 390', 'En teléfono se vuelven chips con desplazamiento, como en A; la tabla de productos se apila en filas.'),
                      ('Rescatable para A', 'El subfiltro de ventas y el modo comando agrupado por área pueden vivir dentro de A como alcances.')])
            + '</section>')
    return '03-c-alcance-primero.html', 'C · Alcance primero (pestañas + comando)', body
