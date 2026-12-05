"""Build public frontend files; keep SQLite private in the API bundle."""
from pathlib import Path
import hashlib
import json
import shutil
from server.store import connect, dashboard
APP=Path(__file__).resolve().parent
out=APP/'public'

def build():
    if out.exists(): shutil.rmtree(out)
    out.mkdir()
    shutil.copy2(APP/'index.html',out/'index.html')
    shutil.copytree(APP/'src',out/'src')
    shutil.copytree(APP/'assets',out/'assets',ignore=shutil.ignore_patterns('countries.geojson','data.js','regions.js','news.js'))
    db = connect(readonly=True)
    try:
        payload = json.dumps(dashboard(db), separators=(',', ':')).encode()
    finally:
        db.close()
    filename = f'dashboard-{hashlib.sha256(payload).hexdigest()[:16]}.json'
    (out/filename).write_bytes(payload)
    index = out/'index.html'
    index.write_text(index.read_text().replace('</head>',
        f'<meta name="dashboard-data" content="/{filename}" />\n'
        f'<link rel="preload" href="/{filename}" as="fetch" crossorigin />\n'
        '</head>'))

if __name__=='__main__': build()
