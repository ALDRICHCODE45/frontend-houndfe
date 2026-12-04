"""Artboards 04–08: focused flows on top of direction A."""
from lib import *  # noqa: F401,F403


def shell_a(work, tabs=None, pins=''):
    return f'<div class="app">{rail()}<div class="main">{topbar(tabs)}<div class="work">{work}</div></div>{pins}</div>'


def toast(title, text, tone='success', icon='gift', action='', top=60, right=12, bar=True, style=''):
    tile_bg = {'success': 'background:var(--success-soft);color:var(--hf-success)',
               'info': 'background:var(--hf-active-soft);color:var(--hf-active)',
               'warning': 'background:var(--hf-warning-soft);color:var(--hf-warning)'}[tone]
    pos = f'top:{top}px;right:{right}px' if top is not None else ''
    return (f'<div class="toast" role="status" style="{pos};{style}"><span class="ti" style="{tile_bg}">{ic(icon, "")}</span>'
            f'<div class="stack g4"><b>{title}</b><p>{text}</p>{action}</div>'
            f'<button type="button" class="ibtn xs" aria-label="Cerrar aviso">{ic("x", "xs")}</button>{"<span class=bar></span>" if bar else ""}</div>')


# ─────────────────────────── 04 · Descuentos ───────────────────────────
def a04():
    cart = cart_a(all_lines_a(), totals=totals_a(open_disc=True, disc_id='d4'), scroll=True)
    t = toast('Se aplicó una promoción', f'Al asignar a {CUSTOMER}: <b style="display:inline;font-size:13px">{PROMO} · 5 %</b>, −{money(ORDER_PROMO)}.',
              action=f'<div class="row" style="margin-top:4px"><button type="button" class="btn sm">{ic("eye", "xs")}Ver descuentos</button></div>', top=64, right=484)
    f1 = shell_a(catalog_a() + cart, pins=pin(1, 172, 882) + pin(2, 600, 882) + pin(3, 56, 368) + t)

    def box(cap, inner, w=448):
        return f'<div class="spec"><span class="cap">{cap}</span><div class="spec-box" style="width:{w}px;position:relative">{inner}</div></div>'

    other = box('<b>«Otros descuentos»</b>: <code>unattributedDiscountCents</code> &gt; 0 (auditoría #7)',
                cart_header_a(customer=False) + totals_a(promo=False, phantom=True, open_disc=True, disc_id='ph'))
    removed = box('<b>Quitar al cliente</b>: se recalcula y la lista vuelve a PUBLICO (auditoría #5)',
                  toast('Se quitó al cliente', f'Ya no aplica {PROMO} (−{money(ORDER_PROMO)}). Lista de precios: PUBLICO.', tone='info', icon='info', top=None, bar=False,
                        style='position:relative;width:auto;margin:12px;box-shadow:none')
                  + cart_header_a(customer=False) + totals_a(promo=False, open_disc=True, disc_id='rm'))
    fixed = box('<b>Promoción de venta de monto fijo</b>: <code>discountType: FIXED</code>',
                '<div class="tots" style="border-top:0">' + f'<div class="tr"><span class="muted">Subtotal · 3 unidades</span><span class="v">$1,437.00</span></div>'
                f'<button type="button" class="disc-btn" aria-expanded="true"><span class="l">{ic("gift")}Descuentos · Buen Fin en alimento{ic("chev", "xs")}</span><span class="fig">−$150.00</span></button>'
                f'<div class="disc-list">{disc_items(lines=False, order_title="Buen Fin en alimento", order_value="$150.00", order_amount=150)}</div></div>')
    reward = box('<b>Recompensa 3 × 2</b> en la línea: <code>appliedPromotion.discountCents</code> = la pieza gratis',
                 f'<div class="ln" style="cursor:default"><span class="q fig">3</span><span class="b"><span class="nm">Lata alimento húmedo para gato 156 g</span>'
                 f'<span class="mt"><span class="fig">3 × $46.00</span><span class="ptag pet">{ic("paw")}Nala</span><span class="ptag">{ic("tag")}3 × 2 en latas −$46.00</span></span></span>'
                 f'<span class="tt"><s class="fig">$138.00</s><b class="fig">$92.00</b></span></div>')
    order = box('<b>El mismo desglose en «Pasar a pedido»</b> (auditoría #4)',
                f'<div style="padding:12px 16px"><div class="orow"><span class="l">Productos · 2 unidades</span><span class="v">$678.00</span></div>'
                f'<div class="orow ok-ink"><span class="l strong">Descuentos<small>{PROMO} · 5 %</small></span><span class="v strong">−$33.90</span></div>'
                f'<div class="orow"><span class="l">Envío · Afimex Standard</span><span class="v">$147.18</span></div><hr class="sep">'
                f'<div class="orow"><span class="l strong" style="color:var(--hf-heading)">Total del pedido</span><span class="v strong" style="font-size:18px;color:var(--hf-heading)">$791.28</span></div></div>', w=400)
    data = ('<div class="ncard" style="max-width:640px"><h3>Solo con los datos del contrato (handoff 43)</h3><ul>'
            '<li><b>Insignia de línea</b> = <code>appliedPromotion.title</code> + <code>discountCents</code> («Premios de temporada −$20.00»); total de la línea tachado arriba del nuevo.</li>'
            '<li><b>Renglón de la venta</b> = <code>discountTitle</code> · <code>discountValue</code> según <code>discountType</code> («5 %» o «$150.00») y <code>discountAmountCents</code> (−$98.30). No se reparte en las líneas.</li>'
            '<li><b>«Otros descuentos»</b> = <code>unattributedDiscountCents</code>, solo si es mayor que 0.</li>'
            '<li>El aviso «Se aplicó una promoción» compara la venta antes y después de asignar al cliente; no necesita datos nuevos.</li>'
            '<li>Si <code>title</code> o <code>discountTitle</code> llegan vacíos: «Promoción sin nombre». Texto + icono siempre, nunca solo color.</li></ul></div>')
    body = (board_head('Descuentos que se explican solos',
                       'Hoy «Descuentos −$98.30» aparece «por arte de magia» al asignar a Bruno: no es botón, no hay insignia en las líneas ni aviso, y en el pedido el descuento desaparece. Propuesta, con exactamente los datos del contrato nuevo: cada línea con promoción lleva una insignia con su nombre y lo que descuenta, «Descuentos» se despliega con un renglón por promoción (de producto y de la venta, con su 5 %), «Otros descuentos» solo cuando hay un monto sin origen, y un aviso cuenta el cambio cuando pasa.',
                       ['S6', 'Auditoría #4', '#5', '#7'])
            + frame('1 · Al asignar a Bruno Hernández (1366 × 768)', f'Aviso, insignia en la línea y desglose abierto: −{money(LINE_PROMOS)} de producto + −{money(ORDER_PROMO)} de la venta = −{money(DISC)}.', f1)
            + legend([(1, f'Insignia de la línea «{LINE_PROMO[1][0]} −{money(LINE_PROMO[1][1])}» y total original tachado ($178.00 → $158.00). Solo las líneas con <code>appliedPromotion</code> la llevan.'),
                      (2, f'«Descuentos · 2 promociones» es un botón: abre un renglón por promoción. La de la venta dice <b>{PROMO} · 5 %</b> y −{money(ORDER_PROMO)}.'),
                      (3, 'Aviso al asignar al cliente: qué promoción entró y cuánto. «Ver descuentos» abre el desglose. Se anuncia con <code>role="status"</code>.')])
            + '<section class="sect"><h2>Estados</h2><div class="specimens">' + other + removed + '</div><div class="specimens"><div class="stack g24">' + fixed + reward + '</div><div class="stack g24">' + order + '</div></div>' + data + '</section>')
    return '04-descuentos-transparentes.html', 'Descuentos transparentes', body


