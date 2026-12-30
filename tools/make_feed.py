"""Génère programme.ics (calendrier d'abonnement) à partir de seed.json, avec le même code que le site.
Usage : python3 tools/make_feed.py   (depuis la racine du dépôt). « Publier » dans l'appli fait la même chose depuis l'iPhone."""
import http.server,threading,socketserver,os
from playwright.sync_api import sync_playwright
R=os.path.dirname(os.path.dirname(os.path.abspath(__file__)));os.chdir(R)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a):pass
socketserver.TCPServer.allow_reuse_address=True
srv=socketserver.TCPServer(('127.0.0.1',8784),Q);threading.Thread(target=srv.serve_forever,daemon=True).start()
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.environ.get('CHROME','/usr/bin/google-chrome'),args=['--no-sandbox'])
    pg=b.new_page()
    for pat in ['**/Sortable.min.js']:pg.route(pat,lambda r:r.fulfill(body="window.Sortable={create(){}};",content_type='application/javascript'))
    for pat in ['**/fonts.g*/**','**/api.github.com/**','**/image.tmdb.org/**']:pg.route(pat,lambda r:r.abort())
    pg.goto('http://127.0.0.1:8784/programmation/');pg.wait_for_selector('.p-cal');pg.wait_for_timeout(1500)
    open('programme.ics','w',encoding='utf-8',newline='').write(pg.evaluate("window.__progFeed()"))
    b.close()
print('programme.ics écrit')
