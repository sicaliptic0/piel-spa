# Genera /es/ (portada en español) a partir de index.html, y las guías por tratamiento.
# Correr desde piel-spa después de cambiar index.html:  python tools/generar-es.py
import re, json, html, pathlib
R=pathlib.Path(__file__).resolve().parent.parent; U='https://piel-spa.com'
WA='https://wa.me/19295613388?text='
from urllib.parse import quote
def put(p,t): p=R/p; p.parent.mkdir(parents=True,exist_ok=True); p.write_text(t,encoding='utf-8',newline='\n')
def one(s,a,b):
    assert s.count(a)==1,(s.count(a),a[:70]); return s.replace(a,b)

# ---------- guías y muro de tratamientos ----------
G=json.loads((R/'tools/guias-es.json').read_text(encoding='utf-8'))
F=[('p','Cuidado'),('r','Rejuvenecer'),('h','Hidratar')]; F=[f for f in F if any(g['familia']==f[0] for g in G)]
tabs='' if len(F)<2 else '      <div class="g-tabs" role="group" aria-label="Filtrar tratamientos">'+''.join(f'<button type="button" data-g="{k}" aria-pressed="{str(not k).lower()}">{n}</button>' for k,n in [('','Todo')]+F)+'</div>\n'
muro='    <nav class="guides es-only reveal" data-delay="3" aria-label="Guías de tratamientos en español">\n'+tabs+'      <div class="g-wall">\n'+''.join(f'        <a href="/es/{g["slug"]}/" data-g="{g["familia"]}">{g["corto"]}{"<small>Próximamente</small>" if g.get("pronto") else ""}</a>\n' for g in G)+'      </div>\n    </nav>\n'
s=(R/'index.html').read_text(encoding='utf-8')
s,n=re.subn(r'(    <!-- guias:inicio[^\n]*\n).*?(    <!-- guias:fin -->)',lambda m:m[1]+muro+m[2],s,flags=re.S); assert n==1
put('index.html',s)

# ---------- portada ----------
T='Estética en español en Manhattan, Nueva York | Piel Spa'
D='Estética en español en Midtown Manhattan, frente a Penn Station. Faciales, manchas y melasma, acné y rejuvenecimiento con criterio clínico. Te atendemos en español o en inglés.'
s=(R/'index.html').read_text(encoding='utf-8')
s=one(s,'<html lang="en" class="on-hero">','<html lang="es" class="on-hero">')
s=re.sub(r'<title>.*?</title>',f'<title>{T}</title>',s,count=1)
for k,v in {'name="description"':D,'property="og:title"':T,'property="og:description"':D,'name="twitter:title"':T,'name="twitter:description"':D,'property="og:url"':U+'/es/','property="og:locale"':'es_US','property="og:locale:alternate"':'en_US'}.items():
    s,n=re.subn(r'(<meta '+re.escape(k)+r' content=")[^"]*',lambda m:m[1]+v,s); assert n==1,k
s=one(s,'<link rel="canonical" href="https://piel-spa.com/">','<link rel="canonical" href="https://piel-spa.com/es/">')
# el texto ya va en español dentro del HTML, sin esperar al script
s=re.sub(r'(<(\w+)\b[^>]*\bdata-es="([^"]*)"[^>]*>)[^<]*(?=</\2>)',lambda m:m[1]+m[3],s)
# rutas desde la raíz
s=re.sub(r'(["\'`])(images/|agendar\.html|privacidad\.html|admin-login\.html|dashboard\.html|intake\.html)',r'\1/\2',s)
put('es/index.html',s)

