"""Recovery runs only against temporary copies, never the production database."""
from pathlib import Path
import hashlib
import shutil
import sqlite3
import sys
import tempfile
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
from restore_database import restore, DATABASE

def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

with tempfile.TemporaryDirectory() as temp:
    root = Path(temp)
    target = root / 'current.db'
    shutil.copy2(DATABASE, target)
    before = digest(target)
    corrupt = root / 'bad.db'
    corrupt.write_text('invalid sqlite')
    try:
        restore(corrupt, target)
        raise AssertionError('Invalid snapshot accepted')
    except (sqlite3.Error, ValueError):
        pass
    assert digest(target) == before
    assert not list(root.glob('*.backup'))
    backup = restore(DATABASE, target)
    assert backup.exists() and digest(backup) == before
    from server.store import connect, dashboard
    with connect(target, readonly=True) as db, connect(DATABASE, readonly=True) as original:
        assert dashboard(db) == dashboard(original)
print('PASS: validated restore, previous-file backup, and invalid-source isolation.')
