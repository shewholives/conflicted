"""Build public frontend files; keep SQLite private in the API bundle."""
from pathlib import Path
import shutil
APP=Path(__file__).resolve().parent
out=APP/'public'

def build():
    if out.exists(): shutil.rmtree(out)
    out.mkdir()
    shutil.copy2(APP/'index.html',out/'index.html')
    shutil.copytree(APP/'src',out/'src')
    shutil.copytree(APP/'assets',out/'assets',ignore=shutil.ignore_patterns('countries.geojson','data.js','regions.js','news.js'))

if __name__=='__main__': build()
