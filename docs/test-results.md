# Validation record

Run on 5 December 2026 against application, database and test code at
`08e31c776bcf860f68d162231b338a4d5ca619a4`. The accompanying submission-readiness
changes modify documentation and the environment template only. These local
results do not claim that the deployed site or GitHub Actions was verified.

Environment: macOS 27.2.1, Apple M2 Pro, 16 GB RAM; Python 3.13.15 for Python
checks; Node.js 20.9.0; uv 0.12.7. Playwright's preview server used system Python
3.12.0. Dependencies came from the committed Python and npm lockfiles.

| Command | Result |
| --- | --- |
| `uv run python tests/test_database.py` | Passed: integrity, six sources, news scope, read-only access, snapshot round trip, batch isolation |
| `uv run python tests/test_pipeline.py` | Passed: complete-batch barrier, unchanged-data skip, AI ordering and rollback |
| `uv run python tests/test_recovery.py` | Passed: validated restore, backups and invalid-source isolation |
| `npm run test:browser` | 15 browser/accessibility tests passed (21.9 seconds) |
| `npm test` | Passed: UI/date helpers, metrics, published news, assets and trends |
| `uv run --project evaluation python -m unittest discover -s evaluation -p 'test_*.py'` | 9 tests passed |

Python commands were executed with the existing locked `.venv/bin/python` and
`evaluation/.venv/bin/python` environments, equivalent to the `uv run` commands
above. The evaluation tests emitted an optional PySocks dependency warning;
no test failed and SOCKS proxy support was not exercised.

No paid API calls, live ACLED downloads or model scoring were performed in this
validation. Saved model-evaluation scores and their configurations are in
`evaluation/runs/grounded/{baseline,revised}/results.json`; the notebook summarizes
those results. Reproduction commands and evidence limitations are in the root README.
