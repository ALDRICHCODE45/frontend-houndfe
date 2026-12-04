"""Shared data and mock components for design/pos-sale-ux-redesign (static HTML at build time)."""
from html import escape as e


def ic(name, cls='sm'):
    return f'<svg class="icon {cls}" aria-hidden="true"><use href="#i-{name}"/></svg>'


def money(x, sign=False):
    s = f"${abs(x):,.2f}"
    if x < 0 or sign:
        return ('−' if x < 0 else '') + s
    return s


def pin(n, top, left):
    return f'<span class="pin" style="top:{top}px;left:{left}px" aria-hidden="true">{n}</span>'


# ── Demo data (pet store, Sucursal Centro). Names/prices from the audit shots where they exist. ──
CUSTOMER = 'Bruno Hernández'
PETS = ['Toby', 'Nala']
PROMO = 'Regalo de bienvenida para clientes registrados'
PROMO_SHORT = 'Regalo de bienvenida'

# (name, unit, qty, pet, icon, tone, stock). Contract (backend-diagnosis.md «Proposed contract»):
#   line.appliedPromotion {title, discountCents} · sale.appliedOrderPromotion {discountType, discountValue, discountAmountCents, discountTitle}
#   · sale.unattributedDiscountCents («Otros descuentos» when > 0).
LINES = [
    ('Alimento Premium para Perro Adulto 15 kg', 1249, 1, 'Toby', 'bone', 't2', 66),
    ('Premios de Entrenamiento Mini Hígado 200 g', 89, 2, 'Toby', 'bone', 't5', 30),
    ('Plato de acero inoxidable antiderrapante M', 119, 1, None, 'bowl', 't4', 24),
    ('Alimento para Peces Tropicales 100 g', 89, 1, None, 'fish', 't1', 21),
    ('Bolsas biodegradables para popó 4 rollos', 45, 2, None, 'bag', 't3', 80),
    ('Pelota de hule resistente M', 69, 1, 'Toby', 'ball', 't2', 18),
    ('Snack dental para perro 7 piezas', 58, 1, 'Toby', 'bone', 't5', 40),
    ('Peine para pulgas de acero', 39, 1, None, 'paw', 't4', 12),
    ('Juguete ratón con catnip', 49, 1, 'Nala', 'cat', 't1', 26),
    ('Lata alimento húmedo para gato 156 g', 46, 1, 'Nala', 'cat', 't3', 48),
]
# line.appliedPromotion: index -> (title, discount)
LINE_PROMO = {1: ('Premios de temporada', 20.00)}
SUBTOTAL = sum(u * q for _, u, q, *_ in LINES)            # 1986.00 (gross)
UNITS = sum(q for _, _, q, *_ in LINES)                     # 12
LINE_PROMOS = sum(d for _, d in LINE_PROMO.values())        # 20.00
ORDER_BASE = SUBTOTAL - LINE_PROMOS                         # 1966.00
ORDER_PROMO = round(ORDER_BASE * 0.05, 2)                   # 98.30 (appliedOrderPromotion.discountAmountCents)
DISC = round(LINE_PROMOS + ORDER_PROMO, 2)                  # 118.30
TOTAL = round(SUBTOTAL - DISC, 2)                           # 1867.70
assert abs(ORDER_BASE - 1966) < 0.001 and abs(ORDER_PROMO - 98.30) < 0.001, (ORDER_BASE, ORDER_PROMO)


def line_net(i):
    _, u, q, *_ = LINES[i]
    return u * q - (LINE_PROMO[i][1] if i in LINE_PROMO else 0)


