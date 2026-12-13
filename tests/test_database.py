"""Check published data, batch isolation, constraints, and snapshot round trips."""
import json
from pathlib import Path
import sqlite3
import sys
import tempfile
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'app'))
from server.store import connect, current, dashboard, validate_ready, save_snapshot


def main():
    db=connect(readonly=True)
    batch=current(db); assert batch is not None
    validate_ready(db,batch['id'])
    result=dashboard(db)
    assert db.execute('PRAGMA integrity_check').fetchone()[0]=='ok'
    try:
        db.execute("DELETE FROM countries")
        raise AssertionError('Read-only connection accepted a write')
    except sqlite3.OperationalError:
        pass
    sources=[dict(r) for r in db.execute('SELECT * FROM source_files WHERE batch_id=?',(batch['id'],))]
    assert len(sources)==6
    assert len(result['data']['trendRecords']) == len(result['data']['weeks'])
    for i, entries in enumerate(result['data']['trendRecords']):
        for ci, entry in entries.items():
            assert sum(entry['events']) == result['data']['records'][i][ci][1]
            if entry['provinces'] is not None:
                assert sum(entry['provinces'].values()) == sum(entry['events'])
    db.close()
    with tempfile.TemporaryDirectory() as t:
        check=connect(Path(t)/'test.db')
        bid=check.execute("INSERT INTO update_batches(reporting_week,fingerprint,status) VALUES (?,?,'processing')",(batch['reporting_week'],'test')).lastrowid
        try:
            check.execute("UPDATE update_batches SET status='ready' WHERE id=?",(bid,))
            raise AssertionError('Incomplete source batch accepted')
        except sqlite3.IntegrityError:
            pass
        for r in sources:
            check.execute('INSERT INTO source_files(batch_id,region,filename,sha256,bytes,reporting_week) VALUES (?,?,?,?,?,?)',(bid,r['region'],r['filename'],r['sha256'],r['bytes'],r['reporting_week']))
        # Mixed historical models must survive storage and later snapshot reuse.
        entries = [entry for bundle in result['news']['byWeek'].values() for entry in bundle['countries'].values()]
        for entry, model in zip(entries, ['test-terra-model', 'test-older-model']):
            entry['model'] = model
        entries[2].pop('model', None)
        save_snapshot(check,bid,result['data'],result['regions'],{'byWeek':result['news']['byWeek']})
        assert check.execute("SELECT COUNT(*) FROM country_briefs WHERE model='test-terra-model'").fetchone()[0] == 1
        assert check.execute("SELECT COUNT(*) FROM country_briefs WHERE model='test-older-model'").fetchone()[0] == 1
        assert check.execute("SELECT COUNT(*) FROM country_briefs WHERE model='unknown'").fetchone()[0] == 1
        entries[2]['model'] = 'unknown'
        validate_ready(check,bid)
        check.execute("UPDATE update_batches SET status='ready',published_at=? WHERE id=?",(batch["published_at"],bid)); check.commit()
        assert dashboard(check)==result
        # An incomplete newer batch must never replace the published snapshot.
        check.execute("INSERT INTO update_batches(reporting_week,fingerprint,status) VALUES ('2099-01-01','pending','generating_news')")
        assert dashboard(check)==result
        assert current(check)['id']==bid
        check.close()
    print('PASS: six-source gate, top-five news, read-only DB, full snapshot round trip, and incomplete-batch isolation.')

if __name__=='__main__': main()
