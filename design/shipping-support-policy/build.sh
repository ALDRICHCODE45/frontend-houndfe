#!/bin/sh
# Assembles each self-contained artboard (canvas serves only .html; CSS, SVG and JS inline):
#   shared.css + sprite + _src/NN-name.html (with <!--SIDE:key--> expanded from _src/side.html) + core.js
# shared.css starts as a copy of design/pos-orders-shipping/shared.css; additions are at its end.
# Usage: sh build.sh
cd "$(dirname "$0")" || exit 1
exec python3 -I - <<'PY'
import glob, os, re
css = open('shared.css').read()
sprite = open('_src/sprite.html').read()
core = open('_src/core.js').read()
side = open('_src/side.html').read()
def expand_side(m):
    key = m.group(1)
    return side.replace(f'data-k="{key}"', f'data-k="{key}" aria-current="page"')
for src in sorted(glob.glob('_src/0*.html')):
    name = os.path.basename(src)
    body = open(src).read()
    t = re.search(r'<!-- title: (.*?) -->', body)
    body = re.sub(r'<!--SIDE:([a-z-]+)-->', expand_side, body)
    html = ('<!doctype html>\n<html lang="es-MX">\n<head>\n<meta charset="utf-8">\n'
            '<meta name="viewport" content="width=1440">\n'
            f'<title>HoundFe · Apoyo de envío · {t.group(1) if t else name}</title>\n<style>\n{css}</style>\n</head>\n<body>\n'
            f'{sprite}{body}<script>\n(() => {{\n{core}\n}})();\n</script>\n</body>\n</html>\n')
    open(name, 'w').write(html)
    print(name, len(html.encode()), 'bytes')
PY