# catalog tiles: (brand, name, price, stock_text, stock_kind, icon, tone, variants)
TILES = [
    ('Pro Plan', 'Alimento Premium para Perro Adulto 15 kg', 1249, '66 disponibles', '', 'bone', 't2', None),
    ('Pet Snacks', 'Premios de Entrenamiento Mini Hígado 200 g', 79, '30 disponibles', '', 'bone', 't5', None),
    ('Ever Clean', 'Arena aglutinante para gato Ever Clean 9 kg', 459, '16 disponibles', '', 'cat', 't4', None),
    ('Frontline', 'Antipulgas y Garrapatas para Perro Mediano', 389, '33 disponibles', '', 'shield', 't3', None),
    ('Tetra', 'Alimento para Peces Tropicales 100 g', 89, '21 disponibles', '', 'fish', 't1', None),
    ("Hill's", 'Alimento Esterilizado para Gato 2 kg', 389, 'Sin existencias', 'out', 'cat', 't6', None),
    ('Tetra', 'Acondicionador de Agua 250 ml', 129, 'Solo 3 disponibles', 'low', 'fish', 't1', None),
    ('Sin marca', 'Plato de acero inoxidable antiderrapante M', 119, '24 disponibles', '', 'bowl', 't4', None),
    ('Ruffwear', 'Arnés Acolchado', 329, '3 variantes', '', 'paw', 't3', '3 variantes'),
    ('Kong', 'Pelota de hule resistente M', 69, '18 disponibles', '', 'ball', 't2', None),
    ('Sin marca', 'Antibiótico Veterinario Amoxicilina 250 mg', 245, '11 disponibles', '', 'flask', 't6', None),
    ('Whiskas', 'Lata alimento húmedo para gato 156 g', 46, '48 disponibles', '', 'cat', 't5', None),
]

EXTRA_TILES = [
    ('Sin marca', 'Collar ajustable de nylon M', 149, '27 disponibles', '', 'paw', 't1', None),
    ('Hipoalergénico', 'Shampoo hipoalergénico para perro 500 ml', 189, '14 disponibles', '', 'flask', 't3', None),
    ('Catit', 'Rascador para gato con poste de sisal', 599, 'Solo 2 disponibles', 'low', 'cat', 't4', None),
]
TILE_WAS = {'Premios de Entrenamiento Mini Hígado 200 g': 89}  # line promo «Premios de temporada» −$10.00 c/u

CATEGORIES = [('Todas', 103), ('Alimento para perro', 14), ('Accesorios y correas', 12), ('Juguetes', 11), ('Alimento para gato', 9),
              ('Higiene y cuidado', 5), ('Servicios', 4), ('Acuario', 3), ('Salud y farmacia', 2)]


# ── Shell ──
def rail():
    items = [('sale', 'Venta', True), ('receipt', 'Ventas', False), ('truck', 'Pedidos', False), ('file', 'Cotizaciones', False),
             ('users', 'Clientes', False), ('chart', 'Reportes', False), ('settings', 'Ajustes', False)]
    cur = ' aria-current="page"'
    links = ''.join(f'<a href="#" aria-label="{t}"{cur if on else ""}>{ic(i, "")}</a>' for i, t, on in items)
    return (f'<nav class="rail" aria-label="Navegación principal (contraída en POS)"><span class="logo" aria-hidden="true">{ic("paw", "")}</span>'
            f'{links}<span class="sp"></span><a href="#" aria-label="Expandir menú">{ic("panel", "")}</a><span class="av" aria-hidden="true">PG</span></nav>')


DEFAULT_TABS = [(CUSTOMER, 10, True), ('Venta 2', 2, False), ('Venta 3', 0, False)]


def topbar(tabs=None, extra=''):
    tabs = tabs or DEFAULT_TABS
    out = []
    for name, n, on in tabs:
        count = f'<span class="n">{n}</span>' if n else '<span class="muted xsmall">vacía</span>'
        out.append(f'<div class="stab{" on" if on else ""}" role="presentation"><button type="button" class="lbl" role="tab" aria-selected="{str(on).lower()}">'
                   f'{e(name)} {count}</button><button type="button" class="x" aria-label="Cerrar {e(name)}">{ic("x", "xs")}</button></div>')
    return (f'<header class="topbar"><div class="stabs" role="tablist" aria-label="Ventas abiertas">{"".join(out)}'
            f'<button type="button" class="ibtn sm" aria-label="Nueva venta" title="Nueva venta">{ic("plus")}</button></div>{extra}'
            f'<div class="top-r"><button type="button" class="ibtn sm" aria-label="Buscar en HoundFe">{ic("search")}</button>'
            f'<button type="button" class="ibtn sm" aria-label="Notificaciones">{ic("bell")}</button>'
            f'<button type="button" class="ibtn sm" aria-label="Tema">{ic("sun")}</button></div></header>')


