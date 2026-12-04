"""Artboards 01–03: three directions for the whole sale screen."""
from lib import *  # noqa: F401,F403


# ─────────────────────────── 01 · A ───────────────────────────
def a01():
    cat = catalog_a()
    cart = cart_a(all_lines_a(), totals=totals_a(open_disc=False, disc_id='a1d'))
    f1 = (f'<div class="app">{rail()}<div class="main">{topbar()}<div class="work">{cat}{cart}</div></div>'
          + pin(1, 14, 576) + pin(2, 692, 20) + pin(3, 64, 560) + pin(4, 114, 246) + pin(5, 74, 882)
          + pin(6, 330, 882) + pin(7, 660, 882) + pin(8, 716, 882) + '</div>')
    # frame 2: line expanded + sale menu
    lines2 = all_lines_a(expanded=1)
    cart2 = cart_a(lines2, header=cart_header_a(menu_open=True), totals=totals_a(disc_id='a2d'), scroll=True,
                   extra=sale_menu(56, 8))
    f2 = (f'<div class="app">{rail()}<div class="main">{topbar()}<div class="work">{catalog_a(filters=cat_filters(active_cat="Alimento para perro", stock_on=True, count="<b>14</b> de 103"), tiles=[t for t in TILES if t[5] in ("bone", "shield", "paw", "ball", "bowl")][:8])}{cart2}</div></div>'
          + pin(9, 230, 882) + pin(10, 64, 1290) + '</div>')
    wide = ('<div class="wide">'
            + mini('1920 × 1080', 320, 180, [('r', 43, 'Menú'), ('c', 197, 'Catálogo · 5–6 columnas'), ('k', 80, 'Venta 500 px · ~16 líneas')],
                   'El menú lateral puede volver a abrirse (hay espacio). El catálogo gana columnas, no márgenes; el carrito crece a 500 px y muestra unas 16 líneas de 48 px.')
            + mini('3440 × 1440', 573, 240, [('r', 43, 'Menú'), ('c', 340, 'Catálogo · 8–9 columnas (máx. 220 px por tarjeta)'), ('x', 70, 'Contexto'), ('k', 87, 'Venta 520 px')],
                   'Sin tope de ancho: nada de 650 px vacíos a los lados. Aparece un tercer panel «Contexto» (cliente, mascotas, compras recientes y detalle de la línea elegida); en pantallas menores ese detalle vive dentro de la línea.')
            + '</div>')
    body = (board_head('A · Lista compacta con detalle en la línea',
                       'Mantiene la división que la cajera ya conoce (catálogo a la izquierda, venta a la derecha) pero le quita todo el «cromo»: sin título «Nueva venta», pestañas de venta en la barra superior, menú lateral contraído en POS. Cada producto ocupa una fila de 48 px (cantidad · nombre · mascota · total); tocarla abre en su lugar cantidad, mascota, precio, nota y quitar. A 1366 × 768 caben las 10 líneas completas con el total y «Cobrar» siempre visibles (hoy: 0 px de líneas).',
                       ['S1', 'S2', 'S3', 'S5', 'S7', 'Auditoría #1', '#2', '#8', '#10'], rec=True)
            + f'<section class="sect"><h2>Por qué la recomiendo</h2><div class="cards3">'
            '<div class="ncard"><h3>Arregla el problema más grave sin cambiar el modelo mental</h3><p>Las 10 líneas caben a 1366 × 768 (10 × 48 px = 480 px de 508 disponibles) con el total y «Cobrar» fijos. Es la misma pantalla de dos columnas que ya usan; no hay que reaprender dónde está el catálogo.</p></div>'
            '<div class="ncard"><h3>Un solo patrón para escritorio y teléfono</h3><p>La fila compacta y el detalle desplegable son idénticos en la hoja del carrito a 390 px (tablero 08). B necesita una tabla que en teléfono no sirve; C necesita un panel extra que en 1366 tapa el catálogo.</p></div>'
            '<div class="ncard"><h3>Menor costo de implementación</h3><p>Reutiliza el catálogo, el carrito y los diálogos actuales; cambia la fila, la cabecera y el contenedor. El tercer panel de 3440 es opcional y puede llegar después.</p></div>'
            '</div></section>'
            + frame('1 · Carrito lleno a 1366 × 768', '10 líneas, 12 unidades, cliente con promoción. Todo visible sin desplazarse.', f1)
            + legend([(1, 'Pestañas en la barra superior con <b>nombre estable</b>: el cliente cuando hay uno, si no «Venta N» con el número que recibió al crearse (nunca se renumera). La ✕ pide confirmar si la venta tiene productos (tablero 08).'),
                      (2, 'En POS el menú lateral se contrae a un riel de 64 px por debajo de 1600 px de ancho; se expande con el botón del riel.'),
                      (3, 'La búsqueda es lo primero y recupera el foco después de cada «Agregar» o escaneo. <b>Sin «CTRL K»</b>: no funcionaba y el dueño pidió quitarlo (tablero 06).'),
                      (4, '«Categoría» abre una lista con conteos (no un select nativo) + 3 categorías frecuentes y «Con existencias» como chips con <code>aria-pressed</code>. El conteo cambia con el filtro.'),
                      (5, 'Cabecera de una sola fila: cliente (tocar para cambiar o quitar), lista de precios, «Pedido» y ⋯ (cotización, descuento a la venta, nota, vaciar). Desaparecen la banda gris y los 186 px de antes.'),
                      (6, 'Fila de 48 px: cantidad, nombre, «2 × $89.00», mascota, promoción de la línea y total (tachado si hay promoción). Toda la fila es un botón que despliega el detalle; Supr quita, + y − cambian cantidad con la fila enfocada.'),
                      (7, '«Descuentos» dice de dónde viene y se despliega con el desglose (tablero 04).'),
                      (8, 'Total con <code>role="status"</code> y «Cobrar F8» siempre fijos abajo.')])
            + frame('2 · Línea abierta y menú ⋯', 'El detalle crece en su lugar; las demás líneas se desplazan dentro del carrito. El ⋯ junta lo que hoy está repartido.', f2)
            + legend([(9, 'Detalle en la línea: cantidad con botones de 44 px, mascota como chips (no un select), la promoción de la línea, «Cambiar precio», «Nota» y «Quitar», todos con icono y texto. Solo una línea abierta a la vez; Esc la cierra y regresa el foco a la fila.'),
                      (10, 'Menú ⋯ de la venta: «Pasar a cotización…», «Descuento a toda la venta…», «Nota de la venta», y «Vaciar venta…» al final en rojo. Antes tenía una sola opción y «Vaciar» vivía en los totales.')])
            + '<section class="sect"><h2>Pantallas anchas</h2>' + wide + '</section>')
    return '01-a-lista-compacta.html', 'A · Lista compacta (recomendada)', body


