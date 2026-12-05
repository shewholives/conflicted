"""Pipeline helper: research a staged reporting week after all six files validate.
Run scripts/update_database.py for a complete published update.
"""
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
import argparse, json, re, sys
from urllib.parse import urlsplit, unquote
from zoneinfo import ZoneInfo
from datetime import datetime
from openai import OpenAI
from dotenv import load_dotenv
ROOT = Path(__file__).resolve().parents[1]
load_dotenv(ROOT / '.env')
client = OpenAI(timeout=600, max_retries=0)
d = json.loads((ROOT/'app/assets/data.js').read_text().removeprefix('window.ACLED_DATA=').strip().removesuffix(';'))
parser=argparse.ArgumentParser()
parser.add_argument('--week', choices=d['weeks'], default=d['weeks'][-1])
parser.add_argument('--reuse', action='store_true')
args=parser.parse_args()
week=args.week
week_index=d['weeks'].index(week)
end=(date.fromisoformat(week)+timedelta(days=6)).isoformat()
top=sorted(d['records'][week_index].items(),key=lambda item:(-item[1][0],d['countries'][int(item[0])]))[:5]
def canonical(url):
    u=urlsplit(unquote(url))
    path=u.path.replace('/amp/', '/').rstrip('/')
    if u.hostname == 'apnews.com': path='/article/'+path.rsplit('-',1)[-1].rsplit('/',1)[-1]
    return (u.hostname, path)

def research(item):
    country=d['countries'][int(item[0])]
    cached=Path('/tmp')/f'conflicted-news-{week}-{country}.json'
    if '--reuse' in sys.argv and cached.exists():
        payload=json.loads(cached.read_text())
    else:
        response=client.responses.create(model='gpt-5-mini',tools=[{'type':'web_search'}],tool_choice='required',include=['web_search_call.action.sources'],input=f'''Research political violence in {country} for {week} through {end}, inclusive.
    Find up to FIVE real independent news articles PUBLISHED within these dates about political violence in this country. Open the articles to verify publication dates and content. Prefer multiple publishers; deduplicate syndicated reports. Exclude unrelated diplomacy and opinion. Never invent articles, dates, URLs or events. If fewer than five exist, return fewer. If none can be verified, articles and summary must be empty.
    Return ONLY a JSON object, no markdown, with keys articles (array of objects: title, publisher, date YYYY-MM-DD, url original https URL) and summary (array of objects: text, citations array of 1-based article numbers). Summary must contain 3 short sentences, at most 4, totaling 40-65 words. Use plain language, one main point per sentence, no repeated date range or repetitive details. Each summary object must contain exactly one sentence with 1-2 supporting article citations. Base it solely on retrieved reporting. No claim that news verifies ACLED totals. Dates must be article publication dates, not search crawl dates. Do not include articles outside the requested dates.''')
        payload=response.model_dump()
        cached.write_text(json.dumps(payload,indent=2))
    raw=''.join(c.get('text','') for o in payload['output'] if o['type']=='message' for c in o['content']).strip()
    if raw.startswith('```'): raw=raw.split('\n',1)[1].rsplit('```',1)[0]
    # Repair a missing closing citation-array bracket without altering content.
    raw=re.sub(r'("citations"\s*:\s*\[[0-9,\s]+)(})', r'\1]\2', raw)
    result=json.loads(raw)
    assert len(result['articles'])<=5
    sources=set()
    for output in payload['output']:
        if output.get('type')=='web_search_call':
            if (output.get('action') or {}).get('url'): sources.add(canonical(output['action']['url']))
            for source in ((output.get('action') or {}).get('sources') or []):
                if source.get('url'): sources.add(canonical(source['url']))
    kept, numbering, seen = [], {}, set()
    for old_number, article in enumerate(result['articles'], 1):
        key=canonical(article['url'])
        valid=(week <= article['date'] <= end and article['url'].startswith('https://') and key in sources and key not in seen)
        if valid:
            seen.add(key)
            kept.append(article)
            numbering[old_number]=len(kept)
        else:
            print(country, 'excluded unverified or duplicate article:', article['url'], flush=True)
    # Drop entire sentences dependent on rejected sources, rather than guessing support.
    summary=[]
    for sentence in result['summary']:
        refs=sentence['citations']
        if refs and all(isinstance(n,int) and n in numbering for n in refs):
            summary.append({'text':sentence['text'], 'citations':[numbering[n] for n in refs]})
    result={'articles':kept,'summary':summary}
    if kept and not summary:
        raise ValueError(f'{country}: no fully supported summary; review retrieved results')
    print(country, len(result['articles']), 'articles verified against search provenance',flush=True)
    return country,result
with ThreadPoolExecutor(max_workers=5) as pool:
    countries=dict(pool.map(research,top))
result={'week':week,'endDate':end,'updated':datetime.now(ZoneInfo('Asia/Dubai')).date().isoformat(),'countries':countries}
target=ROOT/'app/assets/news.js'
existing=json.loads(target.read_text().removeprefix('window.CONFLICTED_NEWS=').strip().removesuffix(';')) if target.exists() else {}
by_week=existing.get('byWeek', {})
if existing.get('week'):
    by_week.setdefault(existing['week'], {k:v for k,v in existing.items() if k != 'byWeek'})
by_week[week]=result
latest=by_week[max(by_week)]
output={**latest, 'byWeek':by_week}
temporary=target.with_suffix('.tmp')
temporary.write_text('window.CONFLICTED_NEWS='+json.dumps(output,ensure_ascii=False)+';\n')
temporary.replace(target)
