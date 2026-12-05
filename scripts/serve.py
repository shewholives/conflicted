"""Local static preview with the same read-only SQLite API as Vercel."""
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'app'))
from api.dashboard import handler as API
APP=Path(__file__).resolve().parents[1]/'app'
class Handler(SimpleHTTPRequestHandler):
    def __init__(self,*args,**kwargs): super().__init__(*args,directory=str(APP/'public'),**kwargs)
    def do_GET(self):
        if self.path.split('?')[0]=='/api/dashboard': return API.do_GET(self)
        return super().do_GET()
if __name__=='__main__':
    from build import build
    build()
    import argparse
    parser=argparse.ArgumentParser()
    parser.add_argument('--port',type=int,default=8080)
    args=parser.parse_args()
    print(f'Preview: http://127.0.0.1:{args.port}',flush=True)
    ThreadingHTTPServer(('127.0.0.1',args.port),Handler).serve_forever()