# ── Catalog (direction A base) ──
def tile(t, compact=False):
    brand, name, price, stock, kind, icon, tone, variants = t
    var = f'<span class="var">{variants}</span>' if variants else ''
    st_cls = f' {kind}' if kind else ''
    if kind == 'out':
        btn = f'<button type="button" class="btn sm block" disabled>{ic("x", "xs")}Sin existencias</button>'
    elif variants:
        btn = f'<button type="button" class="btn sm block">{ic("grid", "xs")}Elegir variante</button>'
    else:
        btn = f'<button type="button" class="btn sm block">{ic("plus", "xs")}Agregar</button>'
    pr = f'<span class="muted xsmall">desde</span> ' if variants else ''
    was = TILE_WAS.get(name)
    was_html = f' <s class="strike xsmall">{money(was)}</s>' if was else ''
    stock_html = '' if variants else f'<span class="st{st_cls}">{stock}</span>'
    return (f'<article class="tile"><div class="img {tone}" aria-hidden="true">{ic(icon, "")}{var}</div>'
            f'<div class="bd"><span class="br">{e(brand)}</span><h4 class="nm">{e(name)}</h4>'
            f'<div class="pr"><b class="fig">{pr}{money(price)}{was_html}</b>{stock_html}</div></div><div class="ft">{btn}</div></article>')


def search_box(placeholder='Busca por nombre, SKU o código de barras', value='', extra_cls='', focus=False, end=''):
    val = f' value="{e(value)}"' if value else ''
    sty = ' style="outline:2px solid var(--hf-focus);outline-offset:-1px;border-color:var(--hf-focus)"' if focus else ''
    return (f'<div class="search {extra_cls}">{ic("search", "sm")}<input type="search" aria-label="Buscar productos" placeholder="{placeholder}"{val}{sty}>'
            f'{f"<span class=in-end>{end}</span>" if end else ""}</div>')


def cat_filters(active_cat=None, stock_on=False, count='<b>103</b> productos', open_pop=False):
    label = f'Categoría: {active_cat}' if active_cat else 'Categoría: Todas'
    cls = ' filled' if active_cat else ''
    chips = ''.join(f'<button type="button" class="chip" aria-pressed="{str(c == active_cat).lower()}">{e(c)}</button>' for c in ['Alimento para perro', 'Alimento para gato', 'Accesorios y correas'] if c != active_cat)
    clear = f'<button type="button" class="btn sm">{ic("x", "xs")}Limpiar</button>' if active_cat or stock_on else ''
    return (f'<div class="cat-f"><button type="button" class="chip drop{cls}" aria-haspopup="listbox" aria-expanded="{str(open_pop).lower()}">{ic("grid", "xs")}{e(label)}{ic("chev", "xs")}</button>'
            f'<span role="group" aria-label="Categorías frecuentes" class="row">{chips}</span>'
            f'<button type="button" class="chip" aria-pressed="{str(stock_on).lower()}">{ic("check", "xs") if stock_on else ""}Con existencias</button>{clear}'
            f'<span class="cnt" role="status">{count}</span></div>')


def catalog_a(tiles=None, filters=None, search=None, extra=''):
    tiles = tiles if tiles is not None else TILES
    return (f'<section class="cat" aria-label="Catálogo"><div class="cat-h">{search or search_box()}{filters or cat_filters()}</div>'
            f'<div class="grid">{"".join(tile(t) for t in tiles)}</div>{extra}</section>')


# ── Cart (direction A base) ──
def line_a(i, promo=None, sel=False, focus=False, warn=None, qty_override=None, as_div=False, note=None, unit_override=None):
    name, unit, qty, pet, icon, tone, stock = LINES[i]
    qty = qty_override or qty
    unit = unit_override or unit
    total = unit * qty
    lp = LINE_PROMO.get(i) if promo is None else promo
    meta = [f'<span class="fig">{qty} × {money(unit)}</span>']
    if pet:
        meta.append(f'<span class="ptag pet">{ic("paw")}{pet}</span>')
    if lp:
        meta.append(f'<span class="ptag">{ic("tag")}{lp[0]} −{money(lp[1])}</span>')
    if warn:
        meta.append(f'<span class="ptag warn">{ic("warn")}{warn}</span>')
    if lp:
        tt = f'<s class="fig">{money(total)}</s><b class="fig">{money(total - lp[1])}</b>'
    else:
        tt = f'<b class="fig">{money(total)}</b>'
    cls = 'ln' + (' sel' if sel else '') + (' focus' if focus else '') + (' warn' if warn else '')
    tag = 'div' if as_div else 'button type="button"'
    end = 'div' if as_div else 'button'
    exp = '' if as_div else f' aria-expanded="{str(sel).lower()}"'
    nt = f'<span class="nt">{ic("info", "xs")}{note}</span>' if note else ''
    net = total - lp[1] if lp else total
    return (f'<{tag} class="{cls}"{exp} aria-label="{e(name)}, {qty} por {money(unit)}, total {money(net)}">'
            f'<span class="q fig">{qty}</span><span class="b"><span class="nm">{e(name)}</span><span class="mt">{"".join(meta)}</span>{nt}</span>'
            f'<span class="tt">{tt}</span></{end}>')