# ─────────────────────────── 02 · B ───────────────────────────
STYLE_B = '''<style>
.bar-b{display:flex;align-items:center;gap:8px;padding:8px 12px;background:var(--hf-surface);border-bottom:1px solid var(--hf-border);min-height:60px}
.srch-b{display:flex;align-items:center;gap:8px;padding:10px 16px;background:var(--hf-surface);border-bottom:1px solid var(--hf-border);position:relative}
.body-b{flex:1;display:flex;min-height:0}
.tbl-b{flex:1;min-width:0;display:flex;flex-direction:column;background:var(--hf-surface)}
.tbl-b .scrollb{flex:1;overflow:hidden}
.tbl-b .foot{display:flex;align-items:center;gap:12px;padding:0 16px;min-height:40px;border-top:1px solid var(--hf-border);font-size:13px;color:var(--hf-muted);background:var(--table-head)}
.side-b{width:360px;flex-shrink:0;border-left:1px solid var(--hf-border);background:var(--hf-surface);display:flex;flex-direction:column}
.side-b .sec{padding:12px 16px;border-bottom:1px solid var(--hf-border);display:grid;gap:8px}
.side-b .sec h3{font-size:13px;color:var(--hf-muted);font-weight:600}
.results{position:absolute;left:16px;top:66px;width:720px;z-index:30;background:var(--hf-surface);border:1px solid var(--hf-border);border-radius:12px;box-shadow:var(--shadow-pop);overflow:hidden}
.res{display:grid;grid-template-columns:40px minmax(0,1fr) 120px 96px 96px;gap:12px;align-items:center;min-height:56px;padding:6px 12px;border-bottom:1px solid var(--hf-border)}
.res .th{width:40px;height:40px;border-radius:8px;display:inline-flex;align-items:center;justify-content:center}
.res.hl{background:var(--hf-active-soft);box-shadow:inset 3px 0 0 var(--hf-active)}
.res .nm{font-weight:600;color:var(--hf-heading);font-size:13px}
.res small{display:block;font-size:12px;color:var(--hf-muted)}
.res-f{display:flex;gap:16px;align-items:center;padding:10px 12px;font-size:12px;color:var(--hf-muted);background:var(--table-head)}
</style>'''


