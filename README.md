# Conflicted

Conflicted visualizes weekly political violence using Armed Conflict Location &
Event Data (ACLED): an interactive map, global trends, and AI news briefs for each
covered week's five countries with the highest reported fatalities.

**Author:** Aisha Alhemeiri

**Live app:** [https://conflicted.vercel.app/](https://conflicted.vercel.app/)

## Structure

| Folder | Contents |
| --- | --- |
| `app/` | Frontend, API, SQLite database, Vercel configuration |
| `scripts/` | Downloads, processing, news generation, local preview |
| `data/` | Six regional ACLED Excel workbooks |
| `tests/`, `docs/` | Tests, embedded synthetic inputs, recorded test results |
| `evaluation/` | Two-prompt experiment, notebook, configurations and results |
| `.github/workflows/` | CI and scheduled data updates |

## Setup and use

Install Git, [Node.js](https://nodejs.org/) and
[uv](https://docs.astral.sh/uv/getting-started/installation/). Tested on macOS
27.2.1, Apple M2 Pro, 16 GB RAM, Python 3.13.15, Node.js 20.9.0 and uv 0.12.7;
preview also tested with Python 3.12.0. CI targets Ubuntu, Python 3.13 and Node 22.
Python 3.11–3.13 is supported. Use Chrome/Chromium.

```sh
git clone https://github.com/shewholives/conflicted.git
cd conflicted
# Graders: replace with the exact hash in the report.
git checkout "COMMIT_HASH_FROM_REPORT"
uv python install 3.13.15
uv sync --frozen --python 3.13.15
npm ci
cp .env.example .env
uv run python scripts/serve.py
```

Open http://127.0.0.1:8080. Choose a week, inspect the map, open News from Highest
Fatalities, or view Global Trends. Methodology & help explains the calculations.
Preview uses the committed database: no credentials, AI model or dedicated GPU
needed. Local AI evaluation was run with 16 GB RAM; allow about 6 GB for the
model/runtime plus dependencies and caches. Lower-memory hardware is untested.

## Configuration, data and deployment

Set `.env` values only for external operations:

- `ACLED_USERNAME`, `ACLED_PASSWORD`: authorized [ACLED account](https://acleddata.com/conflict-data/download-data-files/aggregated-data) for new downloads; source terms apply.
- `OPENAI_API_KEY`: billed OpenAI API access and web search for news generation or fresh evaluation. Local Ollama judging has no API charge.
- `OPENAI_NEWS_MODEL`: optional news model override; defaults to `gpt-6.1-terra` when unset or blank. Set it in `.env` locally or as a GitHub Actions repository variable for scheduled updates. Cached news responses are isolated by model. Changing the model does not regenerate already-published news when workbook hashes are unchanged.

The committed Excel release is labelled `2026-11-21` (about 122 MB); SQLite contains
eight news weeks. Source filenames and SHA-256 hashes are in `source_files`.
To retrieve the current release, use a separate checkout and a new directory:

```sh
uv run python scripts/download_all_acled.py --output /tmp/conflicted-new-data
uv run python scripts/update_database.py --data-dir /tmp/conflicted-new-data
```

Processing can incur API charges and updates SQLite. All six files must validate
and share a reporting week; failed batches preserve the published data.

For deployment, connect GitHub to Vercel with root directory `app`. Builds export
versioned JSON for fast loading. Add the three credentials above as GitHub Actions
**repository secrets**, allow workflow writes, and enable Git deployments or set
`VERCEL_DEPLOY_HOOK`. Updates run Wednesdays at 08:30 Dubai time; CI runs on pushes
to `main` and pull requests. Keep `.env`, passwords, API keys, environments, caches
and model files out of Git; `.env.example` contains placeholders only.

## Testing

These checks require no paid requests. See **[Test results](docs/test-results.md)**
for the tested revision, environment and outcomes.

```sh
uv run python tests/test_database.py
uv run python tests/test_pipeline.py
uv run python tests/test_recovery.py
npm test
npx playwright install chromium
npm run test:browser
uv sync --project evaluation --frozen --python 3.13.15
uv run --project evaluation python -m unittest discover -s evaluation -p 'test_*.py'
```

On Linux, use `npx playwright install --with-deps chromium` for browser dependencies.

## Summary evaluation

The [notebook](evaluation/summary_evaluation.ipynb) compares two GPT-5 mini prompts,
judged by Qwen3:8B on faithfulness, completeness, relevance, neutrality, coherence
and instruction adherence: 30 summaries per prompt across six weeks, using the
same 136 articles. [Prompt 2](scripts/news_prompt.txt) was selected (92.44% overall
versus 91.39%); prompt 1 scored higher on faithfulness and coherence. These are
AI judge ratings, not factual-accuracy measurements.

Rebuild the notebook from saved results without an API key or model:

```sh
uv sync --project evaluation --frozen --python 3.13.15
uv run --project evaluation python evaluation/grounded.py report
```

For a fresh experiment, use a separate checkout, configure the API key, install
[Ollama](https://ollama.com/download), and run `ollama serve` in another terminal:

```sh
ollama pull qwen3:8b
mkdir -p evaluation/.runtime
curl -fL https://huggingface.co/Qwen/Qwen3-8B/resolve/main/tokenizer.json -o evaluation/.runtime/tokenizer.json
echo "aeb13307a71acd8fe81861d94ad54ab689df773318809eed3cbe794b4492dae4  evaluation/.runtime/tokenizer.json" | shasum -a 256 -c -
curl --fail http://127.0.0.1:11434/api/tags
uv run --project evaluation python evaluation/grounded.py all
```

Saved configuration: Ollama **0.40.21**, **Qwen3:8B Q4_K_M**, model digest
`500a1f067a9f782620b40bee6f7b0c89e17ae61f686b92c24933e4ca4b2b8b41`.
Compare `/api/tags` with this digest. The tokenizer revision was not recorded;
verify its checksum above. Full settings, prompts, article URLs, evidence hashes
and scores are in `evaluation/runs/grounded/`.

`all` retrieves article bodies with Python and overwrites experiment outputs,
not app data. Retrieval and model outputs may change, including the `gpt-5-mini`
API alias. Original article caches are excluded: saved results reproduce the
notebook, but exact re-scoring requires the original local
`evaluation/runs/grounded/.cache/` evidence/checkpoints. Fresh runs are not guaranteed
to reproduce the saved scores or original model artifacts.
