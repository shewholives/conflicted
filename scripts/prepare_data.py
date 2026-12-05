"""Build offline browser assets from hash-validated ACLED workbook imports."""
from pathlib import Path
import sys, json, io, contextlib, unicodedata
import pandas as pd

APP = Path(__file__).resolve().parents[1] / 'app'
ROOT = APP.parent
sys.path.insert(0, str(ROOT / 'scripts'))
from inspect_inputs import read_inputs
from source import data_directory
DATA = data_directory()
CORE_TYPES = ['Battles', 'Explosions/Remote violence', 'Violence against civilians']
TYPES = CORE_TYPES + ['Riots: Mob violence', 'Protests: Excessive force against protesters']
def norm(s):
    return ''.join(c for c in unicodedata.normalize('NFKD', s).lower() if c.isalnum())

def build():
    with contextlib.redirect_stdout(io.StringIO()):
        raw, _, manifest = read_inputs(DATA, DATA / '.cache')
    ends = raw.groupby('_SOURCE_FILE').WEEK.max()
    if ends.nunique() != 1:
        raise ValueError(f'Regional reporting weeks do not align: {ends.to_dict()}')
    if raw[['WEEK', 'COUNTRY', 'REGION', 'EVENT_TYPE', 'SUB_EVENT_TYPE', 'EVENTS', 'FATALITIES']].isna().any().any():
        raise ValueError('Required source values are missing')
    dates = pd.to_datetime(raw.WEEK)
    if not dates.dt.weekday.eq(5).all():
        raise ValueError('Source weeks must start on Saturday')
    counts = raw[['EVENTS', 'FATALITIES']]
    if not ((counts >= 0) & (counts % 1 == 0)).all().all():
        raise ValueError('Event and fatality counts must be nonnegative integers')
    scope = raw.loc[~raw.REGION.isin(['Antarctica', 'International Waters'])].copy()
    scope.WEEK = pd.to_datetime(scope.WEEK)
    political_violence = (
        scope.EVENT_TYPE.isin(CORE_TYPES)
        | (scope.EVENT_TYPE.eq('Riots') & scope.SUB_EVENT_TYPE.eq('Mob violence'))
        | (scope.EVENT_TYPE.eq('Protests') & scope.SUB_EVENT_TYPE.eq('Excessive force against protesters'))
    )
    selected = scope.loc[political_violence].copy()
    selected['_CATEGORY'] = selected.EVENT_TYPE
    # Preserve the selected subtype in the browser's breakdown labels.
    for event_type in ['Riots', 'Protests']:
        mask = selected.EVENT_TYPE.eq(event_type)
        selected.loc[mask, '_CATEGORY'] = selected.loc[mask, 'EVENT_TYPE'] + ': ' + selected.loc[mask, 'SUB_EVENT_TYPE']
    names = sorted(scope.COUNTRY.unique())
    ids = {name: i for i, name in enumerate(names)}
    weeks = pd.date_range(raw.WEEK.min(), raw.WEEK.max(), freq='7D').strftime('%Y-%m-%d').tolist()
    week_ids = {week: i for i, week in enumerate(weeks)}
    records = [{} for _ in weeks]
    grouped = selected.groupby(['WEEK', 'COUNTRY', '_CATEGORY'])[['FATALITIES', 'EVENTS']].sum()
    for (week, name, kind), row in grouped.iterrows():
        entry = records[week_ids[week.strftime('%Y-%m-%d')]].setdefault(str(ids[name]), [0, 0, [None]*len(TYPES)])
        entry[0] += int(row.FATALITIES)
        entry[1] += int(row.EVENTS)
        entry[2][TYPES.index(kind)] = int(row.FATALITIES)
    # General record availability is separate from selected-type availability.
    observed = [[] for _ in weeks]
    for week, group in scope.groupby('WEEK'):
        observed[week_ids[week.strftime('%Y-%m-%d')]] = sorted(ids[n] for n in group.COUNTRY.unique())
    geo = json.loads((APP / 'assets/countries.geojson').read_text())
    aliases = {'United States of America':'United States', 'Dem. Rep. Congo':'Democratic Republic of Congo',
        'Congo':'Republic of Congo', 'Côte d’Ivoire':'Ivory Coast', 'Ivory Coast':'Ivory Coast',
        'eSwatini':'eSwatini', 'Swaziland':'eSwatini', 'Timor-Leste':'East Timor',
        'Czechia':'Czech Republic', 'Bosnia and Herz.':'Bosnia and Herzegovina',
        'S. Sudan':'South Sudan', 'Central African Rep.':'Central African Republic',
        'Dominican Rep.':'Dominican Republic', 'Solomon Is.':'Solomon Islands',
        'Eq. Guinea':'Equatorial Guinea', 'Falkland Is.':'Falkland Islands',
        'Somaliland':'Somalia', 'Macedonia':'North Macedonia'}
    lookup = {norm(n): n for n in names}
    matched = set()
    features = []
    for f in geo['features']:
        p = f['properties']
        if p['ADMIN'] == 'Antarctica': continue
        candidates = [p.get(k, '') for k in ['ADMIN', 'NAME', 'NAME_LONG']]
        name = next((aliases[c] for c in candidates if c in aliases), None)
        if name is None: name = next((lookup[norm(c)] for c in candidates if norm(c) in lookup), None)
        # Natural Earth combines metropolitan France and French Guiana; split them
        # so their separate ACLED labels retain separate measurements.
        if name == 'France' and f['geometry']['type'] == 'MultiPolygon':
            parts = f['geometry']['coordinates']
            guiana = [part for part in parts if all(point[0] < -45 for point in part[0])]
            mainland = [part for part in parts if part not in guiana]
            if guiana:
                features.append({'type':'Feature', 'properties':{'name':'French Guiana','id':ids['French Guiana']}, 'geometry':{'type':'MultiPolygon','coordinates':guiana}})
                matched.add('French Guiana')
                f['geometry']['coordinates'] = mainland
        if name: matched.add(name)
        features.append({'type':'Feature', 'properties':{'name': name or p['ADMIN'], 'id':ids.get(name)}, 'geometry':f['geometry']})
    # Small territories absent from the low-resolution polygons get point markers.
    markers = []
    for name in sorted(set(names) - matched):
        rows = scope.loc[scope.COUNTRY.eq(name)]
        valid = rows.loc[rows.CENTROID_LATITUDE.between(-90,90) & rows.CENTROID_LONGITUDE.between(-180,180)]
        if not valid.empty:
            xy = valid[['CENTROID_LONGITUDE','CENTROID_LATITUDE']].drop_duplicates().median().tolist()
        elif name == 'Cook Islands':
            xy = [-159.777, -21.236]  # Rarotonga; source latitude is invalid.
        else:
            raise ValueError(f'No usable map location for {name}')
        markers.append({'id':ids[name], 'name':name, 'coordinates':xy})
    from trend_data import trend_records
    trends = trend_records(selected, TYPES, ids, week_ids)
    payload = {'trendRecords': trends, 'types':TYPES, 'countries':names, 'weeks':weeks, 'records':records, 'observed':observed,
        'maxFatalities':max(r[0] for week in records for r in week.values()),
        'sourceFiles':manifest, 'markers':markers,
        'geo':{'type':'FeatureCollection','features':features}}
    assert sum(r[0] for week in records for r in week.values()) == int(selected.FATALITIES.sum())
    assert sum(r[1] for week in records for r in week.values()) == int(selected.EVENTS.sum())
    assert len(matched) + len(markers) == len(names)
    assert all(pd.Timestamp(w).weekday() == 5 for w in weeks)
    (APP / 'assets/data.js').write_text('window.ACLED_DATA=' + json.dumps(payload,separators=(',',':')) + ';\n')
    print(f'{len(weeks)} weeks, {len(names)} country/territory labels, {len(markers)} point markers')
    print(f'Fatalities: {selected.FATALITIES.sum():,}; events: {selected.EVENTS.sum():,}; max country-week: {payload["maxFatalities"]:,}')
if __name__ == '__main__': build()