def b_table(hl_new=None):
    rows = []
    for i, (name, unit, qty, pet, icon, tone, stock) in enumerate(LINES):
        petc = f'<button type="button" class="petbtn">{ic("paw", "xs")}{pet}</button>' if pet else '<button type="button" class="petbtn none">Sin mascota</button>'
        total = unit * qty
        rows.append(f'<tr><td class="nmc"><b>{e(name)}</b></td><td>{petc}</td>'
                    f'<td><div class="stepper sm"><button type="button" aria-label="Quitar uno">{ic("minus", "xs")}</button><span class="fig">{qty}</span><button type="button" aria-label="Agregar uno">{ic("plus", "xs")}</button></div></td>'
                    f'<td class="num"><button type="button" class="pricebtn" aria-label="Cambiar precio de {e(name)}">{money(unit)}{ic("pencil")}</button></td>'
                    f'<td class="num">{("<span class=ptag>" + LINE_PROMO[i][0] + " −" + money(LINE_PROMO[i][1]) + "</span>") if i in LINE_PROMO else "<span class=muted>—</span>"}</td>'
                    f'<td class="num"><b class="fig">{money(line_net(i))}</b></td>'
                    f'<td><button type="button" class="ibtn sm" aria-label="Más acciones de {e(name)}">{ic("dots")}</button></td></tr>')
    return ('<table class="tcart"><thead><tr><th>Producto</th><th>Mascota</th><th>Cantidad</th><th class="num">Precio c/u</th><th class="num">Promoción</th><th class="num">Total</th><th><span class="sr">Acciones</span></th></tr></thead>'
            f'<tbody>{"".join(rows)}</tbody></table>')


def b_side():
    return (f'<aside class="side-b" aria-label="Cliente y totales"><div class="sec"><h3>Cliente</h3>'
            f'<button type="button" class="cust" style="margin:0 -8px"><span class="av">BH</span><span class="t"><b>{CUSTOMER}</b><span>Cliente registrado · Toby (perro), Nala (gata)</span></span></button></div>'
            f'<div class="sec"><h3>Descuentos aplicados</h3><div class="stack" style="gap:10px;font-size:12px">{disc_items()}</div></div>'
            f'<div style="flex:1"></div><div class="tots" style="padding:12px 16px 14px"><div class="tr"><span class="muted">Subtotal · {UNITS} unidades</span><span class="v">{money(SUBTOTAL)}</span></div>'
            f'<div class="tr"><span class="ok-ink strong">Descuentos</span><span class="v ok-ink strong">−{money(DISC)}</span></div>'
            f'<div class="tot" role="status" style="display:flex;justify-content:space-between;align-items:baseline;margin-top:6px"><span class="muted strong small">Total a cobrar</span><b class="fig" style="font-size:28px;color:var(--hf-heading);font-weight:600">{money(TOTAL)}</b></div>'
            f'<button type="button" class="btn primary block" style="min-height:52px;font-size:15px;margin-top:6px">{ic("wallet")}Cobrar {money(TOTAL)}<span class="kbd">F8</span></button></div></aside>')