# ─────────────────────────── 05 · Cambiar precio ───────────────────────────
def price_rows(selected='Mayoreo', focus='Mayoreo'):
    rows = [('PUBLICO', 1249.00, 'actual'), ('Mayoreo', 1139.00, ''), ('Veterinarias', 0, ''), ('Empleados', 0, '')]
    out = []
    for name, p, cur in rows:
        if not p:
            out.append(f'<div class="srow" role="option" aria-disabled="true" aria-selected="false"><span><span class="n">{name}</span><span class="s">Sin precio en esta lista</span></span>'
                       f'<span class="p">—</span><span class="ck" style="visibility:hidden">{ic("check", "")}</span></div>')
            continue
        on = name == selected
        diff = '' if cur else f'<small>{money(p - 1249, sign=True)} · −8.8 %</small>'
        tag = '<span class="badge info nodot">Actual</span>' if cur else ''
        out.append(f'<button type="button" class="srow{" focus" if focus == name else ""}" role="option" aria-selected="{str(on).lower()}"><span><span class="n">{name}{tag}</span>'
                   f'<span class="s">Lista de precios</span></span><span class="p fig">{money(p)}{diff}</span><span class="ck" style="visibility:{"visible" if on else "hidden"}">{ic("check", "")}</span></button>')
    return f'<div class="srows" role="listbox" aria-label="Listas de precios">{"".join(out)}</div>'


def price_dialog(mode='lista', left=403, top=104, width=560, static=False, same=False):
    pos = 'position:relative;' if static else f'left:{left}px;top:{top}px;'
    seg = (f'<div class="seg full tall" role="group" aria-label="Origen del precio"><button type="button" aria-pressed="{str(mode == "lista").lower()}">{ic("tag", "xs")}Lista de precios</button>'
           f'<button type="button" aria-pressed="{str(mode == "manual").lower()}">{ic("pencil", "xs")}Precio manual</button></div>')
    if mode == 'lista':
        sel = 'PUBLICO' if same else 'Mayoreo'
        after = 1249 if same else 1139
        body = (seg + price_rows(selected=sel, focus=sel)
                + f'<div class="panel-muted row"><span class="grow">Total de la línea</span><span class="fig muted">$1,249.00</span>{ic("arrow-r", "xs")}<b class="fig" style="color:var(--hf-heading)">{money(after)}</b></div>')
        primary = (f'<button type="button" class="btn primary" disabled>{ic("check", "xs")}Aplicar</button>' if same
                   else f'<button type="button" class="btn primary">{ic("check", "xs")}Aplicar Mayoreo · $1,139.00</button>')
        hint = '<span><span class="kbd">↑</span> <span class="kbd">↓</span> elegir</span><span><span class="kbd">Enter</span> aplicar</span><span><span class="kbd">M</span> manual</span><span><span class="kbd">Esc</span> cancelar</span>'
    else:
        motivos = ''.join(f'<button type="button" class="chip" aria-pressed="{str(k == 0).lower()}">{m}</button>' for k, m in enumerate(['Igualar precio de otra tienda', 'Producto dañado o de exhibición', 'Cliente frecuente', 'Otro']))
        body = (seg + f'<div data-price-box data-base="1249" data-qty="1" class="stack g12"><div class="field"><label for="mp">Nuevo precio por unidad</label>'
                f'<div class="input big focus" style="padding:0 14px"><span class="muted">$</span><input id="mp" data-live-price inputmode="decimal" value="1,100.00" style="border:0;background:transparent;width:100%;font:inherit;color:inherit;outline:none"></div></div>'
                f'<div class="panel-muted" style="display:grid;gap:4px"><div class="row"><span class="grow">Diferencia frente a PUBLICO ($1,249.00)</span><b class="fig" style="color:var(--hf-heading)" data-diff>−$149.00 · −11.9 %</b></div>'
                f'<div class="row"><span class="grow">Total de la línea</span><span class="fig muted">$1,249.00</span>{ic("arrow-r", "xs")}<b class="fig" style="color:var(--hf-heading)" data-after>$1,100.00</b></div></div>'
                f'<div class="field"><span class="lbl">Motivo <span class="muted" style="font-weight:400">(obligatorio)</span></span><div class="row wrap" data-single role="group" aria-label="Motivo">{motivos}</div></div>'
                f'<div class="panel-warn">{ic("lock")}<span>Bajar más de 10 % necesita a un gerente: al aplicar te pediremos su código.</span></div></div>')
        primary = f'<button type="button" class="btn primary">{ic("check", "xs")}Aplicar $1,100.00</button>'
        hint = '<span><span class="kbd">Enter</span> aplicar</span><span><span class="kbd">L</span> volver a listas</span><span><span class="kbd">Esc</span> cancelar</span>'
    same_note = (f'<div class="notice info" style="padding:0 20px 12px">{ic("info")}<span>Es el precio actual. Elige otra lista o escribe otro precio.</span></div>' if same else '')
    return (f'<div class="dialog" role="dialog" aria-modal="true" aria-labelledby="pd-{mode}{int(same)}" style="{pos}width:{width}px">'
            f'<div class="dlg-h"><div class="grow"><h3 id="pd-{mode}{int(same)}">Cambiar precio</h3><p>Alimento Premium para Perro Adulto 15 kg · 1 unidad</p></div>'
            f'<button type="button" class="ibtn" aria-label="Cerrar">{ic("x", "")}</button></div><div class="dlg-b">{body}</div>'
            f'<div class="dlg-k" aria-label="Atajos de teclado">{ic("kbd", "xs")}{hint}</div>'
            f'<div class="dlg-f"><span class="hint"></span><button type="button" class="btn">{ic("x", "xs")}Cancelar</button>{primary}</div>{same_note}</div>')


