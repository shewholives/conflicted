"""Validate a saved snapshot, back up the current database, and restore atomically."""
import argparse
from contextlib import closing
from datetime import datetime, timezone
import os
from pathlib import Path
import shutil
import sqlite3
import sys
import tempfile
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'app'))
from server.store import DATABASE, connect, current, dashboard, validate_ready


def restore(source, target=DATABASE):
    source, target = Path(source).resolve(), Path(target).resolve()
    if source == target:
        raise ValueError('Choose a separate saved snapshot')
    # Read-only validation must finish before either the destination or backup changes.
    with closing(connect(source, readonly=True)) as db:
        if db.execute('PRAGMA integrity_check').fetchone()[0] != 'ok':
            raise ValueError('Snapshot failed integrity check')
        batch = current(db)
        if batch is None:
            raise ValueError('No published batch in snapshot')
        sources = db.execute('SELECT reporting_week FROM source_files WHERE batch_id=?', (batch['id'],)).fetchall()
        if len(sources) != 6 or any(row[0] != batch['reporting_week'] for row in sources):
            raise ValueError('Snapshot needs six matching source files')
        validate_ready(db, batch['id'])
        payload = dashboard(db)
        if payload['data']['weeks'][-1] != batch['reporting_week']:
            raise ValueError('Snapshot reporting week mismatch')
    backup = None
    target.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=target.parent, prefix='restore-') as temp:
        candidate = Path(temp) / 'candidate.db'
        with closing(connect(source, readonly=True)) as old, closing(sqlite3.connect(candidate)) as new:
            old.backup(new)
        if target.exists():
            stamp = datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%fZ')
            backup = target.with_name(f'{target.name}.{stamp}.backup')
            shutil.copy2(target, backup)
        os.replace(candidate, target)
    return backup


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', type=Path, required=True)
    args = parser.parse_args()
    backup = restore(args.source)
    print(f'Restored {DATABASE}. Previous file saved at {backup}. Run checks before committing.')
