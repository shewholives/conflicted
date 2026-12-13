"""SQLite storage and read-only dashboard serialization (standard library only)."""
import json
import sqlite3
from datetime import date, timedelta
from pathlib import Path

APP = Path(__file__).resolve().parents[1]
DATABASE = APP / 'database/conflicted.db'

def load_asset(path, prefix):
    return json.loads(Path(path).read_text().removeprefix(prefix).strip().removesuffix(';'))

def connect(path=DATABASE, readonly=False):
    db = sqlite3.connect(f'{Path(path).resolve().as_uri()}?mode=ro' if readonly else str(path), uri=readonly)
    db.row_factory = sqlite3.Row
    db.execute('PRAGMA foreign_keys=ON')
    if readonly:
        db.execute('PRAGMA query_only=ON')
    else:
        db.executescript((APP/'database/schema.sql').read_text())
    return db

def current(db):
    return db.execute("SELECT * FROM update_batches WHERE status='ready' ORDER BY id DESC LIMIT 1").fetchone()

def save_snapshot(db, batch_id, data, regions, news):
    metadata = {k:v for k,v in data.items() if k not in ('records','observed','sourceFiles','trendRecords')}
    db.execute('UPDATE update_batches SET metadata_json=? WHERE id=?', (json.dumps(metadata),batch_id))
    ids = {}
    for name in data['countries']:
        db.execute('INSERT INTO countries(name,region) VALUES (?,?) ON CONFLICT(name) DO UPDATE SET region=excluded.region', (name, regions[name]))
        ids[name] = db.execute('SELECT id FROM countries WHERE name=?',(name,)).fetchone()[0]
    rows=[]
    for i,week in enumerate(data['weeks']):
        observed=set(data['observed'][i])
        for ci in observed | {int(k) for k in data['records'][i]}:
            record=data['records'][i].get(str(ci))
            rows.append((batch_id, ids[data['countries'][ci]], week, record[0] if record else None,
                         record[1] if record else None, json.dumps(record[2]) if record else None, int(ci in observed)))
    db.executemany('INSERT INTO weekly_stats VALUES (?,?,?,?,?,?,?)',rows)
    save_trends(db, batch_id, data, ids)
    by_week=news['byWeek'] if 'byWeek' in news else {news['week']:news}
    for week, bundle in by_week.items():
        if week not in data['weeks']:
            continue
        for name, entry in bundle['countries'].items():
            if name not in ids:
                continue
            summary=' '.join(s['text'] for s in entry['summary'])
            brief=db.execute('INSERT INTO country_briefs(batch_id,country_id,week,summary,summary_sources_json,model,generated_at,status) VALUES (?,?,?,?,?,?,?,?)',
                (batch_id,ids[name],week,summary,json.dumps(entry['summary']),entry.get('model') or 'unknown',bundle['updated'],'ready' if entry['articles'] else 'no_articles')).lastrowid
            for order,a in enumerate(entry['articles'],1):
                db.execute('INSERT INTO news_articles(brief_id,headline,publisher,publication_date,url,display_order) VALUES (?,?,?,?,?,?)',
                           (brief,a['title'],a['publisher'],a['date'],a['url'],order))

def save_trends(db, batch_id, data, ids=None):
    if ids is None:
        ids = {r['name']: r['id'] for r in db.execute('SELECT id,name FROM countries')}
    for i, entries in enumerate(data.get('trendRecords', [])):
        for ci, entry in entries.items():
            country = ids[data['countries'][int(ci)]]; week = data['weeks'][i]
            if sum(entry['events']) != data['records'][i][str(ci)][1]:
                raise ValueError('Event-type counts do not reconcile')
            provinces = entry['provinces']
            if provinces is not None and sum(provinces.values()) != sum(entry['events']):
                raise ValueError('Province counts do not reconcile')
            db.execute('INSERT OR REPLACE INTO country_trend_stats VALUES (?,?,?,?,?)',
                       (batch_id,country,week,json.dumps(entry['events']),int(provinces is not None)))
            db.execute('DELETE FROM province_stats WHERE batch_id=? AND country_id=? AND week=?',(batch_id,country,week))
            db.executemany('INSERT INTO province_stats VALUES (?,?,?,?,?)',
                          [(batch_id,country,week,name,count) for name,count in (provinces or {}).items()])