def a05():
    cart = cart_a(all_lines_a(sel=0))
    f1 = shell_a(catalog_a() + cart, pins='<div class="scrim"></div>' + price_dialog('lista', top=120) + pin(1, 236, 380) + pin(2, 330, 380) + pin(3, 410, 380) + pin(4, 560, 380))
    f2 = shell_a(catalog_a() + cart, pins='<div class="scrim"></div>' + price_dialog('manual', top=56) + pin(5, 190, 380) + pin(6, 270, 380) + pin(7, 380, 380) + pin(8, 470, 380))
    after_line = (f'<div class="spec"><span class="cap"><b>La línea después</b>: insignia azul, distinta de una promoción</span><div class="spec-box" style="width:448px">'
                  f'<div class="ln" style="cursor:default"><span class="q fig">1</span><span class="b"><span class="nm">Alimento Premium para Perro Adulto 15 kg</span>'
                  f'<span class="mt"><span class="fig">1 × $1,100.00</span><span class="ptag pet">{ic("paw")}Toby</span><span class="ptag price">{ic("pencil")}Precio manual</span></span></span>'
                  f'<span class="tt"><s class="fig">$1,249.00</s><b class="fig">$1,100.00</b></span></div></div></div>')
    same = f'<div class="spec"><span class="cap"><b>Sin cambio</b>: «Aplicar» deshabilitado con el motivo</span>{price_dialog("lista", static=True, same=True, width=520)}</div>'
    mobile = (f'<div class="spec"><span class="cap"><b>390 px</b>: hoja desde abajo, botones de 48 px al pie</span><div class="frame f390"><div class="m"><div class="scrim"></div>'
              f'<div class="sheet" style="top:196px"><div class="grab"></div><div class="sheet-h"><div class="grow"><h3>Cambiar precio</h3><span class="xsmall muted">Alimento Premium para Perro Adulto 15 kg</span></div>'
              f'<button type="button" class="ibtn" aria-label="Cerrar">{ic("x", "")}</button></div><div class="dlg-b" style="padding:14px 16px">'
              f'<div class="seg full tall"><button type="button" aria-pressed="true">Lista de precios</button><button type="button" aria-pressed="false">Precio manual</button></div>{price_rows()}'
              f'<div class="panel-muted row small"><span class="grow">Total de la línea</span><span class="fig muted">$1,249.00</span>{ic("arrow-r", "xs")}<b class="fig">$1,139.00</b></div></div>'
              f'<div class="m-bar" style="margin-top:auto"><button type="button" class="btn">{ic("x", "xs")}Cancelar</button><button type="button" class="btn primary">{ic("check", "xs")}Aplicar</button></div></div></div></div></div>')
    body = (board_head('Cambiar precio sin radios',
                       'El diálogo actual usa radios (que el sistema de diseño prohíbe), tres tarjetas anidadas y ofrece «Empleados $0.00 / Veterinarias $0.00 / Mayoreo $0.00» como opciones normales. Propuesta: segmentado «Lista de precios | Precio manual», filas completas seleccionables con el precio y la diferencia, «Actual» como etiqueta, listas sin precio deshabilitadas con el motivo, y en manual un campo grande con la diferencia en vivo y motivo obligatorio.',
                       ['S8', 'Auditoría #6', '#10'])
            + frame('1 · Lista de precios', 'Filas de 56 px; la fila elegida se pinta, sin marca redonda. El foco del teclado se ve distinto de la selección.', f1)
            + legend([(1, 'Segmentado «Lista de precios | Precio manual» (HfSegmented). <span class="kbd">M</span> y <span class="kbd">L</span> cambian de modo.'),
                      (2, 'Fila completa como opción de una lista: nombre, «Actual», precio y diferencia «−$110.00 · −8.8 %». Seleccionada = fondo y borde activos + palomita a la derecha.'),
                      (3, '«Veterinarias» y «Empleados» sin precio: deshabilitadas, con «Sin precio en esta lista» y «—» en vez de $0.00. Nunca se pueden elegir.'),
                      (4, 'Antes → después del total de la línea; el botón dice qué va a hacer («Aplicar Mayoreo · $1,139.00»). Esc cierra y el foco vuelve a la línea.')])
            + frame('2 · Precio manual', 'La diferencia se recalcula al escribir (pruébalo en el campo).', f2)
            + legend([(5, 'Campo de moneda grande con foco al entrar.'),
                      (6, 'Diferencia en vivo frente a la lista actual y total de la línea antes → después.'),
                      (7, 'Motivo obligatorio con chips de una sola elección; «Otro» abre un campo de texto.'),
                      (8, 'Si la regla existe: bajar más de 10 % pide código de gerente (pregunta abierta para el dueño).')])
            + '<section class="sect"><h2>Estados y móvil</h2><div class="specimens"><div class="stack g24">' + same + after_line + '</div>' + mobile + '</div></section>')
    return '05-cambiar-precio.html', 'Cambiar precio', body


# ─────────────────────────── 06 · Filtros del catálogo ───────────────────────────
def cat_popover(left=80, top=164, static=False):
    pos = 'position:relative' if static else f'left:{left}px;top:{top}px'
    rows = ''.join(f'<button type="button" class="mi{" sel hl" if c == "Alimento para perro" else ""}" role="option" aria-selected="{str(c == "Alimento para perro").lower()}">'
                   f'<span class="grow">{c}</span><span class="xsmall muted fig">{n}</span><span style="width:20px;color:var(--hf-active);display:inline-flex">{ic("check") if c == "Alimento para perro" else ""}</span></button>' for c, n in CATEGORIES)
    return (f'<div class="menu" role="dialog" aria-label="Elegir categoría" style="{pos};width:300px"><div style="padding:4px 4px 8px">{search_box("Buscar categoría")}</div>'
            f'<div role="listbox" aria-label="Categorías">{rows}</div></div>')


def m_top(name=CUSTOMER, n=10):
    return (f'<header class="m-top"><button type="button" class="ibtn" aria-label="Abrir menú">{ic("menu", "")}</button>'
            f'<button type="button" class="m-switch" aria-haspopup="dialog" aria-label="Venta actual: {name}. Cambiar de venta"><span class="ell grow" style="text-align:left">{name}</span><span class="n">{n}</span>{ic("chev", "xs")}</button>'
            f'<button type="button" class="ibtn" aria-label="Nueva venta">{ic("plus", "")}</button></header>')


def m_bar_sale(total=TOTAL, n=10):
    return (f'<div class="m-bar"><button type="button" class="btn" aria-label="Ver venta: {n} productos, {money(total)}">{ic("bag", "xs")}Venta · {n}<span class="fig muted" style="font-weight:500">{money(total)}</span></button>'
            f'<button type="button" class="btn primary">{ic("wallet", "xs")}Cobrar</button></div>')


def m_tile(t):
    brand, name, price, stock, kind, icon, tone, variants = t
    btn = (f'<button type="button" class="btn sm block" disabled>Sin existencias</button>' if kind == 'out'
           else f'<button type="button" class="btn sm block" style="min-height:44px">{ic("plus", "xs")}Agregar</button>')
    return (f'<article class="tile"><div class="img {tone}" style="height:72px" aria-hidden="true">{ic(icon, "")}</div><div class="bd" style="padding:8px 10px">'
            f'<h4 class="nm">{e(name)}</h4><div class="pr"><b class="fig">{money(price)}{(" <s class=\'strike xsmall\'>" + money(TILE_WAS[name]) + "</s>") if name in TILE_WAS else ""}</b></div></div><div class="ft" style="padding:0 10px 10px">{btn}</div></article>')


def m_catalog(chips_state='filter', query=''):
    if chips_state == 'filter':
        chips = (f'<button type="button" class="chip mob filled" aria-haspopup="dialog">{ic("sliders", "xs")}Filtros<span class="cnt">2</span></button>'
                 f'<button type="button" class="chip mob" aria-pressed="true">{ic("check", "xs")}Alimento para perro</button>'
                 f'<button type="button" class="chip mob" aria-pressed="false">Alimento para gato</button><button type="button" class="chip mob" aria-pressed="false">Accesorios y correas</button>')
        result = f'<div class="row small"><span class="grow muted" role="status"><b style="color:var(--hf-ink)">14</b> de 103 productos</span><button type="button" class="btn sm">{ic("x", "xs")}Limpiar</button></div>'
        grid = ''.join(m_tile(t) for t in [TILES[0], TILES[1], TILES[3], TILES[9], TILES[7], TILES[8]])
    elif chips_state == 'empty':
        chips = (f'<button type="button" class="chip mob" aria-haspopup="dialog">{ic("sliders", "xs")}Filtros</button>'
                 f'<button type="button" class="chip mob" aria-pressed="false">Alimento para perro</button><button type="button" class="chip mob" aria-pressed="false">Alimento para gato</button><button type="button" class="chip mob" aria-pressed="false">Accesorios</button>')
        result = '<div class="row small"><span class="grow muted" role="status"><b style="color:var(--hf-ink)">0</b> de 103 productos</span></div>'
        grid = (f'<div style="grid-column:1/-1;display:grid;justify-items:center;text-align:center;gap:8px;padding:40px 16px">{ic("search", "lg")}'
                f'<b style="font-size:15px;color:var(--hf-heading)">Ningún producto coincide con «{query}»</b><span class="small muted" style="max-width:28rem">Revisa cómo se escribe o busca por SKU o código de barras.</span>'
                f'<button type="button" class="btn sm">{ic("x", "xs")}Limpiar búsqueda</button></div>')
    else:
        chips = (f'<button type="button" class="chip mob" aria-haspopup="dialog">{ic("sliders", "xs")}Filtros</button>'
                 + ''.join(f'<button type="button" class="chip mob" aria-pressed="false">{c}</button>' for c in ['Alimento para perro', 'Alimento para gato', 'Accesorios y correas']))
        result = ''
        grid = ''.join(m_tile(t) for t in TILES[:6])
    fade = f'<span class="fade" aria-hidden="true">{ic("chev-r", "sm")}</span>'
    return (f'<div class="m-tool">{search_box("Nombre, SKU o código", value=query)}<div class="chiprow" role="group" aria-label="Categorías">{chips}{fade}</div>{result}</div>'
            f'<div class="m-grid">{grid}</div>')


