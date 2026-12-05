"""Shared data and mock components for design/global-search (static HTML at build time).

Data rules (backend facts, owner thread 2026-12-04):
- Sale folios look like «A-202612-000123». Quotations have NO folio: shown as customer + date + total.
- «Pedidos» = sales with a delivery method (Paquetería / Reparto propio / Recoger en tienda); scope `orders`. Scope `sales` = the rest.
- Customer phones are masked without the phone permission («55 **** 5678»).
- Products: name/SKU/barcode on product and variants (POS-sellable only), PUBLICO price and stock.
- Endpoint (proposed): GET /search?q=&scopes=&limit<=10 -> groups[{scope,total (capped «99+»),hasMore,items[{id,title,subtitle,meta}]}] + exact{scope,id}.
"""
import re
from html import escape as e


def ic(name, cls='sm'):
    return f'<svg class="icon {cls}" aria-hidden="true"><use href="#i-{name}"/></svg>'


def money(x):
    return ('−' if x < 0 else '') + f"${abs(x):,.2f}"


def pin(n, top, left):
    return f'<span class="pin" style="top:{top}px;left:{left}px" aria-hidden="true">{n}</span>'


def hl(text):
    """[[x]] -> <mark>x</mark> (match highlight); everything else escaped."""
    parts = re.split(r'(\[\[.*?\]\])', text)
    out = ''
    for p in parts:
        if p.startswith('[[') and p.endswith(']]'):
            out += f'<mark>{e(p[2:-2])}</mark>'
        else:
            out += e(p)
    return out


def plain(text):
    return text.replace('[[', '').replace(']]', '')


def kbd(*keys):
    return ''.join(f'<kbd class="kbd">{k}</kbd>' for k in keys)


# ───────────────────────── Board chrome ─────────────────────────
def frame(label, sub, inner, cls='f1366', theme='light', style=''):
    th = 'Claro' if theme == 'light' else 'Oscuro'
    return (f'<div class="frame-wrap"><div class="frame-label"><b>{label}</b><span class="badge nodot">{th}</span><span>{sub}</span></div>'
            f'<div class="frame {cls} {theme}" style="{style}">{inner}</div></div>')


def legend(items, one=False):
    lis = ''.join(f'<li><span class="pin">{n}</span><span>{t}</span></li>' for n, t in items)
    return f'<ol class="legend{" one" if one else ""}">{lis}</ol>'


def board_head(title, lead, fixes, rec=False, kicker=''):
    tags = ''.join(f'<span class="tag-fix">{f}</span>' for f in fixes)
    r = f'<span class="tag-rec">{ic("check", "xs")}Recomendada</span>' if rec else ''
    return (f'<header class="board-head"><div class="kick">{r}{kicker}<span class="muted small">Resuelve:</span>{tags}</div>'
            f'<h1>{title}</h1><p class="lead">{lead}</p></header>')


def ncards(cards, n=3):
    cls = 'cards3' if n == 3 else 'cards2'
    out = ''
    for title, body in cards:
        if isinstance(body, list):
            body = '<ul>' + ''.join(f'<li>{b}</li>' for b in body) + '</ul>'
        else:
            body = f'<p>{body}</p>'
        out += f'<div class="ncard"><h3>{title}</h3>{body}</div>'
    return f'<div class="{cls}">{out}</div>'


# ───────────────────────── App shell (DashboardLayout) ─────────────────────────
NAV_POS = [('sale', 'Ventas'), ('package-open', 'Pedidos'), ('rotate', 'Reembolsos pendientes'), ('package', 'Productos'),
           ('users', 'Clientes'), ('banknote', 'Caja'), ('tag', 'Promociones'), ('file', 'Cotizaciones'), ('truck', 'Rutas de entrega')]