def line_expanded_a(i, promo=None):
    name, unit, qty, pet, *_ , stock = LINES[i]
    pets = ''.join(f'<button type="button" class="chip" aria-pressed="{str(p == pet).lower()}">{ic("paw", "xs")}{p}</button>' for p in PETS)
    pets += f'<button type="button" class="chip" aria-pressed="{str(pet is None).lower()}">Sin mascota</button>'
    lp = LINE_PROMO.get(i)
    promo_row = (f'<div class="r"><span class="lbl">Promoción</span><span class="ptag">{ic("tag")}{lp[0]}</span>'
                 f'<span class="xsmall muted fig">−{money(lp[1])} en esta línea</span></div>') if lp else ''
    return (f'<div class="lnx">{line_a(i, sel=True)}<div class="ex" role="group" aria-label="Detalle de {e(name)}">'
            f'<div class="r"><span class="lbl">Cantidad</span><div class="stepper"><button type="button" aria-label="Quitar uno">{ic("minus")}</button>'
            f'<span class="fig" aria-live="polite">{qty}</span><button type="button" aria-label="Agregar uno">{ic("plus")}</button></div>'
            f'<span class="xsmall muted">{stock} disponibles</span></div>'
            f'<div class="r"><span class="lbl">Mascota</span><span class="row" data-single role="group" aria-label="Mascota de la línea">{pets}</span></div>{promo_row}'
            f'<div class="r"><button type="button" class="btn sm">{ic("tag", "xs")}Cambiar precio</button>'
            f'<button type="button" class="btn sm">{ic("note", "xs")}Nota</button>'
            f'<button type="button" class="btn sm danger">{ic("trash", "xs")}Quitar</button></div></div></div>')


def cart_header_a(customer=True, lista='PUBLICO', menu_open=False, pedido=True):
    if customer:
        cust = (f'<button type="button" class="cust" aria-label="Cliente: {CUSTOMER}. Cambiar o quitar"><span class="av">BH</span>'
                f'<span class="t"><b class="ell">{CUSTOMER}</b><span class="ell">Mascotas: Toby y Nala</span></span></button>')
    else:
        cust = (f'<button type="button" class="cust"><span class="av none">{ic("user", "xs")}</span>'
                f'<span class="t"><b>Venta sin cliente</b><span>Asignar cliente</span></span></button>')
    ped = f'<button type="button" class="btn sm">{ic("truck", "xs")}Pedido</button>' if pedido else ''
    return (f'<div class="cart-h">{cust}<button type="button" class="chip drop" aria-haspopup="listbox" aria-label="Lista de precios: {lista}" title="Lista de precios">{lista}{ic("chev", "xs")}</button>'
            f'{ped}<button type="button" class="ibtn" aria-label="Más opciones de la venta" aria-expanded="{str(menu_open).lower()}">{ic("dots", "")}</button></div>')


def sale_menu(top, right):
    return (f'<div class="menu" role="menu" style="top:{top}px;right:{right}px">'
            f'<button class="mi" role="menuitem">{ic("file")}Pasar a cotización…</button>'
            f'<button class="mi" role="menuitem">{ic("percent")}Descuento a toda la venta…</button>'
            f'<button class="mi" role="menuitem">{ic("note")}Nota de la venta</button><hr>'
            f'<button class="mi danger" role="menuitem">{ic("trash")}Vaciar venta…</button></div>')


def disc_items(order=True, lines=True, other=False, order_title=PROMO, order_value='5 %', order_amount=None):
    out = ''
    if lines:
        for i, (t, d) in LINE_PROMO.items():
            out += (f'<div class="disc-item"><b>{t}</b><span class="v fig">−{money(d)}</span>'
                    f'<span class="why">Promoción de producto · {LINES[i][0]}</span></div>')
    if order:
        amt = ORDER_PROMO if order_amount is None else order_amount
        out += (f'<div class="disc-item"><b>{order_title} · {order_value}</b><span class="v fig">−{money(amt)}</span>'
                f'<span class="why">Promoción de la venta</span></div>')
    if other:
        out += ('<div class="disc-item"><b>Otros descuentos</b><span class="v fig" style="color:var(--hf-ink)">−$1.00</span>'
                '<span class="why">No está ligado a una promoción de producto ni de la venta. Si no lo esperabas, avísale a tu gerente.</span></div>')
    return out