def filters_sheet():
    chips = ''.join(f'<button type="button" class="chip mob" aria-pressed="{str(c == "Alimento para perro").lower()}">{ic("check", "xs") if c == "Alimento para perro" else ""}{c} <span class="n">{n}</span></button>' for c, n in CATEGORIES)
    sw = ('<div class="row" style="min-height:56px;padding:8px 0;justify-content:space-between"><span class="stack g4"><b class="small" style="color:var(--hf-ink);font-weight:500;font-size:14px">Solo con existencias</b>'
          '<span class="xsmall muted">Oculta los 7 productos agotados</span></span><span class="row"><span class="xsmall active-ink strong">Activado</span>'
          '<span style="width:44px;height:24px;border-radius:999px;background:var(--hf-action);position:relative;display:inline-block"><span style="position:absolute;right:3px;top:3px;width:18px;height:18px;border-radius:999px;background:var(--hf-on-action)"></span></span></span></div>')
    return (f'<div class="scrim"></div><div class="sheet" style="top:56px" role="dialog" aria-label="Filtros"><div class="grab"></div>'
            f'<div class="sheet-h"><h3>Filtros</h3><button type="button" class="ibtn" aria-label="Cerrar filtros">{ic("x", "")}</button></div>'
            f'<div style="flex:1;overflow:hidden;padding:4px 16px"><div class="stack g12" style="padding:12px 0;border-bottom:1px solid var(--hf-border)"><h4 class="small">Categoría</h4><div class="row wrap" data-single>{chips}</div></div>'
            f'<div class="stack" style="padding:12px 0"><h4 class="small">Disponibilidad</h4>{sw}</div></div>'
            f'<div class="m-bar"><button type="button" class="btn">{ic("x", "xs")}Limpiar (2)</button><button type="button" class="btn primary">Ver 14 productos</button></div></div>')


def a06():
    filt = cat_filters(active_cat='Alimento para perro', stock_on=True, count='<b>14</b> de 103 productos', open_pop=True)
    tiles = [TILES[0], TILES[1], TILES[3], TILES[8], TILES[9], TILES[7], EXTRA_TILES[0], EXTRA_TILES[1]]
    f1 = shell_a(catalog_a(filters=filt, tiles=tiles) + cart_a(all_lines_a()),
                 pins=cat_popover() + pin(1, 112, 70) + pin(2, 112, 640) + pin(3, 64, 500) + pin(4, 172, 720))
    m1 = f'<div class="m">{m_top()}{m_catalog("filter")}{m_bar_sale()}</div>' + pin(5, 226, 30) + pin(6, 226, 356)
    m2 = f'<div class="m">{m_top()}{m_catalog("filter")}{m_bar_sale()}{filters_sheet()}</div>' + pin(7, 120, 330)
    m3 = f'<div class="m">{m_top()}{m_catalog("empty", query="zzzzqx")}{m_bar_sale()}</div>'
    before = ('<div class="ncard"><h3>Antes</h3><div class="search" style="flex:none">' + ic("search", "sm")
              + '<input aria-label="Ejemplo anterior" placeholder="Nombre, SKU o código" style="padding-right:84px"><span class="in-end"><span class="kbd" style="text-decoration:line-through">CTRL</span><span class="kbd" style="text-decoration:line-through">K</span></span></div>'
              '<p class="muted">Ctrl K abría la paleta global de páginas, no la búsqueda de productos (las dos pistas competían). La auditoría lo confirmó en 1366, 1920, 3440 y 390.</p></div>')
    decision = ('<div class="cards3">' + before
                + '<div class="ncard" style="border-color:var(--hf-active);background:var(--hf-active-soft)"><h3><span class="tag-rec">' + ic("check", "xs") + 'Decisión</span>Quitar la pista y el atajo</h3>'
                  '<div class="search" style="flex:none">' + ic("search", "sm") + '<input aria-label="Ejemplo nuevo" placeholder="Busca por nombre, SKU o código de barras"></div>'
                  '<ul><li>El dueño: «si no sirve hay que quitarlo, no implementarlo».</li><li>La búsqueda ya tiene el foco al abrir la venta y lo recupera después de cada «Agregar» o escaneo: el escáner no necesita atajo.</li><li>Esc limpia la búsqueda. Ctrl K vuelve a ser solo la paleta global de la barra superior.</li></ul></div>'
                + '<div class="ncard"><h3>Alternativa (solo si el dueño la pide)</h3><div class="search" style="flex:none">' + ic("search", "sm")
                + '<input aria-label="Ejemplo alternativo" placeholder="Busca productos" style="padding-right:48px"><span class="in-end"><span class="kbd">/</span></span></div>'
                  '<p class="muted">«/» con la pista visible dentro del campo, que sí funciona porque no choca con el navegador ni con la paleta. No la recomiendo ahora: es otro atajo que enseñar y mantener.</p></div></div>')
    body = (board_head('Filtros del catálogo: escritorio y 390 px',
                       'Se queda lo que le gusta al dueño (el campo de búsqueda) y cambia todo lo demás: en escritorio, una «Categoría» que abre una lista con conteos más tres categorías frecuentes como chips; en teléfono, una fila de chips que se nota desplazable (chip cortado + desvanecido + flecha) con «Filtros» primero, que abre una hoja con todas las categorías. El conteo siempre refleja el filtro.',
                       ['S3', 'S4', 'S7', 'Auditoría #8'])
            + frame('1 · Escritorio 1366: lista de categorías abierta', 'Categoría activa como chip relleno, «Con existencias» y «Limpiar».', f1)
            + legend([(1, '«Categoría: Alimento para perro» abre una lista con búsqueda y conteos (no un select nativo). Con una categoría elegida el botón se rellena.'),
                      (2, 'Chips de alternancia con <code>aria-pressed</code> y palomita, no solo color: 3 categorías frecuentes + «Con existencias». «Limpiar» aparece solo con filtros activos.'),
                      (3, 'Campo de búsqueda sin «CTRL K».'),
                      (4, 'El conteo dice «14 de 103 productos» y se anuncia; hoy seguía diciendo 103 con cero resultados.')])
            + '<section class="sect"><h2>Teléfono 390 × 844</h2><div class="frames-m">'
            + frame('2 · Chips desplazables', 'El último chip se ve cortado y hay una flecha sobre el desvanecido.', m1, cls='f390')
            + frame('3 · Hoja «Filtros»', 'Todas las categorías juntas, con conteos; «Ver 14 productos».', m2, cls='f390')
            + frame('4 · Sin resultados', 'Conserva la búsqueda, dice qué falló y cómo salir.', m3, cls='f390')
            + '</div>' + legend([(5, '«Filtros» va primero y siempre visible, con el número de filtros activos. Así la fila nunca es la única forma de llegar a una categoría.'),
                                  (6, 'El chip cortado + desvanecido + flecha dicen «hay más a la derecha». La fila desplaza con el dedo y con rueda/teclado.'),
                                  (7, 'Hoja de altura casi completa: categorías como chips de una elección, «Solo con existencias» como interruptor, botones de 44 px al pie.')]) + '</section>'
            + '<section class="sect"><h2>Atajo Ctrl K: decisión</h2>' + decision + '</section>')
    return '06-filtros-catalogo.html', 'Filtros del catálogo', body


