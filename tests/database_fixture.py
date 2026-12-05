import json
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'app'))
from server.store import connect, dashboard
db=connect(readonly=True)
try: print(json.dumps(dashboard(db)))
finally: db.close()