def totals_a(promo=True, open_disc=False, phantom=False, disc_id='disc', total=None, subtotal=None, lines_promo=True, label=None, order_amount=None, kbd=True):
    """promo = order promotion present; lines_promo = line promotions present; phantom = unattributedDiscountCents > 0."""
    subtotal = SUBTOTAL if subtotal is None else subtotal
    oa = ORDER_PROMO if order_amount is None else order_amount
    disc = round((oa if promo else 0) + (LINE_PROMOS if lines_promo else 0) + (1 if phantom else 0), 2)
    n = (1 if promo else 0) + (len(LINE_PROMO) if lines_promo else 0)
    rows = f'<div class="tr"><span class="muted">Subtotal · {UNITS} unidades</span><span class="v">{money(subtotal)}</span></div>'
    if disc:
        if label is None:
            label = f'{n} promociones' if n > 1 else (PROMO_SHORT + ' · 5 %' if promo else (LINE_PROMO[1][0] if lines_promo else 'Otros descuentos'))
            if phantom and n:
                label += ' y otros'
        rows += (f'<button type="button" class="disc-btn" data-disclose aria-expanded="{str(open_disc).lower()}" aria-controls="{disc_id}">'
                 f'<span class="l">{ic("gift")}Descuentos · {label}{ic("chev", "xs")}</span><span class="fig">−{money(disc)}</span></button>'
                 f'<div class="disc-list" id="{disc_id}"{"" if open_disc else " hidden"}>{disc_items(order=promo, lines=lines_promo, other=phantom, order_amount=oa)}</div>')
    t = total if total is not None else round(subtotal - disc, 2)
    return (f'<div class="tots">{rows}<div class="paybar"><div class="tot" role="status" aria-live="polite"><span>Total a cobrar</span><b class="fig">{money(t)}</b></div>'
            f'<button type="button" class="btn primary">{ic("wallet")}Cobrar{"<span class=kbd>F8</span>" if kbd else ""}</button></div></div>')


def cart_a(lines_html, header=None, totals=None, extra='', scroll=False):
    return (f'<aside class="cart" aria-label="Venta actual">{header or cart_header_a()}'
            f'<div class="lines{" scroll" if scroll else ""}" role="list" aria-label="Productos de la venta">{lines_html}</div>{totals or totals_a()}{extra}</aside>')


def all_lines_a(promo=False, sel=None, focus=None, expanded=None, start=0):
    out = []
    for i in range(start, len(LINES)):
        if expanded == i:
            out.append(line_expanded_a(i))
        else:
            out.append(line_a(i, sel=(sel == i), focus=(focus == i)))
    return ''.join(out)


def frame(label, sub, inner, cls='f1366', style=''):
    return (f'<div class="frame-wrap"><div class="frame-label"><b>{label}</b><span>{sub}</span></div>'
            f'<div class="frame {cls}" style="{style}">{inner}</div></div>')


def legend(items, one=False):
    lis = ''.join(f'<li><span class="pin">{n}</span><span>{t}</span></li>' for n, t in items)
    return f'<ol class="legend{" one" if one else ""}">{lis}</ol>'


def board_head(title, lead, fixes, rec=False, kicker=''):
    tags = ''.join(f'<span class="tag-fix">{f}</span>' for f in fixes)
    r = f'<span class="tag-rec">{ic("check", "xs")}Recomendada</span>' if rec else ''
    return (f'<header class="board-head"><div class="kick">{r}{kicker}<span class="muted small">Resuelve:</span>{tags}</div>'
            f'<h1>{title}</h1><p class="lead">{lead}</p></header>')


def mini(label, w, h, cols, text):
    cells = ''.join(f'<div class="{c}" style="width:{wd}px">{t}</div>' for c, wd, t in cols)
    return f'<div class="mini"><b class="small" style="color:var(--hf-heading)">{label}</b><div class="scr" style="width:{w}px;height:{h}px">{cells}</div><p class="small">{text}</p></div>'