# ─────────────────────────── 07 · Pasar a pedido + ajuste de envío ───────────────────────────
ORDER_PRODUCTS = 678.00
ORDER_DISC = 33.90
SHIP = 147.18
ORDER_NET = ORDER_PRODUCTS - ORDER_DISC          # 644.10
ORDER_TOTAL = round(ORDER_NET + SHIP, 2)          # 791.28


def rates_list():
    rows = [('Afimex · Standard', 'Skydropx · recolección hoy', 'Recomendada', 147.18, True, '2 días'),
            ('Treggo · On Demand', 'Skydropx · recolección hoy', '', 171.54, False, '2 días'),
            ('PaqueteExpress · Económica', 'Envíos Perros · recolección desde 4 dic', '', 199.00, False, '5 días'),
            ('Paquetexpress · Nacional', 'Skydropx · recolección hoy', '', 267.96, False, '3 días'),
            ('FedEx · Standard Overnight', 'Skydropx · recolección hoy', 'Más rápida', 271.11, False, '1 día')]
    out = ''
    for s, sub, tag, p, on, days in rows:
        b = f' <span class="badge {"success" if tag == "Recomendada" else "info"} nodot" style="height:20px">{tag}</span>' if tag else ''
        out += (f'<button type="button" class="rate" role="option" aria-selected="{str(on).lower()}"><span class="s"><b>{s}</b>{b}<small>{sub}</small></span>'
                f'<span class="small">{days}</span><span class="p fig">{money(p)}</span>'
                f'<span class="ck" style="visibility:{"visible" if on else "hidden"}">{ic("check", "")}</span></button>')
    return (f'<div class="rates-h"><span>Servicio</span><span>Entrega</span><span class="right">Precio</span><span></span></div>'
            f'<div class="rates" role="listbox" aria-label="Tarifas" style="border:0;border-radius:0">{out}</div>')


def order_ws():
    methods = (f'<div class="ccards c3" role="radiogroup" aria-label="Cómo se entrega">'
               f'<button type="button" class="ccard on" role="radio" aria-checked="true"><span class="mark on">{ic("check")}</span><b>{ic("package", "xs")}Paquetería</b><span>Skydropx y Envíos Perros · 1–5 días</span></button>'
               f'<button type="button" class="ccard" role="radio" aria-checked="false"><span class="mark">{ic("check")}</span><b>{ic("route", "xs")}Reparto propio</b><span>Zona Roma Norte · hoy</span></button>'
               f'<button type="button" class="ccard" role="radio" aria-checked="false"><span class="mark">{ic("check")}</span><b>{ic("store", "xs")}Recoger en tienda</b><span>Sucursal Centro · sin costo</span></button></div>')
    return (f'<section class="ows" aria-label="Pedido"><div class="ows-h"><button type="button" class="btn sm">{ic("arrow-l", "xs")}Volver a la venta</button>'
            f'<div class="grow"><h2 style="font-size:16px">Pedido de {CUSTOMER}</h2><span class="xsmall muted">2 productos · 2 unidades · se guarda solo</span></div></div>'
            f'<div class="ows-b"><div class="blk"><h3>Entrega</h3>{methods}</div>'
            f'<div class="blk" style="gap:6px"><div class="row">{ic("pin")}<span class="grow small"><b style="color:var(--hf-heading)">Av. Álvaro Obregón 120, int. 4</b><br><span class="muted">Col. Roma Norte, Cuauhtémoc, Ciudad de México, CP 06700</span></span>'
            f'<button type="button" class="btn sm">{ic("pencil", "xs")}Cambiar dirección</button></div><hr class="sep" style="margin:2px 0">'
            f'<div class="row">{ic("package")}<span class="grow small"><b style="color:var(--hf-heading)">Caja mediana</b> · 13.9 kg · 45 × 35 × 30 cm</span><button type="button" class="btn sm">{ic("pencil", "xs")}Cambiar paquete</button></div></div>'
            f'<div class="blk" style="padding:0;gap:0;overflow:hidden"><div class="row" style="padding:10px 12px 10px 16px"><h3 class="grow" style="font-size:14px">Tarifa <span class="xsmall muted" style="font-weight:400">· 12 opciones de 2 proveedores · cotizado 13:50</span></h3>'
            f'<button type="button" class="btn sm">{ic("refresh", "xs")}Volver a cotizar</button></div>{rates_list()}</div></div></section>')


def order_summary(adjusted=False, why_open=False, width=400, height=None, static=False):
    st = f'width:{width}px;' + (f'height:{height}px;' if height else '') + ('border:0;' if static else '')
    charge_v = 0.0 if adjusted else SHIP
    total = ORDER_NET + charge_v
    support = (f'<div class="orow"><span class="l">Apoyo de envío<small>Ajuste de gerente · Cliente frecuente</small></span><span class="v ok-ink strong">−{money(SHIP)}</span></div>' if adjusted
               else '<div class="orow"><span class="l">Apoyo de envío<small>Política v3 · no aplica a este pedido</small></span><span class="v muted">$0.00</span></div>')
    badge = '<span class="badge info" style="margin-top:4px">Cobro ajustado por gerente</span>' if adjusted else ''
    charge = (f'<button type="button" class="charge{" adj" if adjusted else ""}" aria-label="Cobro de envío al cliente: {money(charge_v)}. Ajustar cobro">'
              f'<span class="l"><b>Cobro de envío al cliente</b><span>{"Patricia Gómez · 13:58" if adjusted else "Toca para ajustar (gerente)"}</span>{badge}</span>'
              f'<span class="v fig">{money(charge_v)}</span><span class="pen" aria-hidden="true">{ic("pencil")}</span></button>')
    upsell = '' if adjusted else (f'<div class="upsell" role="note">{ic("gift")}<span>Te faltan {money(1500 - ORDER_NET)} en productos para envío gratis (desde $1,500.00)</span></div>')
    why_items = (f'<li><span><b>Ajuste de gerente</b> · el cliente no paga envío. Reemplaza la política de apoyo en este pedido.</span></li>' if adjusted
                 else f'<li><span>$120 por pieza de más de $500 — no aplica: ninguna pieza pasa de $500.</span></li><li><span>Envío gratis desde $1,500 — no aplica: te faltan {money(1500 - ORDER_NET)}.</span></li>')
    why = (f'<button type="button" class="why" data-disclose aria-expanded="{str(why_open).lower()}" aria-controls="why{int(adjusted)}{width}">{ic("chev")}Por qué este cobro</button>'
           f'<ul id="why{int(adjusted)}{width}" class="panel-muted xsmall" style="display:grid;gap:6px"{"" if why_open else " hidden"}>{why_items}<li class="muted">Política v3 · se da el apoyo más alto, no se suman.</li></ul>')
    return (f'<aside class="osum" aria-label="Resumen del pedido" style="{st}"><div class="osum-h"><h3 class="grow">Resumen del pedido</h3><span class="badge info nodot">Paquetería</span></div>'
            f'<div class="osum-b"><button type="button" class="why" data-disclose aria-expanded="false" aria-controls="items{int(adjusted)}{width}">{ic("chev")}2 productos · 2 unidades</button>'
            f'<div id="items{int(adjusted)}{width}" hidden class="xsmall"><div class="orow"><span>Arena Sanitaria Aglomerante 10 kg</span><span class="v">$279.00</span></div><div class="orow"><span>Alimento para Cachorro Raza Mediana 3 kg</span><span class="v">$399.00</span></div></div>'
            f'<div class="orow"><span class="l">Productos</span><span class="v">{money(ORDER_PRODUCTS)}</span></div>'
            f'<div class="orow ok-ink"><span class="l strong">Descuentos<small>{PROMO_SHORT} · 5 %</small></span><span class="v strong">−{money(ORDER_DISC)}</span></div><hr class="sep">'
            f'<div class="orow"><span class="l">Envío<small>Afimex · Standard · 2 días</small></span><span class="v">{money(SHIP)}</span></div>{support}{charge}{upsell}{why}</div>'
            f'<div class="osum-f"><div class="orow" role="status"><span class="l strong" style="color:var(--hf-heading);font-size:14px">Total del pedido</span><span class="v strong fig" style="font-size:24px;color:var(--hf-heading)">{money(total)}</span></div>'
            f'<span class="xsmall muted">Puede quedar saldo; la guía se genera cuando el pedido esté pagado completo.</span>'
            f'<button type="button" class="btn primary block" style="min-height:48px">{ic("wallet")}Cobrar pedido · {money(total)}</button></div></aside>')