def b_frame(results=False):
    seg = (f'<div class="seg" role="group" aria-label="Tipo de venta"><button type="button" aria-pressed="true">{ic("bag", "xs")}Venta en mostrador</button>'
           f'<button type="button" aria-pressed="false">{ic("truck", "xs")}Pedido con entrega</button></div>')
    bar = (f'<div class="bar-b">{seg}<span style="flex:1"></span><button type="button" class="chip drop">{ic("tag", "xs")}Lista: PUBLICO{ic("chev", "xs")}</button>'
           f'<button type="button" class="btn sm">{ic("file", "xs")}Cotizar</button><button type="button" class="ibtn" aria-label="Más opciones de la venta">{ic("dots", "")}</button></div>')
    q = 'premios' if results else ''
    srch = (f'<div class="srch-b">{search_box("Escanea o busca: nombre, SKU o código de barras", value=q, extra_cls="lg", focus=results)}'
            f'<button type="button" class="btn">{ic("grid")}Explorar catálogo</button>')
    if results:
        res_items = [
            ('Premios de Entrenamiento Mini Hígado 200 g', 'Pet Snacks · PS-MH-200 · Premios de temporada', 79, '30 disponibles', 'bone', 't5', '2 en la venta'),
            ('Premios Dentales para Perro Mediano 14 pzas', 'Pet Snacks · PS-DEN-14', 129, '22 disponibles', 'bone', 't5', ''),
            ('Premios Suaves de Pollo para Gato 85 g', 'Whiskas · WK-PS-85', 42, 'Solo 4 disponibles', 'cat', 't3', ''),
            ('Premios Liofilizados de Res 100 g', 'Pet Snacks · PS-LR-100', 159, 'Sin existencias', 'bone', 't6', ''),
            ('Premios de Entrenamiento Salmón 200 g', 'Pet Snacks · PS-SA-200', 85, '17 disponibles', 'fish', 't1', ''),
        ]
        rs = ''
        for k, (n, sku, p, st, icon, tone, inc) in enumerate(res_items):
            stc = 'danger-ink' if 'Sin' in st else ('warn-ink' if 'Solo' in st else 'muted')
            act = '<span class="kbd">Enter</span>' if k == 0 else ('<span class="xsmall muted">No se puede agregar</span>' if 'Sin' in st else '')
            rs += (f'<div class="res{" hl" if k == 0 else ""}" role="option" aria-selected="{str(k == 0).lower()}"><span class="th {tone}">{ic(icon)}</span>'
                   f'<span><span class="nm">{n}</span><small>{sku}{" · " + inc if inc else ""}</small></span><span class="xsmall {stc}">{st}</span>'
                   f'<b class="fig right">{money(p)}</b><span class="right">{act}</span></div>')
        srch += (f'<div class="results" role="listbox" aria-label="Resultados para premios">{rs}'
                 f'<div class="res-f"><span><b style="color:var(--hf-ink)">5</b> resultados en todo el catálogo</span><span><span class="kbd">↑</span> <span class="kbd">↓</span> moverte</span>'
                 f'<span><span class="kbd">Enter</span> agrega 1</span><span><span class="kbd">Esc</span> cierra</span></div></div>')
    srch += '</div>'
    tbl = (f'<section class="tbl-b" aria-label="Productos de la venta"><div class="scrollb">{b_table()}</div>'
           f'<div class="foot"><span><b style="color:var(--hf-ink)">10</b> productos · {UNITS} unidades</span><span style="flex:1"></span><span>Clic en el precio para cambiarlo · Supr quita la fila enfocada</span></div></section>')
    return (f'{STYLE_B}<div class="app">{rail()}<div class="main">{topbar()}{bar}{srch}<div class="body-b">{tbl}{b_side()}</div></div>'
            + (pin(1, 74, 440) + pin(2, 74, 1012) + pin(3, 140, 600) + pin(4, 196, 380) + pin(5, 196, 760) + pin(6, 640, 1010) if not results else pin(7, 180, 790))
            + '</div>')