def validate_ready(db,batch_id):
    batch=db.execute('SELECT * FROM update_batches WHERE id=?',(batch_id,)).fetchone()
    metadata=json.loads(batch['metadata_json'])
    # Require the recent window and validate every retained/backfilled news week.
    stored_weeks={r[0] for r in db.execute('SELECT DISTINCT week FROM country_briefs WHERE batch_id=?',(batch_id,))}
    if not stored_weeks <= set(metadata['weeks']):
        raise ValueError('News week outside the dataset')
    for week in sorted(set(metadata['weeks'][-4:]) | stored_weeks):
        top={r[0] for r in db.execute('SELECT s.country_id FROM weekly_stats s JOIN countries c ON c.id=s.country_id WHERE batch_id=? AND week=? AND fatalities IS NOT NULL ORDER BY fatalities DESC,c.name LIMIT 5',(batch_id,week))}
        briefs=db.execute('SELECT * FROM country_briefs WHERE batch_id=? AND week=?',(batch_id,week)).fetchall()
        if {b['country_id'] for b in briefs} != top:
            raise ValueError(f'Missing or incorrect top-five news for {week}')
        for b in briefs:
            articles=db.execute('SELECT * FROM news_articles WHERE brief_id=? ORDER BY display_order',(b['id'],)).fetchall()
            end=(date.fromisoformat(week)+timedelta(days=6)).isoformat()
            if any(not week<=a['publication_date']<=end for a in articles):
                raise ValueError('Article outside reporting week')
            sources=json.loads(b['summary_sources_json'])
            if articles and not b['summary'].strip():
                raise ValueError('Missing summary')
            if not articles and (sources or b['status']!='no_articles'):
                raise ValueError('Unsupported summary')
            for s in sources:
                if not s['citations'] or any(type(n)!=int or not 1<=n<=len(articles) for n in s['citations']):
                    raise ValueError('Invalid summary citation')
    if db.execute('PRAGMA foreign_key_check').fetchall():
        raise ValueError('Broken foreign keys')

def dashboard(db):
    batch=current(db)
    if batch is None:
        raise ValueError('No ready dataset')
    bid=batch['id']; data=json.loads(batch['metadata_json'])
    lookup={r['id']:r for r in db.execute('SELECT * FROM countries')}
    index={name:i for i,name in enumerate(data['countries'])}
    wi={w:i for i,w in enumerate(data['weeks'])}
    data['records']=[{} for _ in wi]; data['observed']=[[] for _ in wi]
    for row in db.execute('SELECT * FROM weekly_stats WHERE batch_id=? ORDER BY week,country_id',(bid,)):
        ci=index[lookup[row['country_id']]['name']]; i=wi[row['week']]
        if row['has_source_records']: data['observed'][i].append(ci)
        if row['fatalities'] is not None:
            data['records'][i][str(ci)]=[row['fatalities'],row['events'],json.loads(row['event_breakdown_json'])]
    for observed in data['observed']: observed.sort()
    data['sourceFiles']=[{'file':r['filename'],'bytes':r['bytes'],'sha256':r['sha256']} for r in db.execute('SELECT * FROM source_files WHERE batch_id=? ORDER BY filename',(bid,))]
    data['trendRecords']=[{} for _ in wi]
    if db.execute("SELECT 1 FROM sqlite_master WHERE name='country_trend_stats'").fetchone():
        for row in db.execute('SELECT * FROM country_trend_stats WHERE batch_id=?',(bid,)):
            ci=str(index[lookup[row['country_id']]['name']])
            data['trendRecords'][wi[row['week']]][ci]={'events':json.loads(row['event_counts_json']), 'provinces':{} if row['admin_complete'] else None}
        for row in db.execute('SELECT * FROM province_stats WHERE batch_id=?',(bid,)):
            ci=str(index[lookup[row['country_id']]['name']])
            data['trendRecords'][wi[row['week']]][ci]['provinces'][row['province']]=row['events']
    regions={n:next(r['region'] for r in lookup.values() if r['name']==n) for n in data['countries']}
    by_week={}
    for b in db.execute('SELECT * FROM country_briefs WHERE batch_id=? ORDER BY week,id',(bid,)):
        w=b['week']; bundle=by_week.setdefault(w,{'week':w,'endDate':(date.fromisoformat(w)+timedelta(days=6)).isoformat(),'updated':b['generated_at'],'countries':{}})
        articles=[{'title':a['headline'],'publisher':a['publisher'],'date':a['publication_date'],'url':a['url']} for a in db.execute('SELECT * FROM news_articles WHERE brief_id=? ORDER BY display_order',(b['id'],))]
        bundle['countries'][lookup[b['country_id']]['name']]={'summary':json.loads(b['summary_sources_json']),'articles':articles,'model':b['model']}
    news={**by_week[max(by_week)],'byWeek':by_week} if by_week else {}
    return {'data':data,'regions':regions,'news':news,
            'freshness': {'reportingWeek': batch['reporting_week'], 'publishedAt': batch['published_at']}}