def adjust_dialog(selected='free', left=373, top=48, width=620, static=False):
    pos = 'position:relative;' if static else f'left:{left}px;top:{top}px;'
    opts = [('free', 'Envío gratis', 'El cliente no paga envío', 0.0, '', False),
            ('pct', 'Apoyo en porcentaje', '50 % del envío → cobra $73.59', 73.59, '', False),
            ('amt', 'Apoyo en monto', '$100.00 de apoyo → cobra $47.18', 47.18, '', False),
            ('fixed', 'Cobrar un monto fijo', 'Escribe cuánto paga el cliente', 147.18, '', False),
            ('reset', 'Volver al predeterminado', 'No hay ajuste guardado', SHIP, '', True)]
    cards = ''
    for k, t, s, ch, _, off in opts:
        on = k == selected
        cards += (f'<button type="button" class="ccard{" on" if on else ""}{" off" if off else ""}" role="radio" aria-checked="{str(on).lower()}"{" aria-disabled=true" if off else ""} data-charge="{ch}">'
                  f'<span class="mark{" on" if on else ""}">{ic("check")}</span><b>{t}</b><span>{s}</span></button>')
    after = {'free': 0.0, 'pct': 73.59, 'amt': 47.18, 'fixed': 147.18}[selected]
    same = after == SHIP
    fixed_field = (f'<div class="field"><label for="fx">Monto que paga el cliente</label><div class="input focus" style="max-width:220px"><span class="muted">$</span><span class="fig strong" style="color:var(--hf-heading)">147.18</span></div></div>' if selected == 'fixed' else '')
    motivos = ''.join(f'<button type="button" class="chip" aria-pressed="{str(k == 0 and not same).lower()}">{m}</button>' for k, m in enumerate(['Cliente frecuente', 'Compensación por retraso', 'Error en la cotización', 'Otro']))
    prev = (f'<div class="panel-muted" style="display:grid;gap:6px;padding:12px 14px"><div class="row xsmall muted strong"><span class="grow">Vista previa</span><span style="width:84px" class="right">Antes</span><span style="width:16px"></span><span style="width:84px" class="right">Después</span></div>'
            f'<div class="row small"><span class="grow">Cobro de envío al cliente</span><span style="width:84px" class="right fig muted">{money(SHIP)}</span>{ic("arrow-r", "xs")}<b style="width:84px" class="right fig" data-after-charge>{money(after)}</b></div>'
            f'<div class="row small"><span class="grow">Apoyo de la tienda</span><span style="width:84px" class="right fig muted">$0.00</span>{ic("arrow-r", "xs")}<b style="width:84px" class="right fig" data-after-support>{money(SHIP - after)}</b></div>'
            f'<div class="row small"><span class="grow strong" style="color:var(--hf-heading)">Total del pedido</span><span style="width:84px" class="right fig muted">{money(ORDER_TOTAL)}</span>{ic("arrow-r", "xs")}<b style="width:84px;color:var(--hf-heading)" class="right fig" data-after-total>{money(ORDER_NET + after)}</b></div></div>')
    return (f'<div class="dialog" role="dialog" aria-modal="true" aria-labelledby="adj-{selected}" data-adjust data-before="{SHIP}" data-cost="{SHIP}" data-products="{ORDER_NET}" style="{pos}width:{width}px">'
            f'<div class="dlg-h"><div class="grow"><h3 id="adj-{selected}">Ajustar cobro de envío</h3><p>Afimex · Standard cuesta {money(SHIP)} · hoy el cliente paga {money(SHIP)} · solo gerentes</p></div>'
            f'<button type="button" class="ibtn" aria-label="Cerrar">{ic("x", "")}</button></div>'
            f'<div class="dlg-b"><div class="ccards c2" role="radiogroup" aria-label="Tipo de ajuste">{cards}</div>{fixed_field}{prev}'
            f'<div class="field"><span class="lbl">Motivo <span class="muted" style="font-weight:400">(obligatorio)</span></span><div class="row wrap" data-single role="group" aria-label="Motivo">{motivos}</div></div></div>'
            f'<div class="dlg-f"><span class="hint"><span class="notice info" data-same{"" if same else " hidden"}>{ic("info")}<span>Este ajuste no cambia el cobro.</span></span></span>'
            f'<button type="button" class="btn">{ic("x", "xs")}Cancelar</button><button type="button" class="btn primary" data-save{" disabled" if same else ""}>{ic("check", "xs")}Guardar ajuste</button></div></div>')


