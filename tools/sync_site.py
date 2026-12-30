import re,shutil,datetime,os
P=os.environ.get('SRC','/home/claude/prog/');F=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))+'/'
for n in ['programme.js','programme.css','theme.css','catalog.js']:
    shutil.copy(P+n,F+n)
s=open(P+'index.html',encoding='utf-8').read()
s=re.sub(r'<meta name="claude:search"[^>]*>\n?','',s)
s=s.replace('<script src="https://cdnjs.cloudflare.com/ajax/libs/Sortable','<script src="shim.js"></script>\n<script src="https://cdnjs.cloudflare.com/ajax/libs/Sortable',1)
s=s.replace('<meta name="viewport"','<meta name="apple-mobile-web-app-capable" content="yes">\n<meta name="apple-mobile-web-app-title" content="Ciné">\n<meta name="theme-color" content="#000000">\n<link rel="apple-touch-icon" href="icon.png">\n<link rel="icon" href="icon.png">\n<meta name="viewport"',1)
v=datetime.datetime.now().strftime('%Y%m%d%H%M')
s=re.sub(r'(src|href)="(catalog|programme|shim|theme)\.(js|css)"',r'\1="\2.\3?v='+v+'"',s)
for slug in ['programmation','catalogue','tierlist','top']:
    t=s.replace('<body>','<body data-page="%s">'%slug,1)
    t=re.sub(r'(src|href)="((?:catalog|programme|shim|theme)\.(?:js|css)\?v=\d+|icon\.png)"',r'\1="../\2"',t)
    os.makedirs(F+slug,exist_ok=True)
    open(F+slug+'/index.html','w',encoding='utf-8').write(t)
open(F+'index.html','w',encoding='utf-8').write('''<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><title>Ciné</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="refresh" content="0;url=programmation/">
<link rel="icon" href="icon.png"><meta name="theme-color" content="#000000">
<script>location.replace('programmation/')</script></head>
<body style="background:#000;color:#fff;font-family:system-ui"><a href="programmation/" style="color:#fff">Ciné</a></body></html>
''')
for old in ['ce-soir','calendrier']:   # anciennes adresses : redirection
    os.makedirs(F+old,exist_ok=True)
    open(F+old+'/index.html','w',encoding='utf-8').write('<!doctype html>\n<html lang="fr"><head><meta charset="utf-8"><title>Ciné</title><meta http-equiv="refresh" content="0;url=../programmation/"><script>location.replace("../programmation/")</script></head><body style="background:#000;color:#fff;font-family:system-ui"><a href="../programmation/" style="color:#fff">Ciné</a></body></html>\n')
print('version',v)
