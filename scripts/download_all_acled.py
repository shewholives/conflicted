"""Discover and download all six current regional workbooks into a new directory."""
import argparse
import copy
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
import re
import tempfile
from datetime import date
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin, urlsplit
from download_acled import (
    Request, build_opener, HTTPCookieProcessor, CookieJar,
    authenticated_response, download, login_session,
)

BASE = 'https://acleddata.com'
REGIONS = {
    'Africa': 'africa',
    'Asia-Pacific': 'asia-pacific',
    'Europe-Central-Asia': 'europe-and-central-asia',
    'Latin-America-the-Caribbean': 'latin-america-caribbean',
    'Middle-East': 'middle-east',
    'US-and-Canada': 'united-states-canada',
}
HEADERS = {'User-Agent': 'Conflicted-Data-Downloader/1.0'}


class WorkbookLinks(HTMLParser):
    def __init__(self):
        super().__init__()
        self.links = []

    def handle_starttag(self, tag, attrs):
        if tag == 'a':
            href = dict(attrs).get('href')
            if href:
                self.links.append(href)


def discover_workbook(region, page, html):
    parser = WorkbookLinks()
    parser.feed(html)
    candidates = []
    for href in parser.links:
        url = urljoin(page, href)
        parts = urlsplit(url)
        name = Path(parts.path).name
        match = re.fullmatch(re.escape(region) + r'_aggregated_data_up_to_week_of-(\d{4}-\d{2}-\d{2})(?:_\d+)?\.xlsx', name)
        if match and parts.scheme == 'https' and parts.hostname == 'acleddata.com':
            week = date.fromisoformat(match[1])
            if week.weekday() != 5:
                raise ValueError(f'{region}: reporting week is not Saturday')
            candidates.append((week.isoformat(), url, name))
    if not candidates:
        raise ValueError(f'{region}: no current workbook link found; no files published')
    return max(candidates)


def run(output):
    if output.exists():
        raise ValueError('Use a new output directory; existing data is never overwritten.')
    cookies = CookieJar()
    opener = build_opener(HTTPCookieProcessor(cookies))
    print('Logging in to ACLED', flush=True)
    login_session(opener)
    selected = []
    for region, slug in REGIONS.items():
        print(f'Discovering {region}', flush=True)
        page = BASE + '/aggregated/aggregated-data-' + slug
        with authenticated_response(opener, Request(page, headers=HEADERS)) as response:
            html = response.read().decode('utf-8')
            page = response.url
        selected.append(discover_workbook(region, page, html))
    weeks = {item[0] for item in selected}
    if len(weeks) != 1:
        raise ValueError(f'Regions are on different reporting weeks: {sorted(weeks)}; retry after updates finish')
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=output.parent, prefix='.acled-stage-') as directory:
        stage = Path(directory)
        manifest = {'week': selected[0][0], 'files': []}
        def fetch(item):
            week, url, name = item
            jar = CookieJar()
            for cookie in cookies:
                jar.set_cookie(copy.copy(cookie))
            worker = build_opener(HTTPCookieProcessor(jar))
            path = stage / name
            download(url, path, worker)
            return {'name': name, 'url': url, 'sha256': hashlib.sha256(path.read_bytes()).hexdigest()}
        # Join every worker before publishing the directory: no partial batch escapes.
        with ThreadPoolExecutor(max_workers=6) as pool:
            manifest['files'] = list(pool.map(fetch, selected))
        (stage / 'download-manifest.json').write_text(json.dumps(manifest, indent=2) + '\n')
        stage.rename(output)
    print(f'Complete: six validated workbooks for {manifest["week"]} in {output}')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    try:
        run(args.output)
    except Exception as error:
        # Never include response bodies, submitted forms or cookies in logs.
        raise SystemExit(f'Download batch failed: {type(error).__name__}: {error}')