def a07():
    tabs = [(CUSTOMER, 2, True), ('Venta 2', 10, False)]
    tip = '<span class="tip" style="top:322px;right:12px">Ajustar cobro de envío</span>'
    f1 = shell_a(order_ws() + order_summary(), tabs=tabs, pins=tip + pin(1, 362, 952) + pin(2, 420, 952) + pin(3, 196, 70) + pin(4, 500, 70) + pin(5, 196, 952))
    f2 = shell_a(order_ws() + order_summary(), tabs=tabs, pins='<div class="scrim"></div>' + adjust_dialog() + pin(6, 130, 350) + pin(7, 330, 350) + pin(8, 440, 350) + pin(9, 640, 960))
    specs = ('<div class="specimens">'
             f'<div class="spec"><span class="cap"><b>Sin cambio</b>: «Guardar ajuste» deshabilitado (auditoría #9)</span>{adjust_dialog("fixed", static=True, width=560)}</div>'
             f'<div class="spec"><span class="cap"><b>Resumen después de guardar «Envío gratis»</b>: todo dice lo mismo</span><div class="spec-box">{order_summary(adjusted=True, why_open=True, height=700, static=True)}</div></div>'
             f'<div class="spec"><span class="cap"><b>Aviso de envío gratis</b> a 358 px: se parte en dos líneas, nunca se corta</span><div class="spec-box" style="width:358px;padding:12px">'
             f'<div class="upsell">{ic("gift")}<span>Te faltan {money(1500 - ORDER_NET)} en productos para envío gratis (desde $1,500.00)</span></div></div></div>'
             '</div>')
    body = (board_head('«Pasar a pedido»: resumen y ajuste del cobro de envío',
                       'El botón de texto «Ajustar cobro» de 12 px bajo el aviso desaparece: el renglón «Cobro de envío al cliente» <b>es</b> el control (borde de campo, monto grande y un lápiz con fondo; tooltip y nombre accesible). Abre una ventana aparte con atajos como tarjetas, vista previa antes → después, motivo obligatorio y «Guardar» deshabilitado cuando no cambia nada. A 1366 el resumen cabe completo: el pie con total y «Cobrar pedido» está fijo y ya no hay un panel de 258 px que se desplaza solo.',
                       ['S9', 'S10', 'Auditoría #4', '#9', 'S10 «artículos»'])
            + frame('1 · Pedido a 1366 × 768', 'Tarifa elegida, resumen completo sin desplazarse, tooltip del control de cobro.', f1)
            + legend([(1, 'El renglón de cobro es un botón completo (60 px) con un lápiz sobre fondo activo; tooltip «Ajustar cobro de envío»; nombre accesible con el monto. Nada de botones de solo texto.'),
                      (2, 'El aviso «Te faltan…» envuelve en dos líneas en vez de cortarse; desaparece cuando el cobro ya es $0.00.'),
                      (3, 'Método de entrega como tarjetas; se recuerda el último que elegiste para este cliente.'),
                      (4, 'Una sola columna de precio cuando costo y «paga el cliente» son iguales (hoy repetía $147.18 $147.18).'),
                      (5, 'El descuento de la venta también vive aquí («Descuentos · Regalo de bienvenida»), y «productos / unidades» se llaman igual en todas partes.')])
            + frame('2 · Ventana «Ajustar cobro de envío»', 'Elige otra tarjeta para ver la vista previa y el bloqueo de «Guardar» cambiar en vivo.', f2)
            + legend([(6, '5 atajos como tarjetas sobre <code>--hf-border</code>; «Volver al predeterminado» deshabilitado con el motivo «No hay ajuste guardado».'),
                      (7, 'Vista previa antes → después: cobro al cliente, apoyo de la tienda y total del pedido.'),
                      (8, 'Motivo obligatorio con chips. Esc cierra y el foco vuelve al renglón de cobro.'),
                      (9, '«Guardar ajuste» solo se habilita si el cobro cambia y hay motivo; si no cambia dice «Este ajuste no cambia el cobro».')])
            + '<section class="sect"><h2>Estados</h2>' + specs
            + '<div class="ncard" style="max-width:900px"><h3>Coherencia después del ajuste (auditoría #9)</h3><ul><li>«Apoyo de envío» deja de decir «Sin apoyo»: muestra el ajuste, quién y por qué.</li><li>El cobro al cliente y el total coinciden con la vista previa que se aceptó.</li><li>El aviso «Te faltan… para envío gratis» se oculta si el cobro es $0.00.</li><li>Si un ajuste guardado llega a coincidir con lo predeterminado (por ejemplo, cambió la política), la etiqueta «Cobro ajustado por gerente» se queda: lo que importa es que una persona lo fijó.</li></ul></div></section>')
    return '07-pedido-ajuste-envio.html', 'Pasar a pedido · ajuste de envío', body


# ─────────────────────────── 08 · Móvil y estados ───────────────────────────
def m_cart_sheet(lines_html=None, lista='PUBLICO', totals=None):
    lines_html = lines_html or all_lines_a()
    return (f'<div class="scrim"></div><div class="sheet" style="top:32px" role="dialog" aria-label="Venta de {CUSTOMER}"><div class="grab"></div>'
            f'<div class="sheet-h" style="padding-left:8px"><button type="button" class="cust"><span class="av">BH</span><span class="t"><b class="ell">{CUSTOMER}</b><span>Cliente registrado · 10 productos</span></span></button>'
            f'<button type="button" class="ibtn" aria-label="Más opciones de la venta">{ic("dots", "")}</button><button type="button" class="ibtn" aria-label="Cerrar venta">{ic("chev", "")}</button></div>'
            f'<div class="row" style="padding:8px 16px;border-bottom:1px solid var(--hf-border)"><button type="button" class="chip drop mob grow" style="justify-content:flex-start">{ic("tag", "xs")}Lista: {lista}<span class="grow"></span>{ic("chev", "xs")}</button>'
            f'<button type="button" class="btn">{ic("truck", "xs")}Pasar a pedido</button></div>'
            f'<div class="lines scroll">{lines_html}</div>{totals or totals_a(disc_id="m" + lista, kbd=False)}</div>')


