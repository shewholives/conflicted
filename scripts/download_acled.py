"""Download an ACLED workbook using root .env credentials when login is required.

Usage: .venv/bin/python scripts/download_acled.py URL OUTPUT.xlsx
Existing files are never overwritten.
"""
import argparse
from io import BytesIO
from pathlib import Path
import sys
import os
from html.parser import HTMLParser
from http.cookiejar import CookieJar
from urllib.parse import urljoin, urlsplit, urlencode
from urllib.request import build_opener, HTTPCookieProcessor
from dotenv import load_dotenv
from urllib.error import HTTPError, URLError
from urllib.request import Request
from zipfile import BadZipFile, ZipFile


class LoginForms(HTMLParser):
    def __init__(self):
        super().__init__()
        self.forms = []
        self.current = None
    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == 'form':
            self.current = {'action': attrs.get('action', ''), 'fields': {}}
            self.forms.append(self.current)
        elif tag == 'input' and self.current is not None and attrs.get('name'):
            self.current['fields'][attrs['name']] = attrs.get('value', '')
    def handle_endtag(self, tag):
        if tag == 'form':
            self.current = None


def authenticated_response(opener, request):
    response = opener.open(request, timeout=120)
    if '/user/login' not in response.url:
        return response
    submit_login(opener, response)
    return opener.open(request, timeout=120)


def login_session(opener):
    request = Request('https://acleddata.com/user/login',
                      headers={'User-Agent': 'Conflicted-Data-Downloader/1.0'})
    response = opener.open(request, timeout=120)
    submit_login(opener, response)


def submit_login(opener, response):
    login_url = response.url
    page = response.read().decode('utf-8')
    response.close()
    load_dotenv(Path(__file__).resolve().parents[1] / '.env')
    username, password = os.getenv('ACLED_USERNAME'), os.getenv('ACLED_PASSWORD')
    if not username or not password:
        raise ValueError('Set ACLED_USERNAME and ACLED_PASSWORD as GitHub Actions secrets or in root .env.')
    forms = LoginForms()
    forms.feed(page)
    form = next((f for f in forms.forms if {'name', 'pass'} <= f['fields'].keys()), None)
    if form is None:
        raise ValueError('No supported login form found; interactive login may be required.')
    action = urljoin(login_url, form['action'])
    if urlsplit(action).scheme != 'https' or urlsplit(action).hostname != 'acleddata.com':
        raise ValueError('Refusing to send credentials outside HTTPS acleddata.com.')
    form['fields'].update({'name': username, 'pass': password})
    login = Request(action, data=urlencode(form['fields']).encode(),
                    headers={'User-Agent': 'Conflicted-Data-Downloader/1.0', 'Referer': login_url})
    with opener.open(login, timeout=120) as result:
        if '/user/login' in result.url:
            raise ValueError('Login did not complete; check credentials or complete any interactive verification on ACLED.')


def download(url, output, opener=None):
    if not url.startswith('https://'):
        raise ValueError('Use an HTTPS download URL.')
    if output.exists():
        raise ValueError(f'Output already exists: {output}')
    request = Request(url, headers={'User-Agent': 'Conflicted-Data-Downloader/1.0'})
    opener = opener or build_opener(HTTPCookieProcessor(CookieJar()))
    with authenticated_response(opener, request) as response:
        if '/user/login' in response.url:
            raise ValueError('ACLED redirected to login. An authenticated session is required.')
        content_type = response.headers.get('Content-Type', '')
        data = response.read()
    try:
        with ZipFile(BytesIO(data)) as workbook:
            required = {'[Content_Types].xml', 'xl/workbook.xml'}
            if not required.issubset(workbook.namelist()):
                raise ValueError('Response is not an Excel workbook.')
            if workbook.testzip() is not None:
                raise ValueError('Downloaded workbook is corrupt.')
    except BadZipFile:
        raise ValueError(f'Server returned a non-Excel response ({content_type}).') from None
    with output.open('xb') as destination:
        destination.write(data)
    print(f'Saved validated Excel workbook: {output} ({len(data):,} bytes)')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('url')
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    try:
        download(args.url, args.output)
    except (HTTPError, URLError, ValueError, OSError) as error:
        print(f'Download failed: {error}', file=sys.stderr)
        sys.exit(1)
