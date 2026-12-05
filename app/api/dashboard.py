"""Read-only SQLite endpoint; no credentials or OpenAI requests at runtime."""
from http.server import BaseHTTPRequestHandler
from pathlib import Path
import gzip
import json
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from server.store import connect, dashboard

class handler(BaseHTTPRequestHandler):
    def do_GET(self):
        try:
            db=connect(readonly=True)
            try: body=json.dumps(dashboard(db),separators=(',',':')).encode()
            finally: db.close()
            compressed='gzip' in self.headers.get('Accept-Encoding','')
            if compressed: body=gzip.compress(body)
            self.send_response(200)
            self.send_header('Content-Type','application/json; charset=utf-8')
            self.send_header('Cache-Control','public, max-age=60, s-maxage=300')
            self.send_header('Vary','Accept-Encoding')
            if compressed: self.send_header('Content-Encoding','gzip')
            self.send_header('Content-Length',str(len(body)))
            self.end_headers(); self.wfile.write(body)
        except Exception:
            self.send_response(503); self.send_header('Content-Type','application/json'); self.end_headers()
            self.wfile.write(b'{"error":"Dataset temporarily unavailable"}')