def a02():
    wide = ('<div class="wide">'
            + mini('1920 × 1080', 320, 180, [('r', 11, ''), ('k', 229, 'Tabla de la venta · columnas más anchas, ~20 filas'), ('k', 80, 'Cliente y totales 400')],
                   'La tabla gana columnas (SKU, existencias) y filas; el panel derecho se queda en 400 px.')
            + mini('3440 × 1440', 573, 240, [('r', 11, ''), ('x', 180, 'Catálogo anclado · 5 columnas'), ('k', 302, 'Tabla de la venta'), ('k', 80, 'Cliente y totales')],
                   'A partir de 2560 px «Explorar catálogo» se queda anclado como panel a la izquierda; abajo de eso es un panel que se abre encima.')
            + '</div>')
    body = (board_head('B · Venta protagonista: tabla + búsqueda que agrega',
                       'La venta ocupa el centro como una tabla editable en su lugar (mascota, cantidad y precio a la vista, filas de 44 px) y el catálogo deja de ocupar media pantalla: se busca o escanea arriba y los resultados aparecen en una lista que se maneja con el teclado. «Explorar catálogo» abre las categorías en un panel. Arriba, «Venta en mostrador | Pedido con entrega» como control segmentado.',
                       ['S1', 'S2', 'S5', 'S3', 'S7', 'Auditoría #1', '#10'])
            + frame('1 · Carrito lleno a 1366 × 768', 'Tabla con 10 filas visibles, todo editable sin abrir nada.', b_frame())
            + legend([(1, '«Venta en mostrador | Pedido con entrega»: el cambio a pedido es explícito y reversible, siempre en el mismo lugar.'),
                      (2, 'Lista de precios, «Cotizar» con icono y ⋯ (descuento a la venta, nota, vaciar).'),
                      (3, 'Búsqueda grande para escáner: Enter agrega el primer resultado y el foco se queda en el campo. «Explorar catálogo» abre categorías y tarjetas en un panel.'),
                      (4, 'Mascota por línea como botón con nombre; abre una lista corta de las mascotas del cliente.'),
                      (5, 'Precio como botón con lápiz: abre «Cambiar precio» (tablero 05). Columna «Desc.» muestra la promoción por línea.'),
                      (6, 'Panel fijo con cliente, descuentos aplicados (siempre a la vista) y «Cobrar» con el monto.')])
            + frame('2 · Buscar «premios»', 'Resultados bajo el campo, navegables con flechas; agotados se ven pero no se agregan.', b_frame(results=True))
            + legend([(7, 'Cada resultado muestra existencias y si ya está en la venta. ↑ ↓ para moverte, Enter agrega 1 y limpia la búsqueda, Esc cierra. Los agotados quedan en rojo con «No se puede agregar» (hoy el botón sigue activo y falla con un error).')], one=True)
            + '<section class="sect"><h2>Ventajas y costos</h2><div class="cards2">'
            '<div class="ncard"><h3>Gana</h3><ul><li>La venta más densa de las tres (10 filas con todo editable, sin desplegar).</li><li>Ideal si la mayoría de los productos se escanean.</li><li>«Venta | Pedido» deja claro en qué modo estás.</li></ul></div>'
            '<div class="ncard"><h3>Pierde</h3><ul><li>Explorar sin saber el nombre cuesta un clic más (abrir el panel).</li><li>La tabla no sirve en teléfono: allá habría que usar otra presentación (la de A).</li><li>Es el cambio más grande de implementar: tabla nueva, resultados con teclado y panel.</li></ul></div>'
            '</div></section>'
            + '<section class="sect"><h2>Pantallas anchas</h2>' + wide + '</section>')
    return '02-b-venta-protagonista.html', 'B · Venta protagonista', body


