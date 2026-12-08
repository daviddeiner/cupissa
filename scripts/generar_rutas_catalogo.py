"""Genera rutas públicas a partir de las clasificaciones reales de productos."""
import csv
import html
import json
import re
import unicodedata
from pathlib import Path
from xml.etree import ElementTree as ET

RESERVED = set('catalogo producto perfil checkout portal-pagos credito-cupissa terminos-credito politicas-anticipos tratamiento-datos terminos-y-condiciones politica-de-datos-personales politica-de-compras-y-garantias politica-y-condiciones-de-alquileres pago-resultado offline assets shared scripts temporada mundo promociones'.split())
MARKER = '<!-- CUPISSA_RUTA_GENERADA -->'
DOMAIN = 'https://cupissa.com'

def slug(value):
    normalized = unicodedata.normalize('NFD', str(value or ''))
    return re.sub(r'[^a-z0-9]+', '-', ''.join(c for c in normalized if not unicodedata.combining(c)).lower()).strip('-')[:150]

def values(product, plural, singular):
    raw = product.get(plural)
    if not isinstance(raw, list) or not raw:
        raw = [product.get(singular)]
    return {slug(v): str(v).strip() for v in raw if slug(v) and slug(v) not in ('todos', 'todas')}

def routes_from_products(products):
    routes = {'/promociones': ['Promociones']}
    for p in products:
        worlds = values(p, 'mundos', 'mundo')
        cats = values(p, 'categorias', 'categoria')
        subs = values(p, 'subcategorias', 'subcategoria')
        seasons = values(p, 'temporadas', 'temporada')
        hierarchies = {}
        for w, wn in worlds.items():
            base = ('/mundo/' if w in RESERVED else '/') + w
            hierarchies[base] = [wn]
            for c, cn in cats.items():
                hierarchies[base+'/'+c] = [wn, cn]
                if c != 'temporada':
                    for sub, sn in subs.items():
                        hierarchies[base+'/'+c+'/'+sub] = [wn, cn, sn]
        routes.update(hierarchies)
        for t, tn in seasons.items():
            routes['/temporada/'+t] = [tn]
            for path, labels in hierarchies.items():
                routes[path+'/temporada/'+t] = labels+[tn]
    return routes

def generate_routes(root, products):
    root = Path(root)
    routes = routes_from_products(products)
    template = (root/'catalogo/index.html').read_text(encoding='utf-8')
    manifest = root/'catalogo/rutas-generadas.json'
    previous = json.loads(manifest.read_text(encoding='utf-8')) if manifest.exists() else []
    saved = []
    for route, labels in sorted(routes.items()):
        page = root / route.strip('/') / 'index.html'
        if page.exists() and MARKER not in page.read_text(encoding='utf-8'):
            continue
        title = html.escape(' · '.join(labels)+' | Cupissa')
        url = DOMAIN+route
        content = template.replace('<!DOCTYPE html>', '<!DOCTYPE html>\n'+MARKER, 1)
        content = re.sub(r'<title>.*?</title>', lambda _: '<title>'+title+'</title>', content, count=1)
        content = re.sub(r'<link rel="canonical" href="[^"]+"', lambda _: '<link rel="canonical" href="'+url+'"', content, count=1)
        page.parent.mkdir(parents=True, exist_ok=True)
        if not page.exists() or page.read_text(encoding='utf-8') != content:
            page.write_text(content, encoding='utf-8')
        saved.append(route)
    for route in set(previous)-set(saved):
        if not re.fullmatch(r'/(?:[a-z0-9-]+/)*[a-z0-9-]+', route):
            continue
        page = root / route.strip('/') / 'index.html'
        if page.exists() and MARKER in page.read_text(encoding='utf-8'):
            page.unlink()
            parent = page.parent
            while parent != root:
                try: parent.rmdir()
                except OSError: break
                parent = parent.parent
    manifest.write_text(json.dumps(saved, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')
    return saved

def seed_from_feed(root):
    with (root/'pinterest-feed.csv').open(encoding='utf-8', newline='') as f:
        products = []
        for row in csv.DictReader(f):
            parts = row.get('product_type','').split(' > ')
            products.append(dict(zip(('mundo','categoria','subcategoria'), parts)))
    routes = generate_routes(root, products)
    ns = '{http://www.sitemaps.org/schemas/sitemap/0.9}'
    ET.register_namespace('', ns[1:-1])
    ET.register_namespace('image','http://www.google.com/schemas/sitemap-image/1.1')
    for name in ('sitemap.xml','sitemaps.xml'):
        tree = ET.parse(root/name)
        existing = {node.text for node in tree.findall('.//'+ns+'loc')}
        for route in routes:
            if DOMAIN+route not in existing:
                ET.SubElement(ET.SubElement(tree.getroot(),ns+'url'),ns+'loc').text = DOMAIN+route
        ET.indent(tree,space='  ')
        tree.write(root/name,encoding='utf-8',xml_declaration=True)
    print(f'Rutas iniciales: {len(routes)}')

if __name__ == '__main__':
    seed_from_feed(Path(__file__).resolve().parents[1])