def sidebar(current='Ventas'):
    items = ''.join(f'<a href="#" class="sb-i"{" aria-current=page" if t == current else ""}>{ic(i)}<span>{t}</span></a>' for i, t in NAV_POS)
    groups = ''.join(f'<a href="#" class="sb-g">{ic(i)}<span>{t}</span>{ic("chev-r", "xs")}</a>' for i, t in
                     [('bot', 'Chatbot'), ('package-plus' if False else 'boxes', 'Compras'), ('users', 'RR.HH.'), ('shield', 'Admin'), ('settings', 'Sistema')])
    return (f'<nav class="sb" aria-label="Navegación principal"><div class="sb-brand"><span class="sb-logo">{ic("paw")}</span><b>HounFe</b></div>'
            f'<div class="sb-tenant"><span class="tile">S</span><span class="grow"><b class="ell">Sucursal Centro</b><small>centro</small></span>{ic("chevrons-ud", "xs")}</div>'
            f'<div class="sb-search">{ic("search")}<span class="grow">Buscar...</span>{kbd("Ctrl", "K")}</div>'
            f'<div class="sb-nav"><a href="#" class="sb-g">{ic("chart")}<span>Resumen</span></a><a href="#" class="sb-g open">{ic("sale")}<span>POS</span>{ic("chev", "xs")}</a>{items}{groups}</div></nav>')


def topbar_shell(crumb=('POS', 'Ventas')):
    c = ' <span class="muted">/</span> '.join(f'<span{" class=cur" if k == len(crumb) - 1 else ""}>{x}</span>' for k, x in enumerate(crumb))
    return (f'<header class="tb"><button type="button" class="ibtn sm" aria-label="Contraer menú">{ic("panel")}</button><nav class="crumb" aria-label="breadcrumb">{c}</nav>'
            f'<span class="grow"></span><button type="button" class="ibtn sm" aria-label="Buscar">{ic("search")}</button>'
            f'<button type="button" class="ibtn sm" aria-label="Notificaciones">{ic("bell")}</button><span class="tb-av">PG</span></header>')


SALES_ROWS = [('A-202612-000123', 'Bruno Hernández', 'Pagada', 'success', '4 dic, 12:10', 1867.70, 'Mostrador'),
              ('A-202612-000122', 'Venta sin cliente', 'Pagada', 'success', '4 dic, 11:58', 312.00, 'Mostrador'),
              ('A-202612-000121', 'Ana Crotte Ruiz', 'Por entregar', 'warning', '4 dic, 11:42', 1438.00, 'Paquetería'),
              ('A-202612-000120', 'Mariana López', 'Pagada', 'success', '4 dic, 11:20', 689.00, 'Recoger en tienda'),
              ('A-202612-000119', 'Rocío Medina Treviño', 'Saldo pendiente', 'warning', '4 dic, 10:55', 2140.50, 'Reparto propio'),
              ('A-202612-000118', 'Venta sin cliente', 'Pagada', 'success', '4 dic, 10:31', 178.00, 'Mostrador'),
              ('A-202612-000117', 'Jorge Salinas', 'Cancelada', 'danger', '4 dic, 10:02', 459.00, 'Mostrador'),
              ('A-202612-000116', 'Lucía Fernández', 'Pagada', 'success', '3 dic, 19:44', 945.00, 'Mostrador'),
              ('A-202612-000115', 'Bruno Hernández', 'Pagada', 'success', '3 dic, 18:12', 1249.00, 'Mostrador'),
              ('A-202612-000114', 'Venta sin cliente', 'Pagada', 'success', '3 dic, 17:30', 89.00, 'Mostrador')]


def page_ventas():
    rows = ''.join(f'<tr><td><b>{f}</b><br><span class="muted xsmall">{c}</span></td><td><span class="badge {t}">{s}</span></td><td class="muted">{d}</td>'
                   f'<td class="muted">{m}</td><td class="num"><b class="fig">{money(x)}</b></td></tr>' for f, c, s, t, d, x, m in SALES_ROWS)
    return (f'<div class="pg"><div class="pg-h"><h2>Ventas</h2><p class="muted small">Historial de la sucursal</p></div>'
            f'<div class="views"><span class="on">Todas</span><span>Cobranza</span><span>Entregas</span></div>'
            f'<div class="surf"><div class="tbar"><div class="fake-in">{ic("search")}Buscar por folio o cliente</div><span class="chip drop">Estado · Todas{ic("chev", "xs")}</span><span class="grow"></span><span class="btn sm primary">{ic("plus", "xs")}Nueva venta</span></div>'
            f'<table class="ttab"><thead><tr><th>Folio</th><th>Estado</th><th>Fecha</th><th>Entrega</th><th class="num">Total</th></tr></thead><tbody>{rows}</tbody></table></div></div>')