# ─────────────────────────── 03 · C ───────────────────────────
STYLE_C = '''<style>
.cart.c{width:400px}
.ln.one{grid-template-columns:32px minmax(0,1fr) auto;min-height:40px;padding:2px 12px}
.ln.one .q{width:32px;height:26px;font-size:12px}
.ln.one .nm{font-weight:500}
.ln.one .meta-r{display:flex;align-items:center;gap:6px}
.act-c{display:flex;gap:8px;padding:8px 12px;border-top:1px solid var(--hf-border)}
.act-c .btn{flex:1}
.drawer{position:absolute;top:0;bottom:0;right:400px;width:360px;z-index:15;background:var(--hf-surface);border-left:1px solid var(--hf-border);box-shadow:-12px 0 24px -12px color-mix(in srgb,var(--hf-ink) 24%,transparent);display:flex;flex-direction:column}
.drawer .dh{display:flex;align-items:flex-start;gap:8px;padding:12px 8px 12px 16px;border-bottom:1px solid var(--hf-border)}
.drawer .db{padding:14px 16px;display:grid;gap:16px;align-content:start;flex:1}
.drawer .df{padding:12px 16px;border-top:1px solid var(--hf-border);display:flex;gap:8px}
.ctx{width:380px;flex-shrink:0;background:var(--hf-surface);border-left:1px solid var(--hf-border);display:flex;flex-direction:column}
.ctx .sec{padding:14px 16px;border-bottom:1px solid var(--hf-border);display:grid;gap:10px}
.ctx .sec h3{font-size:13px;color:var(--hf-muted)}
.petcard{display:flex;gap:10px;align-items:center;padding:8px 10px;border:1px solid var(--hf-border);border-radius:10px}
.petcard .pa{width:32px;height:32px;border-radius:999px;display:inline-flex;align-items:center;justify-content:center}
.scaled{transform:scale(.7);transform-origin:0 0;width:1920px;height:1080px}
</style>'''


def c_lines(sel=None, n=None):
    out = []
    for i, (name, unit, qty, pet, icon, tone, stock) in enumerate(LINES[: n or len(LINES)]):
        petm = f'<span class="ptag pet" title="Mascota: {pet}">{ic("paw")}</span>' if pet else ''
        cls = 'ln one' + (' sel' if sel == i else '')
        out.append(f'<button type="button" class="{cls}" aria-pressed="{str(sel == i).lower()}"><span class="q fig">{qty}</span><span class="nm">{e(name)}</span>'
                   f'<span class="meta-r">{petm}<b class="fig" style="font-size:13px;font-weight:600">{money(line_net(i))}</b></span></button>')
    return ''.join(out)


def c_cart(sel=None, width=None):
    head = (f'<div class="cart-h"><button type="button" class="cust"><span class="av">BH</span><span class="t"><b class="ell">{CUSTOMER}</b>'
            f'<span class="ell">10 productos · {UNITS} unidades</span></span></button><button type="button" class="chip drop">{ic("tag", "xs")}PUBLICO{ic("chev", "xs")}</button>'
            f'<button type="button" class="ibtn" aria-label="Más opciones de la venta">{ic("dots", "")}</button></div>')
    acts = (f'<div class="act-c"><button type="button" class="btn sm">{ic("file", "xs")}Cotizar</button><button type="button" class="btn sm">{ic("truck", "xs")}Pasar a pedido</button></div>')
    style = f' style="width:{width}px"' if width else ''
    return (f'<aside class="cart c"{style} aria-label="Venta actual">{head}<div class="lines" role="list">{c_lines(sel)}</div>{acts}{totals_a(disc_id="c" + str(sel))}</aside>')


