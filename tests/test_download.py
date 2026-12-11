"""Offline downloader regressions; no credentials or published data are used."""
from io import BytesIO
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import download_all_acled as batch


class DownloadTests(unittest.TestCase):
    def test_link_formats_and_latest_week(self):
        html = '''<a href="https://acleddata.com/files/Africa_aggregated_data_up_to_week_of-2026-11-21.xlsx">old</a>
        <A HREF = '/files/Africa_aggregated_data_up_to_week_of-2026-11-28.xlsx?download=1&amp;x=2'>new</A>'''
        week, url, name = batch.discover_workbook('Africa', batch.BASE + '/aggregated/africa', html)
        self.assertEqual(week, '2026-11-28')
        self.assertEqual(url, batch.BASE + '/files/' + name + '?download=1&x=2')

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
        def response(opener, request):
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
            with patch.object(batch, 'authenticated_response', side_effect=response), patch.object(batch, 'download', side_effect=download) as fetch:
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
