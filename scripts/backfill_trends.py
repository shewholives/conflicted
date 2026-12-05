"""Enrich the current published snapshot from its exact source files; no news calls."""
from pathlib import Path
import json
import os
import sqlite3
import subprocess
import sys
import tempfile
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'app'))
from server.store import connect,current,dashboard,load_asset,save_trends

def main():
    subprocess.run([sys.executable,str(ROOT/'scripts/prepare_data.py')],check=True)
    data=load_asset(ROOT/'app/assets/data.js','window.ACLED_DATA=')
    (ROOT/'app/assets/data.js').unlink()
    target=ROOT/'app/database/conflicted.db'
    with tempfile.TemporaryDirectory(dir=target.parent) as temp:
        candidate=Path(temp)/'candidate.db'
        with sqlite3.connect(target) as old, sqlite3.connect(candidate) as new: old.backup(new)
        old.close();new.close()
        db=connect(candidate); payload=dashboard(db)
        if sorted(data['sourceFiles'],key=lambda r:r['file']) != sorted(payload['data']['sourceFiles'],key=lambda r:r['file']):
            raise ValueError('Source files do not match publication')
        if data['records'] != payload['data']['records'] or data['countries'] != payload['data']['countries']:
            raise ValueError('Rebuilt data differs from publication')
        save_trends(db,current(db)['id'],data)
        db.commit()
        assert db.execute('PRAGMA integrity_check').fetchone()[0]=='ok'
        db.close();os.replace(candidate,target)
    print('Added validated event and province counts; existing news and publication date unchanged.')
if __name__=='__main__':main()