def c_drawer():
    name, unit, qty, pet, *_ = LINES[1]
    pets = ''.join(f'<button type="button" class="chip" aria-pressed="{str(p == pet).lower()}">{ic("paw", "xs")}{p}</button>' for p in PETS) + '<button type="button" class="chip" aria-pressed="false">Sin mascota</button>'
    return (f'<aside class="drawer" aria-label="Detalle de la línea"><div class="dh"><div class="grow"><span class="xsmall muted">Línea 2 de 10</span><h3 style="font-size:15px">{name}</h3>'
            f'<span class="xsmall muted">Pet Snacks · PS-MH-200 · 30 disponibles</span></div><button type="button" class="ibtn" aria-label="Cerrar detalle">{ic("x", "")}</button></div>'
            f'<div class="db"><div class="field"><span class="lbl">Cantidad</span><div class="row"><div class="stepper"><button type="button" aria-label="Quitar uno">{ic("minus")}</button><span class="fig">2</span>'
            f'<button type="button" aria-label="Agregar uno">{ic("plus")}</button></div><span class="small muted">× {money(unit)} = <b class="fig" style="color:var(--hf-ink)">{money(unit * qty)}</b></span></div></div>'
            f'<div class="field"><span class="lbl">Mascota</span><div class="row wrap" data-single>{pets}</div></div>'
            f'<div class="field"><span class="lbl">Precio</span><div class="row"><span class="grow small">Lista PUBLICO · <b class="fig">{money(unit)}</b> c/u</span><button type="button" class="btn sm">{ic("tag", "xs")}Cambiar precio</button></div></div>'
            f'<div class="field"><span class="lbl">Promoción</span><div class="panel-muted row"><span class="ptag">{ic("tag")}{LINE_PROMO[1][0]}</span><span class="grow"></span><b class="fig small ok-ink">−{money(LINE_PROMO[1][1])}</b></div></div>'
            f'<div class="field"><label for="cnote">Nota de la línea</label><textarea id="cnote" class="input" placeholder="Ej. empacar aparte"></textarea></div></div>'
            f'<div class="df"><button type="button" class="btn danger">{ic("trash", "xs")}Quitar de la venta</button><span class="grow"></span><button type="button" class="btn">{ic("check", "xs")}Listo</button></div></aside>')


def c_ctx():
    return (f'<aside class="ctx" aria-label="Contexto"><div class="sec"><h3>Cliente</h3><div class="row"><span class="cust" style="padding:0;height:auto"><span class="av">BH</span>'
            f'<span class="t"><b>{CUSTOMER}</b><span>Cliente registrado desde mar 2026 · 55 1234 8890</span></span></span></div>'
            f'<div class="row"><div class="petcard grow"><span class="pa t2">{ic("paw")}</span><span class="t"><b class="small" style="color:var(--hf-heading)">Toby</b><br><span class="xsmall muted">Labrador · 4 años</span></span></div>'
            f'<div class="petcard grow"><span class="pa t1">{ic("cat")}</span><span><b class="small" style="color:var(--hf-heading)">Nala</b><br><span class="xsmall muted">Gata · 2 años</span></span></div></div></div>'
            f'<div class="sec"><h3>Descuentos aplicados</h3><div class="stack" style="gap:10px;font-size:12px">{disc_items()}</div></div>'
            f'<div class="sec"><h3>Línea seleccionada</h3><b class="small" style="color:var(--hf-heading)">{LINES[1][0]}</b><div class="row"><div class="stepper sm"><button type="button" aria-label="Quitar uno">{ic("minus", "xs")}</button><span class="fig">2</span><button type="button" aria-label="Agregar uno">{ic("plus", "xs")}</button></div>'
            f'<span class="ptag pet">{ic("paw")}Toby</span><span class="grow"></span><button type="button" class="btn sm">{ic("tag", "xs")}Cambiar precio</button></div></div>'
            f'<div class="sec"><h3>Compras recientes</h3><div class="xsmall" style="display:grid;gap:6px"><div class="row"><span class="grow">Alimento Premium 15 kg</span><span class="muted">12 nov</span></div><div class="row"><span class="grow">Antipulgas Perro Mediano</span><span class="muted">12 nov</span></div><div class="row"><span class="grow">Arena aglutinante 9 kg</span><span class="muted">28 oct</span></div></div></div></aside>')


