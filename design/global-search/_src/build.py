"""Assembles each self-contained artboard: shared.css + palette.css + sprite + body (a_*.py) + core.js."""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
OUT = os.path.dirname(HERE)

import a_directions  # noqa: E402
import a_focused  # noqa: E402

css = open(os.path.join(HERE, 'shared.css')).read() + open(os.path.join(HERE, 'palette.css')).read()
sprite = open(os.path.join(HERE, 'sprite.html')).read()
core = open(os.path.join(HERE, 'core.js')).read()

boards = [a_directions.a01, a_directions.a02, a_directions.a03, a_focused.a04, a_focused.a05, a_focused.a06]
only = sys.argv[1:]
for fn in boards:
    name, title, body = fn()
    if only and not any(name.startswith(o) for o in only):
        continue
    html = ('<!doctype html>\n<html lang="es-MX">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=1446">\n'
            f'<title>HounFe · Buscador general · {title}</title>\n<style>\n{css}</style>\n</head>\n<body>\n{sprite}'
            f'<main class="board">\n{body}\n</main>\n<script>\n(() => {{\n{core}\n}})();\n</script>\n</body>\n</html>\n')
    with open(os.path.join(OUT, name), 'w') as fh:
        fh.write(html)
    print(name, len(html.encode()), 'bytes')