CUSTOMER_ROWS = [('Bruno Hernández', '55 1234 5678', 'Max', 14), ('Ana Crotte Ruiz', '55 8812 4410', 'Lola', 6), ('Mariana López', '33 1908 7765', 'Croqueta', 9),
                 ('Rocío Medina Treviño', '81 2204 5512', 'Pelusa y Canela', 22), ('Jorge Salinas', '55 6671 0932', 'Rocky', 3), ('Lucía Fernández', '55 4410 2287', 'Michi', 11),
                 ('Carlos Ibarra', '55 9001 3344', 'Bombón', 5), ('Sofía Ramírez', '55 7812 6600', 'Thor', 8)]


def page_clientes():
    rows = ''.join(f'<tr><td><b>{n}</b></td><td class="muted fig">{p}</td><td class="muted">{pet}</td><td class="num fig">{c}</td></tr>' for n, p, pet, c in CUSTOMER_ROWS)
    return (f'<div class="pg"><div class="pg-h"><h2>Clientes</h2><p class="muted small">Clientes registrados en la sucursal</p></div>'
            f'<div class="surf"><div class="tbar"><div class="fake-in">{ic("search")}Buscar por nombre, teléfono o mascota</div><span class="grow"></span><span class="btn sm primary">{ic("user-plus", "xs")}Nuevo cliente</span></div>'
            f'<table class="ttab"><thead><tr><th>Cliente</th><th>Teléfono</th><th>Mascotas</th><th class="num">Compras</th></tr></thead><tbody>{rows}</tbody></table></div></div>')


def shell(content, current='Ventas', crumb=('POS', 'Ventas'), overlay=''):
    return f'<div class="app">{sidebar(current)}<div class="main">{topbar_shell(crumb)}<div class="content">{content}</div></div>{overlay}</div>'


# ───────────────────────── POS sale screen (rail 76 + tabs + catalog + cart) ─────────────────────────
TILES = [('Pro Plan', 'Alimento Premium para Perro Adulto 15 kg', 1249, '66 disponibles', 'bone', 't2'),
         ('Pet Snacks', 'Premios de Entrenamiento Mini Hígado 200 g', 89, '30 disponibles', 'bone', 't5'),
         ('Ever Clean', 'Arena aglutinante para gato 9 kg', 459, '16 disponibles', 'cat', 't4'),
         ('Frontline', 'Antipulgas y Garrapatas para Perro Mediano', 389, '33 disponibles', 'shield', 't3'),
         ('Tetra', 'Alimento para Peces Tropicales 100 g', 89, '21 disponibles', 'fish', 't1'),
         ('Kong', 'Pelota de hule resistente M', 69, '18 disponibles', 'ball', 't2'),
         ('Sin marca', 'Plato de acero inoxidable antiderrapante M', 119, '24 disponibles', 'bowl', 't4'),
         ('Whiskas', 'Lata alimento húmedo para gato 156 g', 46, '48 disponibles', 'cat', 't5')]
CART = [('Alimento Premium para Perro Adulto 15 kg', 1, 1249), ('Premios de Entrenamiento Mini Hígado 200 g', 2, 89),
        ('Plato de acero inoxidable antiderrapante M', 1, 119), ('Pelota de hule resistente M', 1, 69), ('Snack dental para perro 7 piezas', 1, 58)]
CART_TOTAL = sum(q * u for _, q, u in CART)  # 1673.00


def pos_rail():
    items = [('sale', True), ('package-open', False), ('package', False), ('users', False), ('banknote', False), ('file', False), ('settings', False)]
    links = ''.join(f'<a href="#" aria-label="m"{" aria-current=page" if on else ""}>{ic(i, "")}</a>' for i, on in items)
    return f'<nav class="rail" aria-label="Navegación principal (contraída en POS)"><span class="logo" aria-hidden="true">{ic("paw", "")}</span>{links}<span class="sp"></span><span class="av">PG</span></nav>'


