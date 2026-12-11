"""Stage, verify and atomically publish a complete SQLite snapshot.
Normal updates require all six workbooks, and trigger news only after processing.
"""
import argparse
import hashlib
import json
import os
import re
from datetime import date
from pathlib import Path
import shutil
import sqlite3
import subprocess
import sys
import tempfile
from dotenv import load_dotenv
from download_all_acled import REGIONS, run as download_all

ROOT=Path(__file__).resolve().parents[1]
APP=ROOT/'app'
sys.path.insert(0,str(APP))
from server.store import connect, current, load_asset, save_snapshot, validate_ready, dashboard


def check_files(directory):
    files=sorted(directory.glob('*.xlsx'))
    if len(files)!=6: raise ValueError('Exactly six Excel files must be available before processing')
    sources=[]; regions=set(); weeks=set()
    for f in files:
        match = re.fullmatch(r'(.+)_aggregated_data_up_to_week_of-(\d{4}-\d{2}-\d{2})(?:_\d+)?\.xlsx', f.name)
        if not match: raise ValueError(f'Invalid workbook filename: {f.name}')
        region,week=match.groups()
        if date.fromisoformat(week).weekday()!=5: raise ValueError('Reporting week must be Saturday')
        if region not in REGIONS or region in regions: raise ValueError('Missing or duplicate region')
        regions.add(region); weeks.add(week)
        sources.append({'file':f.name,'sha256':hashlib.sha256(f.read_bytes()).hexdigest(),'bytes':f.stat().st_size})
    if regions!=set(REGIONS) or len(weeks)!=1: raise ValueError('Six regions must have the same reporting week')
    digest=hashlib.sha256(json.dumps(sources,sort_keys=True).encode()).hexdigest()
    return sources,next(iter(weeks)),digest


def update(data_dir=None):
    load_dotenv(ROOT/'.env')
    target=APP/'database/conflicted.db'
    with tempfile.TemporaryDirectory(prefix='conflicted-update-') as temp:
        work=Path(temp)
        if data_dir is None:
            data_dir=work/'workbooks'; download_all(data_dir)
        sources,week,digest=check_files(data_dir)
        candidate=work/'conflicted.db'
        if target.exists():
            with sqlite3.connect(target) as old, sqlite3.connect(candidate) as new: old.backup(new)
        db=connect(candidate)
        previous=current(db)
        if previous and week < previous['reporting_week']:
            db.close()
            raise ValueError('Refusing to replace the current dataset with an older reporting week')
        if previous and previous['fingerprint']==digest:
            print('All six workbook hashes unchanged; skipping calculations and paid news calls.')
            db.close(); return False
        bid=db.execute("INSERT INTO update_batches(reporting_week,fingerprint,status) VALUES (?,?,'downloading')",(week,digest)).lastrowid
        for f in sources:
            region=f['file'].split('_aggregated')[0]
            db.execute('INSERT INTO source_files(batch_id,region,filename,sha256,bytes,reporting_week) VALUES (?,?,?,?,?,?)',(bid,region,f['file'],f['sha256'],f['bytes'],week))
        db.execute("UPDATE update_batches SET status='processing' WHERE id=?",(bid,)); db.commit()
        try:
            stage=work/'app'
            shutil.copytree(APP,stage,ignore=shutil.ignore_patterns('database','public','__pycache__','.env*','.vercel'))
            shutil.copytree(ROOT/'scripts',work/'scripts',ignore=shutil.ignore_patterns('__pycache__'))
            def command(script,*args):
                subprocess.run([sys.executable,str(work/'scripts'/script),*map(str,args)],check=True)
            command('prepare_data.py','--data-dir',data_dir)
            command('prepare_regions.py','--data-dir',data_dir)
            command('verify_data.py','--data-dir',data_dir)
            data=load_asset(stage/'assets/data.js','window.ACLED_DATA=')
            if sorted(data['sourceFiles'],key=lambda f:f['file'])!=sources or data['weeks'][-1]!=week:
                raise ValueError('Processed data does not match all six source files')
            regions=load_asset(stage/'assets/regions.js','window.ACLED_REGIONS=')
            db.execute("UPDATE update_batches SET status='generating_news' WHERE id=?",(bid,)); db.commit()
            news=dashboard(db)['news'] if previous else {'byWeek': {}}
            (stage/'assets/news.js').write_text('window.CONFLICTED_NEWS='+json.dumps(news)+';\n')
            retained=set(news.get('byWeek',{})) & set(data['weeks'])
            for w in sorted(set(data['weeks'][-4:]) | retained):
                i=data['weeks'].index(w)
                top={data['countries'][int(k)] for k,v in sorted(data['records'][i].items(),key=lambda kv:(-kv[1][0],data['countries'][int(kv[0])]))[:5]}
                saved=news.get('byWeek',{}).get(w)
                # Refresh the latest week whenever source hashes change, including revisions.
                if w==week or saved is None or set(saved['countries'])!=top:
                    command('prepare_news.py','--week',w)
                    news=load_asset(stage/'assets/news.js','window.CONFLICTED_NEWS=')
            save_snapshot(db,bid,data,regions,news)
            validate_ready(db,bid)
            db.execute("UPDATE update_batches SET status='ready',published_at=CURRENT_TIMESTAMP WHERE id=?",(bid,))
            db.execute("DELETE FROM update_batches WHERE id NOT IN (SELECT id FROM update_batches WHERE status='ready' ORDER BY id DESC LIMIT 2)")
            db.commit()
            if db.execute('PRAGMA integrity_check').fetchone()[0]!='ok': raise ValueError('SQLite integrity check failed')
            db.execute('VACUUM'); db.close()
            target.parent.mkdir(exist_ok=True)
            # Replace on the same filesystem, only after all validation succeeds.
            pending=target.with_suffix('.db.pending')
            shutil.copyfile(candidate,pending); os.replace(pending,target)
            print(f'Published SQLite batch {bid}: {week}')
            return True
        except Exception:
            # Publication can fail after the candidate connection has closed.
            # Reopen it so cleanup preserves the original error and failure artifact.
            try:
                db.rollback()
            except sqlite3.ProgrammingError:
                db=connect(candidate)
                db.rollback()
            db.execute("UPDATE update_batches SET status='failed' WHERE id=?",(bid,)); db.commit(); db.close()
            failure=APP/'database/last-failed.db'
            shutil.copyfile(candidate,failure)
            raise


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--data-dir',type=Path)
    args=p.parse_args()
    update(args.data_dir.resolve() if args.data_dir else None)