def a03():
    f1 = (f'{STYLE_C}<div class="app">{rail()}<div class="main">{topbar()}<div class="work">{catalog_a()}{c_drawer()}{c_cart(sel=1)}</div></div>'
          + pin(1, 300, 942) + pin(2, 70, 580) + pin(3, 588, 942) + '</div>')
    big_tiles = TILES + EXTRA_TILES
    cat_big = (f'<section class="cat" aria-label="Catálogo"><div class="cat-h">{search_box()}{cat_filters()}</div>'
               f'<div class="grid" style="grid-template-columns:repeat(5,minmax(0,1fr))">{"".join(tile(t) for t in big_tiles)}</div></section>')
    side_full = ('<nav class="rail" style="width:240px;align-items:stretch;padding:12px">'
                 f'<span class="row strong" style="color:var(--hf-heading);padding:4px 8px 12px">{ic("paw")}HoundFe · Centro</span>'
                 + ''.join(f'<a href="#" style="width:auto;justify-content:flex-start;gap:10px;padding:0 10px;font-size:14px"{" aria-current=page" if k == 0 else ""}>{ic(i)}{t}</a>' for k, (i, t) in enumerate([("sale", "Venta"), ("receipt", "Ventas"), ("truck", "Pedidos"), ("file", "Cotizaciones"), ("users", "Clientes"), ("chart", "Reportes")]))
                 + '</nav>')
    f2_inner = (f'<div class="scaled"><div class="app">{side_full}<div class="main">{topbar()}<div class="work">{cat_big}{c_ctx()}{c_cart(sel=1, width=440)}</div></div></div></div>')
    body = (board_head('C · Paneles adaptables: detalle al lado del carrito',
                       'El carrito se vuelve un recibo de una línea por producto (40 px) y todo lo editable vive en un panel de detalle que se abre al lado del carrito, como en Square: en 1366 se abre encima del catálogo; desde 1680 px es un tercer panel fijo con cliente, mascotas, descuentos y la línea elegida. «Cotizar» y «Pasar a pedido» bajan junto a «Cobrar».',
                       ['S1', 'S2', 'S5', 'Auditoría #1', '#4'])
            + frame('1 · 1366 × 768 con una línea abierta', 'El detalle tapa la parte derecha del catálogo, nunca el carrito.', f1)
            + legend([(1, 'Recibo de 40 px por línea: cantidad, nombre, mascota como icono y total. Las 10 líneas caben con espacio libre.'),
                      (2, 'Panel de detalle a la par del carrito: cantidad, mascota, precio, promoción de la línea, nota y quitar. «Listo» o Esc lo cierra y devuelve el foco a la línea.'),
                      (3, 'Acciones secundarias junto al cobro: «Cotizar» y «Pasar a pedido» con icono, ⋯ arriba para el resto.')])
            + frame('2 · 1920 × 1080 con tres paneles (al 70 %)', 'Catálogo de 5 columnas, panel «Contexto» fijo y carrito de 440 px. Menú lateral abierto.', f2_inner, style='width:1344px;height:756px')
            + '<section class="sect"><h2>Ventajas y costos</h2><div class="cards2">'
            '<div class="ncard"><h3>Gana</h3><ul><li>El mejor uso de pantallas anchas: el cliente y sus mascotas siempre a la vista.</li><li>El carrito es el más limpio y escaneable (recibo).</li><li>Editar una línea no mueve las demás.</li></ul></div>'
            '<div class="ncard"><h3>Pierde</h3><ul><li>En 1366 el detalle tapa el catálogo mientras editas.</li><li>Dos lugares donde mirar (línea y panel) en vez de uno.</li><li>Tres layouts distintos por ancho: más estados que probar.</li></ul></div>'
            '</div></section>'
            + '<section class="sect"><h2>Pantallas anchas</h2><div class="wide">'
            + mini('3440 × 1440', 573, 240, [('r', 43, 'Menú'), ('c', 330, 'Catálogo · 8 columnas'), ('x', 100, 'Contexto 400'), ('k', 100, 'Venta 480')],
                   'Igual que 1920 con más columnas de catálogo; ningún margen vacío. El contexto agrega notas del cliente y conversaciones del chatbot recientes.')
            + '</div></section>')
    return '03-c-paneles-adaptables.html', 'C · Paneles adaptables', body