def pos_screen(customer=None):
    tab1 = customer or 'Venta 1'
    tabs = (f'<div class="stab on"><span class="lbl">{tab1} <span class="n">6</span></span></div><div class="stab"><span class="lbl">Venta 2 <span class="n">2</span></span></div>'
            f'<span class="ibtn sm">{ic("plus")}</span>')
    tiles = ''.join(f'<article class="tile"><div class="img {t}">{ic(i, "")}</div><div class="bd"><span class="br">{b}</span><h4 class="nm">{n}</h4>'
                    f'<div class="pr"><b class="fig">{money(p)}</b><span class="st">{s}</span></div></div><div class="ft"><span class="btn sm block">{ic("plus", "xs")}Agregar</span></div></article>' for b, n, p, s, i, t in TILES)
    lines = ''.join(f'<div class="ln"><span class="q fig">{q}</span><span class="b"><span class="nm">{n}</span><span class="mt fig">{q} × {money(u)}</span></span><span class="tt"><b class="fig">{money(q * u)}</b></span></div>' for n, q, u in CART)
    if customer:
        cust = f'<div class="cust"><span class="av">BH</span><span class="t"><b>{customer}</b><span>Mascota: Max</span></span></div>'
    else:
        cust = f'<div class="cust"><span class="av none">{ic("user", "xs")}</span><span class="t"><b>Venta sin cliente</b><span>Asignar cliente</span></span></div>'
    cart = (f'<aside class="cart"><div class="cart-h">{cust}<span class="chip drop">PUBLICO{ic("chev", "xs")}</span><span class="btn sm">{ic("truck", "xs")}Pedido</span><span class="ibtn">{ic("dots", "")}</span></div>'
            f'<div class="lines">{lines}</div><div class="tots"><div class="tr"><span class="muted">Subtotal · 6 unidades</span><span class="v fig">{money(CART_TOTAL)}</span></div>'
            f'<div class="paybar"><div class="tot"><span>Total a cobrar</span><b class="fig">{money(CART_TOTAL)}</b></div><span class="btn primary">{ic("wallet")}Cobrar<span class="kbd">F8</span></span></div></div></aside>')
    cat = (f'<section class="cat"><div class="cat-h"><div class="fake-in">{ic("search")}Busca por nombre, SKU o código de barras</div>'
           f'<div class="cat-f"><span class="chip drop">{ic("grid", "xs")}Categoría: Todas{ic("chev", "xs")}</span><span class="chip">Alimento para perro</span><span class="chip">Alimento para gato</span><span class="chip">Con existencias</span><span class="cnt"><b>103</b> productos</span></div></div>'
           f'<div class="grid">{tiles}</div></section>')
    return f'<div class="app">{pos_rail()}<div class="main"><header class="topbar"><div class="stabs">{tabs}</div><div class="top-r"><span class="ibtn sm">{ic("search")}</span><span class="ibtn sm">{ic("bell")}</span></div></header><div class="work">{cat}{cart}</div></div>'


def pos(customer=None, overlay=''):
    return pos_screen(customer) + overlay + '</div>'


# ───────────────────────── Palette pieces ─────────────────────────
def gs_input(query='', token=None, placeholder='Busca productos, clientes, ventas, páginas o acciones', end=None, aid='gs-opt-1', lid='gs-list', count=None):
    tok = f'<span class="gs-token">{ic(token[0], "xs")}{token[1]}<button type="button" aria-label="Quitar filtro {token[1]}">{ic("x", "xs")}</button></span>' if token else ''
    val = f'<span class="gs-val">{e(query)}<span class="caret" aria-hidden="true"></span></span>' if query else f'<span class="gs-ph">{placeholder}<span class="caret" aria-hidden="true"></span></span>'
    end = end if end is not None else kbd('Esc')
    live = f'<span class="sr" role="status" aria-live="polite">{count}</span>' if count else ''
    return (f'<div class="gs-in" role="combobox" aria-expanded="true" aria-haspopup="listbox" aria-controls="{lid}" aria-activedescendant="{aid}">'
            f'{ic("search", "")}{tok}{val}<span class="gs-end">{end}</span>{live}</div>')


def scope_chips(items, active='Todo', cls='', label='Filtrar resultados'):
    out = ''
    for name, n in items:
        on = name == active
        cnt = f'<span class="n">{n}</span>' if n is not None else ''
        out += f'<button type="button" class="chip gs-chip" aria-pressed="{str(on).lower()}">{name}{cnt}</button>'
    return f'<div class="gs-scope {cls}" role="group" aria-label="{label}">{out}</div>'


def group(label, rows, more=None, gid=''):
    m = f'<button type="button" class="gs-more">{more}{ic("chev-r", "xs")}</button>' if more else ''
    return (f'<div class="gs-grp" role="group" aria-labelledby="g-{gid}"><div class="gs-gh"><span id="g-{gid}">{label}</span>{m}</div>{"".join(rows)}</div>')