# ---------- guías ----------
e=html.escape
def ld(o): return '<script type="application/ld+json">'+json.dumps(o,ensure_ascii=False).replace('</','<\\/')+'</script>'
for g in G:
    url=f"{U}/es/{g['slug']}/"; wa=WA+quote(g['wa']); book='/agendar.html'+(f"?c={g['c']}" if g.get('c') else '')
    pronto=g.get('pronto'); cta1=f'<a class="btn" href="{wa}" target="_blank" rel="noopener">Avísame por WhatsApp</a>' if pronto else f'<a class="btn" href="{book}">{e(g.get("cta","Agendar evaluación"))}</a><a class="link" href="{wa}" target="_blank" rel="noopener">Preguntar por WhatsApp</a>'
    data=[{"@context":"https://schema.org","@type":"BreadcrumbList","itemListElement":[{"@type":"ListItem","position":1,"name":"Piel Spa","item":U+"/es/"},{"@type":"ListItem","position":2,"name":g['nombre'],"item":url}]},
      {"@context":"https://schema.org","@type":"Service","name":g['nombre'],"description":g['desc'],"url":url,"areaServed":"New York, NY","provider":{"@type":"HealthAndBeautyBusiness","name":"Piel Spa","url":U+"/","telephone":"+1-929-561-3388","image":U+"/images/og-image.png","knowsLanguage":["es","en"],"address":{"@type":"PostalAddress","streetAddress":"481 8th Ave (The New Yorker Hotel)","addressLocality":"New York","addressRegion":"NY","postalCode":"10001","addressCountry":"US"}}},
      {"@context":"https://schema.org","@type":"FAQPage","mainEntity":[{"@type":"Question","name":q,"acceptedAnswer":{"@type":"Answer","text":a}} for q,a in g['faq']]}]
    facts=''.join(f'<div><dt>{e(a)}</dt><dd>{e(b)}</dd></div>' for a,b in g['datos'])
    ops=''.join(f'<li><h3>{e(a)}</h3><p>{e(b)}</p></li>' for a,b in g['opciones'])
    seg=''.join(f'<p>{e(x)}</p>' for x in g['seguridad'])
    faq=''.join(f'<details name="faq"><summary>{e(q)}<span aria-hidden="true">+</span></summary><p>{e(a)}</p></details>' for q,a in g['faq'])
    rel=''.join(f'<a href="/es/{o["slug"]}/">{e(o["corto"])}</a>' for o in G if o is not g)
    put(f"es/{g['slug']}/index.html",f'''<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
<title>{e(g['title'])}</title>
<meta name="description" content="{e(g['desc'])}">
<link rel="canonical" href="{url}">
<meta name="theme-color" content="#FBF9F8">
<link rel="icon" type="image/png" sizes="192x192" href="/images/icon-192.png">
<link rel="apple-touch-icon" href="/images/icon-180.png">
<meta property="og:type" content="article">
<meta property="og:url" content="{url}">
<meta property="og:title" content="{e(g['title'])}">
<meta property="og:description" content="{e(g['desc'])}">
<meta property="og:image" content="{U}/images/og-image.png">
<meta property="og:locale" content="es_US">
{chr(10).join(map(ld,data))}
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,400;0,500;0,600;1,400;1,500&family=Outfit:wght@300;400;500;600&family=Montserrat:wght@600&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/es/guia.css">
</head>
<body>
<header class="top"><div class="w">
  <a class="brand" href="/es/" aria-label="Piel Spa, inicio"><b>Piel</b><i>spa</i></a>
  <nav aria-label="Principal"><a href="/es/#roots">Tratamientos</a><a href="/es/#results">Resultados</a><a href="/es/#location">Ubicación</a></nav>
  <a class="btn sm" href="{book}">Agendar cita</a>
</div></header>
<main>
<section class="hero"><div class="w">
  <p class="crumb"><a href="/es/">Piel Spa</a> / {e(g['corto'])}</p>
  <h1>{e(g['h1'][0])} <em>{e(g['h1'][1])}</em></h1>
  <p class="lead">{e(g['lead'])}</p>
  <div class="act">{cta1}</div>
</div></section>
<section class="w"><dl class="facts">{facts}</dl></section>
<section class="w two"><h2>{e(g['opT'])}</h2><ul class="ops">{ops}</ul></section>
<section class="band"><div class="w two"><h2>Lo que debes saber antes</h2><div class="txt">{seg}</div></div></section>
<section class="w two"><h2>Preguntas frecuentes</h2><div class="faq">{faq}</div></section>
<section class="end"><div class="w">
  <h2>Tu piel, <em>en tu idioma</em></h2>
  <p>Somos latinos y te atendemos en español, sin prisa y sin presión. Si prefieres inglés, también.</p>
  <div class="act"><a class="btn light" href="{book}">Agendar cita</a><a class="link" href="{wa}" target="_blank" rel="noopener">WhatsApp +1 (929) 561-3388</a></div>
  <address>The New Yorker Hotel, 481 8th Ave, New York, NY 10001, frente a Penn Station</address>
  <nav class="rel" aria-label="Otras guías">{rel}</nav>
  <small>{e(g.get('nota','')) } Información general; no sustituye una evaluación personal. Los resultados varían con cada persona. <a href="/privacidad.html">Política de Privacidad</a> · <a href="/" hreflang="en" lang="en" onclick="try{{localStorage.setItem('preferredLang','en')}}catch(_){{}}">English</a></small>
</div></section>
</main>
</body>
</html>
''')

# ---------- sitemap ----------
alt=f'<xhtml:link rel="alternate" hreflang="en" href="{U}/"/><xhtml:link rel="alternate" hreflang="es" href="{U}/es/"/><xhtml:link rel="alternate" hreflang="x-default" href="{U}/"/>'
urls=[f'<url><loc>{U}/</loc>{alt}</url>',f'<url><loc>{U}/es/</loc>{alt}</url>']+[f"<url><loc>{U}/es/{g['slug']}/</loc></url>" for g in G]+[f'<url><loc>{U}/{p}</loc></url>' for p in('agendar.html','links/','privacidad.html')]
put('sitemap.xml','<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n  '+'\n  '.join(urls)+'\n</urlset>\n')
print('listo:',len(G),'guías')
