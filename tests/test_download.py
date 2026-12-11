"""Offline downloader regressions; no credentials or published data are used."""
from io import BytesIO
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch, Mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import download_all_acled as batch
import download_acled as client
from update_database import check_files
from urllib.parse import parse_qs


class DownloadTests(unittest.TestCase):
    def test_explicit_login_submits_form_and_preserves_hidden_fields(self):
        page = BytesIO(b'<form action="/user/login"><input name="name"><input name="pass"><input name="form_build_id" value="csrf-test"></form>')
        page.url = 'https://acleddata.com/user/login'
        result = BytesIO(b'logged in')
        result.url = 'https://acleddata.com/user/123'
        opener = Mock()
        opener.open.side_effect = [page, result]
        with patch.object(client, 'load_dotenv'), patch.dict(client.os.environ, {'ACLED_USERNAME': 'test-user', 'ACLED_PASSWORD': 'test-password'}):
            client.login_session(opener)
        calls = opener.open.call_args_list
        self.assertEqual(calls[0].args[0].full_url, 'https://acleddata.com/user/login')
        fields = parse_qs(calls[1].args[0].data.decode())
        self.assertEqual(fields['name'], ['test-user'])
        self.assertEqual(fields['pass'], ['test-password'])
        self.assertEqual(fields['form_build_id'], ['csrf-test'])

    def test_link_formats_and_latest_week(self):
        html = '''<a href="https://acleddata.com/files/Africa_aggregated_data_up_to_week_of-2026-11-21.xlsx">old</a>
        <A HREF = '/files/Africa_aggregated_data_up_to_week_of-2026-11-28.xlsx?download=1&amp;x=2'>new</A>'''
        week, url, name = batch.discover_workbook('Africa', batch.BASE + '/aggregated/africa', html)
        self.assertEqual(week, '2026-11-28')
        self.assertEqual(url, batch.BASE + '/files/' + name + '?download=1&x=2')

    def test_numeric_suffix_preserves_url_and_reporting_week(self):
        for suffix in ('', '_0', '_12'):
            name = f'Africa_aggregated_data_up_to_week_of-2026-11-28{suffix}.xlsx'
            url = batch.BASE + '/system/files/2026-12/' + name
            self.assertEqual(batch.discover_workbook('Africa', batch.BASE, f'<a href="{url}">file</a>'),
                             ('2026-11-28', url, name))

    def test_batch_validation_normalizes_suffixes(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            for i, region in enumerate(batch.REGIONS):
                suffix = '' if i == 0 else f'_{i-1}'
                (root / f'{region}_aggregated_data_up_to_week_of-2026-11-28{suffix}.xlsx').write_bytes(b'fixture')
            sources, week, _ = check_files(root)
            self.assertEqual(week, '2026-11-28')
            self.assertEqual({s['file'] for s in sources}, {p.name for p in root.iterdir()})
            africa = root / 'Africa_aggregated_data_up_to_week_of-2026-11-28.xlsx'
            africa.rename(root / 'Africa_aggregated_data_up_to_week_of-2026-11-21_0.xlsx')
            with self.assertRaisesRegex(ValueError, 'same reporting week'):
                check_files(root)

    def test_untrusted_and_insecure_links_rejected(self):
        name = 'Africa_aggregated_data_up_to_week_of-2026-11-28.xlsx'
        for host in ['https://example.com', 'http://acleddata.com']:
            with self.subTest(host=host), self.assertRaisesRegex(ValueError, 'no current workbook'):
                batch.discover_workbook('Africa', batch.BASE, f'<a href="{host}/{name}">file</a>')

    def test_wrong_weekday_rejected(self):
        with self.assertRaisesRegex(ValueError, 'not Saturday'):
            batch.discover_workbook('Africa', batch.BASE, '<a href="/Africa_aggregated_data_up_to_week_of-2026-11-27.xlsx">file</a>')

    def exercise_batch(self, *, mixed=False, fail=False):
        requests = []
        logged_in = []
        def response(opener, request):
            self.assertTrue(logged_in, 'Login must precede regional requests')
            requests.append(request.full_url)
            region = next(region for region, slug in batch.REGIONS.items() if request.full_url.endswith(slug))
            week = '2026-11-21' if mixed and region == 'Africa' else '2026-11-28'
            stream = BytesIO(f'<a href="/files/{region}_aggregated_data_up_to_week_of-{week}.xlsx">file</a>'.encode())
            stream.url = request.full_url
            return stream
        def download(url, path, opener):
            if fail and path.name.startswith('Africa_'):
                raise ValueError('Simulated invalid workbook')
            path.write_bytes(b'validated workbook fixture')
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory) / 'batch'
            with patch.object(batch, 'login_session', side_effect=lambda opener: logged_in.append(True)), patch.object(batch, 'authenticated_response', side_effect=response), patch.object(batch, 'download', side_effect=download) as fetch:
                if mixed or fail:
                    with self.assertRaisesRegex(ValueError, 'different reporting weeks' if mixed else 'invalid workbook'):
                        batch.run(output)
                    self.assertFalse(output.exists())
                    self.assertEqual(list(Path(directory).iterdir()), [])
                    if mixed:
                        fetch.assert_not_called()
                else:
                    batch.run(output)
                    manifest = json.loads((output / 'download-manifest.json').read_text())
                    self.assertEqual(manifest['week'], '2026-11-28')
                    self.assertEqual(len(manifest['files']), 6)
                    self.assertEqual(len(list(output.glob('*.xlsx'))), 6)
            self.assertEqual(len(requests), 6)
            self.assertTrue(all('/aggregated/' in url for url in requests))

    def test_complete_batch(self):
        self.exercise_batch()

    def test_mixed_weeks_publish_nothing(self):
        self.exercise_batch(mixed=True)

    def test_failed_download_publishes_nothing(self):
        self.exercise_batch(fail=True)

    def test_existing_output_is_untouched(self):
        with tempfile.TemporaryDirectory() as directory:
            with patch.object(batch, 'authenticated_response') as request:
                with self.assertRaisesRegex(ValueError, 'existing data'):
                    batch.run(Path(directory))
                request.assert_not_called()


if __name__ == '__main__':
    unittest.main()