def row(icon, title, ctx, meta='', action='', on=False, oid='', shortcut='', tone='', extra_cls='', lead=None):
    sel = ' on' if on else ''
    ctx = re.sub(r'\[\[(.*?)\]\]', r'<mark>\1</mark>', ctx)
    title = re.sub(r'\[\[(.*?)\]\]', r'<mark>\1</mark>', title)
    s = f'<span class="gs-sc">{shortcut}</span>' if shortcut else ''
    ld = lead if lead is not None else f'<span class="gs-ic {tone}">{ic(icon)}</span>'
    m = f'<span class="gs-meta">{meta}</span>' if meta else ''
    a = f'<span class="gs-act">{action}</span>' if action else ''
    return (f'<div class="gs-r{sel} {extra_cls}" role="option" id="{oid}" aria-selected="{str(on).lower()}">{ld}'
            f'<span class="gs-t"><span class="gs-ti">{title}</span><span class="gs-cx">{ctx}</span></span>{m}{s}{a}</div>')


def stock(n, low=5):
    if n == 0:
        return '<span class="gs-st out">Sin existencias</span>'
    if n <= low:
        return f'<span class="gs-st low">Solo {n} disponibles</span>'
    return f'<span class="gs-st">{n} disponibles</span>'


def price_meta(p, n):
    return f'<b class="fig">{money(p)}</b>{stock(n)}'


def add_btn(on, name, ctx='sale'):
    if ctx != 'sale':
        return ''
    if on:
        return f'<button type="button" class="btn sm primary" aria-label="Agregar {e(name)} a la venta" aria-keyshortcuts="Control+Enter">{ic("plus", "xs")}Agregar<span class="kbd">Ctrl ↵</span></button>'
    return f'<button type="button" class="ibtn sm out" aria-label="Agregar {e(name)} a la venta" title="Agregar a la venta">{ic("plus")}</button>'


def footer(hints, right=''):
    h = ''.join(f'<span>{k}<span>{t}</span></span>' for k, t in hints)
    return f'<div class="gs-ft">{h}<span class="grow"></span>{right}</div>'


DEFAULT_HINTS = [(kbd('↑', '↓'), 'Navegar'), (kbd('↵'), 'Abrir'), (kbd('Ctrl', '↵'), 'Agregar a la venta'), (kbd('Tab'), 'Filtrar'), (kbd('Esc'), 'Cerrar')]


def palette(inner, top=64, left=343, width=680, height=None, label='Buscar en HounFe', cls=''):
    h = f'height:{height}px;' if height else ''
    return (f'<div class="scrim"></div><div class="gs {cls}" role="dialog" aria-modal="true" aria-label="{label}" style="top:{top}px;left:{left}px;width:{width}px;{h}">{inner}</div>')


def palette_box(inner, width=672, height=None, cls=''):
    """Palette only (states board), no frame/scrim."""
    h = f'height:{height}px;' if height else ''
    return f'<div class="gs static {cls}" role="dialog" aria-label="Buscar en HounFe" style="width:{width}px;{h}">{inner}</div>'


# ───────────────────────── Demo results for «cro» ─────────────────────────
# Products: (title with [[match]], ctx, price PUBLICO, stock, icon, matched_on)
P_CRO = [
    ('[[Cro]]quetas Pro Plan Cachorro Raza Mediana 3 kg', 'Pro Plan · SKU PP-CAC-3M · Alimento para perro', 689, 18, 'bone'),
    ('Alimento Premium para Perro Adulto 15 kg', 'Pro Plan · coincide con «[[cro]]quetas» (etiqueta)', 1249, 66, 'bone'),
    ('[[Cro]]quetas Hill\'s Gato Esterilizado 2 kg', "Hill's · SKU HL-GE-2 · Alimento para gato", 389, 0, 'cat'),
    ('Mi[[cro]]chip de identificación con registro', 'Servicio · SKU SRV-MCH', 450, None, 'flask'),
]
C_CRO = [
    ('Ana [[Cro]]tte Ruiz', '55 8812 4410', 'Lola', '6 compras · última hoy'),
    ('Mariana López', '33 1908 7765', '[[Cro]]queta', '9 compras · última 28 nov'),
]