def a08():
    m1 = f'<div class="m">{m_top()}{m_catalog("plain")}{m_bar_sale()}</div>' + pin(1, 62, 8) + pin(2, 770, 40)
    m2 = (f'<div class="m">{m_top()}{m_catalog("plain")}{m_bar_sale()}{m_cart_sheet()}</div>' + pin(3, 330, 350) + pin(4, 720, 350))
    # pedido 390
    methods = ''.join(f'<button type="button" class="ccard{" on" if k == 0 else ""}" role="radio" aria-checked="{str(k == 0).lower()}" style="min-height:56px"><span class="mark{" on" if k == 0 else ""}">{ic("check")}</span><b>{ic(i, "xs")}{t}</b><span>{s}</span></button>'
                      for k, (i, t, s) in enumerate([('package', 'Paquetería', '1–5 días · desde $147.18'), ('route', 'Reparto propio', 'Hoy · zona Roma Norte'), ('store', 'Recoger en tienda', 'Sucursal Centro · sin costo')]))
    rates_m = ''.join(f'<button type="button" class="rate" role="option" aria-selected="{str(k == 0).lower()}" style="grid-template-columns:minmax(0,1fr) auto 24px;min-height:56px"><span class="s"><b>{s}</b><small>{d}</small></span><span class="p fig">{money(p)}</span><span class="ck" style="visibility:{"visible" if k == 0 else "hidden"}">{ic("check", "")}</span></button>'
                      for k, (s, d, p) in enumerate([('Afimex · Standard', 'Skydropx · 2 días', 147.18), ('Treggo · On Demand', 'Skydropx · 2 días', 171.54), ('PaqueteExpress · Económica', 'Envíos Perros · 5 días', 199.00)]))
    m3 = (f'<div class="m"><header class="m-top"><button type="button" class="btn sm">{ic("arrow-l", "xs")}Venta</button><div class="grow" style="padding-left:6px"><b style="color:var(--hf-heading)">Pedido</b><br><span class="xsmall muted">{CUSTOMER} · 2 productos</span></div></header>'
          f'<div style="flex:1;overflow:hidden"><div class="m-sec"><h3>Entrega</h3><div class="ccards" role="radiogroup" aria-label="Cómo se entrega">{methods}</div></div>'
          f'<div class="m-sec"><div class="row top">{ic("pin")}<span class="grow small"><b style="color:var(--hf-heading)">Av. Álvaro Obregón 120, int. 4</b><br><span class="muted">Roma Norte, Cuauhtémoc, CDMX 06700</span></span><button type="button" class="ibtn out" aria-label="Cambiar dirección">{ic("pencil")}</button></div></div>'
          f'<div class="m-sec"><h3>Tarifa</h3><div class="rates" role="listbox" aria-label="Tarifas">{rates_m}</div></div></div>'
          f'<div class="m-bar"><button type="button" class="btn" aria-expanded="false" aria-label="Ver resumen. Total del pedido {money(ORDER_TOTAL)}" style="justify-content:space-between"><span class="stack" style="gap:0;text-align:left;line-height:1.2"><span class="xsmall muted">Total</span><span class="fig">{money(ORDER_TOTAL)}</span></span>{ic("chev")}</button>'
          f'<button type="button" class="btn primary">{ic("wallet", "xs")}Cobrar pedido</button></div></div>' + pin(5, 70, 350) + pin(6, 770, 160))
    m4 = (f'<div class="m">{m3.split("<div class=\"m\">", 1)[1].rsplit("</div>", 1)[0] if False else ""}</div>')
    m4 = (f'<div class="m"><header class="m-top"><button type="button" class="btn sm">{ic("arrow-l", "xs")}Venta</button><div class="grow" style="padding-left:6px"><b style="color:var(--hf-heading)">Pedido</b></div></header>'
          f'<div style="flex:1"></div><div class="scrim"></div><div class="sheet" style="top:120px" role="dialog" aria-label="Resumen del pedido"><div class="grab"></div>'
          f'{order_summary(width=390, static=True).replace("class=\"osum\"", "class=\"osum\" style=\"border:0;width:auto;flex:1\"", 1)}</div></div>' + pin(7, 470, 350))
    # switcher + confirm
    sales = [(CUSTOMER, '10 productos · $1,867.70 · pedido sin cobrar', 'abierta 10:42', True), ('Venta 2', '2 productos · $678.00', 'abierta 11:05', False), ('Venta 3', 'Vacía', 'abierta 11:20', False)]
    srows = ''.join(f'<div class="row" style="min-height:64px;padding:8px 8px 8px 16px;border-bottom:1px solid var(--hf-border);{"background:var(--hf-active-soft)" if on else ""}"><span class="grow"><b style="color:var(--hf-heading)">{n}</b><br><span class="xsmall muted">{d} · {t}</span></span>'
                    f'<button type="button" class="ibtn" aria-label="Cerrar {n}">{ic("x", "")}</button></div>' for n, d, t, on in sales)
    m5 = (f'<div class="m">{m_top()}<div class="sheet" style="top:56px;box-shadow:none;border-radius:0;z-index:10"><div class="sheet-h" style="padding-top:12px"><h3>Ventas abiertas</h3><button type="button" class="btn sm">{ic("plus", "xs")}Nueva venta</button></div>{srows}</div>'
          f'<div class="scrim"></div><div class="dialog" role="alertdialog" aria-modal="true" style="left:16px;right:16px;top:230px">'
          f'<div class="dlg-b" style="gap:10px;padding:20px"><h3 style="font-size:16px">¿Cerrar la venta de {CUSTOMER}?</h3><p class="small">Tiene <b>10 productos ($1,867.70)</b> y un pedido a domicilio sin cobrar. Si la cierras se descarta y no se puede recuperar.</p></div>'
          f'<div style="display:grid;gap:8px;padding:0 20px 20px"><button type="button" class="btn solid-danger block">{ic("trash", "xs")}Cerrar y descartar</button>'
          f'<button type="button" class="btn block">{ic("file", "xs")}Guardar como cotización</button><button type="button" class="btn block">{ic("x", "xs")}Seguir con la venta</button></div></div></div>' + pin(8, 184, 8) + pin(9, 236, 8))
    # list without price → PUBLICO fallback (backend contract), small note on the line
    mayoreo = {0: 1139, 1: 79, 2: 99, 3: None, 4: 39, 5: 59, 6: 49, 7: 32, 8: None, 9: 40}
    m6_lines = ''
    sub6 = 0
    for i in range(len(LINES)):
        u = mayoreo[i] or LINES[i][1]
        sub6 += u * LINES[i][2]
        m6_lines += line_a(i, promo=False, unit_override=u, note=None if mayoreo[i] else 'Sin precio en Mayoreo: se usa PUBLICO')
    op6 = round(sub6 * 0.05, 2)
    m6 = (f'<div class="m">{m_top()}{m_catalog("plain")}{m_bar_sale(total=sub6 - op6)}'
          f'{m_cart_sheet(lines_html=m6_lines, lista="Mayoreo", totals=totals_a(lines_promo=False, subtotal=sub6, order_amount=op6, disc_id="m6", kbd=False))}</div>'
          + pin(10, 330, 350))
    names = ('<div class="cards3">'
             '<div class="ncard"><h3>Nombres de venta estables (auditoría #2)</h3><ul><li>Con cliente: su nombre («Bruno Hernández»).</li><li>Sin cliente: «Venta N», donde N se asigna al crear y nunca cambia, ni al recargar ni al cerrar otra.</li><li>En escritorio, pestañas en la barra superior; en teléfono, el selector «Ventas abiertas» con productos, monto y hora.</li></ul></div>'
             '<div class="ncard"><h3>Cerrar con contenido pide confirmación</h3><ul><li>Una venta vacía se cierra directo.</li><li>Con productos, cliente o pedido: diálogo con lo que se pierde y tres salidas: descartar (rojo), guardar como cotización, seguir.</li><li>La ✕ de la pestaña mide 28 px con espacio alrededor (hoy 18 px, falla WCAG 2.5.8) y tiene nombre accesible.</li></ul></div>'
             '<div class="ncard"><h3>Lista sin precio usa PUBLICO (auditoría #6)</h3><ul><li>El backend ya no pone $0.00: si la lista no tiene precio, usa el de PUBLICO y el cobro nunca deja pasar $0.00 por eso.</li><li>La línea lo dice en una nota corta: «Sin precio en Mayoreo: se usa PUBLICO».</li><li>Quitar al cliente regresa la lista a PUBLICO si el cliente la había puesto (tablero 04).</li></ul></div></div>')
    body = (board_head('Teléfono 390 px y estados',
                       'La dirección A en teléfono: el catálogo con barra fija «Venta · Cobrar», la venta como hoja con las mismas filas compactas, «Pasar a pedido» como página apilada donde el resumen ya no tapa la entrega (vive en la barra inferior y se abre como hoja), confirmación al cerrar una venta con contenido, nombres de venta estables y la nota de lista sin precio.',
                       ['S4', 'S10', 'Auditoría #2', '#3', '#6', '#10'])
            + '<div class="frames-m">'
            + frame('1 · Venta: catálogo', 'Barra fija con venta y cobro.', m1, cls='f390')
            + frame('2 · Hoja de la venta', '9 líneas visibles de 56 px (hoy 0).', m2, cls='f390')
            + frame('3 · Pasar a pedido', 'Entrega, dirección y tarifa al alcance.', m3, cls='f390')
            + frame('4 · Resumen del pedido', 'Hoja desde la barra; el pedido sigue debajo.', m4, cls='f390')
            + frame('5 · Cerrar una venta con contenido', 'Selector de ventas + confirmación.', m5, cls='f390')
            + frame('6 · Lista Mayoreo con productos sin precio', 'La línea usa PUBLICO y lo dice.', m6, cls='f390')
            + '</div>'
            + legend([(1, 'Selector de venta con nombre estable y conteo; abre «Ventas abiertas» (frame 5).'),
                      (2, '«Venta · 10 · $1,867.70» y «Cobrar» en columnas iguales de 48 px. El nombre accesible incluye lo que se ve (hoy decía solo «Abrir carrito de venta»). Sin «F8» en teléfono.'),
                      (3, 'Las mismas filas de A (56 px en teléfono); tocar una la despliega en su lugar. Lista de precios y «Pasar a pedido» arriba, sin repetir el encabezado.'),
                      (4, 'Total y «Cobrar» fijos al pie de la hoja, con el descuento nombrado.'),
                      (5, 'Página apilada que se desplaza completa: nada queda detrás de un panel. Tarjetas de entrega de 56 px.'),
                      (6, 'El resumen vive en la barra inferior («Total $791.28» + flecha) y se abre como hoja; «Cobrar pedido» siempre a la mano.'),
                      (7, 'El resumen en hoja: el renglón de cobro sigue siendo el control para ajustar (abre la ventana de ajuste a pantalla completa).'),
                      (8, '«Ventas abiertas»: nombre estable, contenido, monto y hora; ✕ de 44 px por venta.'),
                      (9, 'Cerrar con contenido pregunta y dice qué se pierde; ofrece guardarla como cotización.'),
                      (10, 'Con la lista Mayoreo, un producto sin precio en esa lista usa el de PUBLICO (contrato nuevo del backend) y la línea lo dice en una nota corta: «Sin precio en Mayoreo: se usa PUBLICO». Nunca $0.00.')])
            + '<section class="sect"><h2>Reglas</h2>' + names + '</section>')
    return '08-movil-y-estados.html', 'Móvil 390 y estados', body
