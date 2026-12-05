"""Exercise orchestration without paid APIs or modifying the published DB."""
import hashlib
import json
from pathlib import Path
import shutil
import tempfile
from unittest.mock import patch
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
import update_database as pipeline
from server.store import load_asset, connect, dashboard

ORIGINAL_APP=pipeline.APP
ORIGINAL_ROOT=pipeline.ROOT

def digest(path): return hashlib.sha256(path.read_bytes()).hexdigest()

def exercise(fail_news=False, fail_publish=False):
    with tempfile.TemporaryDirectory() as tmp:
        root=Path(tmp); app=root/'app'; inputs=root/'inputs'
        shutil.copytree(ORIGINAL_APP,app,ignore=shutil.ignore_patterns('public','__pycache__'))
        shutil.copytree(ORIGINAL_ROOT/'scripts',root/'scripts',ignore=shutil.ignore_patterns('__pycache__'))
        inputs.mkdir()
        # Mock the workbook parsing boundary, not the publication or SQLite code.
        # These deliberately aren't real workbooks: the fake processor supplies fixtures.
        db=connect(app/'database/conflicted.db',readonly=True)
        payload=dashboard(db); db.close()
        data=payload['data']
        for name,key,prefix in [('data','data','window.ACLED_DATA='),('regions','regions','window.ACLED_REGIONS='),('news','news','window.CONFLICTED_NEWS=')]:
            (app/'assets'/f'{name}.js').write_text(prefix+json.dumps(payload[key])+';')
        for f in data['sourceFiles']: (inputs/f['file']).write_bytes(b'new test snapshot')
        calls=[]
        original_hash=digest(app/'database/conflicted.db')
        def fake_process(args,check):
            script=Path(args[1]); calls.append(script.name)
            if script.name=='prepare_data.py':
                data['sourceFiles']=pipeline.check_files(inputs)[0]
                (script.parents[1]/'app/assets/data.js').write_text('window.ACLED_DATA='+json.dumps(data)+';')
            if script.name=='prepare_news.py' and fail_news:
                raise RuntimeError('Simulated AI outage')
        original_replace=pipeline.os.replace
        def publish(*args):
            if fail_publish: raise OSError('Simulated publication failure')
            return original_replace(*args)
        with patch.object(pipeline,'APP',app), patch.object(pipeline,'ROOT',root), patch.object(pipeline.subprocess,'run',side_effect=fake_process), patch.object(pipeline.os,'replace',side_effect=publish):
            try:
                changed=pipeline.update(inputs)
                assert not (fail_news or fail_publish) and changed
            except (RuntimeError, OSError) as error:
                assert fail_news or fail_publish
                assert str(error) == ('Simulated AI outage' if fail_news else 'Simulated publication failure')
                assert (app/'database/last-failed.db').exists()
            assert calls[:3]==['prepare_data.py','prepare_regions.py','verify_data.py']
            assert calls[3:]==['prepare_news.py'], calls
            assert (digest(app/'database/conflicted.db')==original_hash)==(fail_news or fail_publish)
            if not (fail_news or fail_publish):
                calls.clear()
                assert pipeline.update(inputs) is False
                assert not calls, 'Unchanged inputs must not trigger calculations or AI'
            (next(inputs.glob('*.xlsx'))).unlink()
            calls.clear()
            try:
                pipeline.update(inputs)
                raise AssertionError('Incomplete set accepted')
            except ValueError as e:
                assert 'six' in str(e)
            assert not calls, 'Missing region must block all processing'

exercise(False)
exercise(True)
exercise(fail_publish=True)
print('PASS: six-file barrier, processing-before-AI, changed-source refresh, unchanged skip, AI-failure rollback.')
