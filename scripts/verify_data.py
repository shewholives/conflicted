"""Independently compare every browser country/week/type value to source rows."""
import json
from pathlib import Path
import pandas as pd
import sys, io, contextlib
sys.path.insert(0, str(Path(__file__).resolve().parent))
from inspect_inputs import read_inputs
from source import data_directory
APP=Path(__file__).resolve().parents[1]/'app'
asset=APP/'assets/data.js'
if asset.exists():
    d=json.loads(asset.read_text().removeprefix('window.ACLED_DATA=').strip().removesuffix(';'))
else:
    sys.path.insert(0,str(APP))
    from server.store import connect, dashboard
    db=connect(readonly=True)
    try: d=dashboard(db)['data']
    finally: db.close()
DATA = data_directory()
with contextlib.redirect_stdout(io.StringIO()):
    raw, _, manifest = read_inputs(DATA, DATA/'.cache')
assert d['sourceFiles'] == manifest, 'Browser assets must match the selected source files'
raw.WEEK=pd.to_datetime(raw.WEEK)
# Independently apply the requested filter rather than trusting export labels.
core = ['Battles', 'Explosions/Remote violence', 'Violence against civilians']
include = (
    raw.EVENT_TYPE.isin(core)
    | (raw.EVENT_TYPE.eq('Riots') & raw.SUB_EVENT_TYPE.eq('Mob violence'))
    | (raw.EVENT_TYPE.eq('Protests') & raw.SUB_EVENT_TYPE.eq('Excessive force against protesters'))
)
rows=raw.loc[~raw.REGION.isin(['Antarctica','International Waters']) & include].copy()
rows['_CATEGORY'] = [event if event in core else f'{event}: {subtype}'
                     for event, subtype in zip(rows.EVENT_TYPE, rows.SUB_EVENT_TYPE)]
assert d['types'] == core + ['Riots: Mob violence', 'Protests: Excessive force against protesters']
expected=rows.groupby(['WEEK','COUNTRY','_CATEGORY'])[['FATALITIES','EVENTS']].sum()
seen=set()
for wi,week in enumerate(d['weeks']):
    for ci,record in d['records'][wi].items():
        country=d['countries'][int(ci)]
        assert len(record[2]) == len(d['types'])
        event_total=0
        for ti,value in enumerate(record[2]):
            key=(pd.Timestamp(week),country,d['types'][ti])
            if value is None:
                assert key not in expected.index
            else:
                assert value==int(expected.loc[key,'FATALITIES']),key
                event_total+=int(expected.loc[key,'EVENTS'])
                seen.add(key)
        assert record[0]==sum(v for v in record[2] if v is not None)
        assert record[1]==event_total
        assert int(ci) in d['observed'][wi]
assert seen==set(expected.index)
assert d['weeks'] == pd.date_range(raw.WEEK.min(), raw.WEEK.max(), freq='7D').strftime('%Y-%m-%d').tolist()
scope = raw.loc[~raw.REGION.isin(['Antarctica','International Waters'])]
for wi, week in enumerate(d['weeks']):
    expected_observed = set(scope.loc[scope.WEEK.eq(pd.Timestamp(week)), 'COUNTRY'])
    assert {d['countries'][i] for i in d['observed'][wi]} == expected_observed
assert all((pd.Timestamp(b)-pd.Timestamp(a)).days==7 for a,b in zip(d['weeks'],d['weeks'][1:]))
assert any(r[0]==0 for w in d['records'] for r in w.values()),'Observed zeroes must be retained'
covered={f['properties']['id'] for f in d['geo']['features'] if f['properties']['id'] is not None}
covered.update(m['id'] for m in d['markers'])
assert covered==set(range(len(d['countries'])))
assert all(-180<=m['coordinates'][0]<=180 and -90<=m['coordinates'][1]<=90 for m in d['markers'])
print(f'PASS: {len(seen):,} country/week/type aggregates match source values; every country label is mapped.')
print('PASS: contiguous Saturday timeline, retained observed zeroes, totals and marker coordinates.')
