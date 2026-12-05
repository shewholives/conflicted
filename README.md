# Conflicted

Conflicted is an interactive dashboard for exploring political violence worldwide
using Armed Conflict Location & Event Data (ACLED). It combines a world map,
weekly fatality statistics, calculated global trends, and AI-generated news briefs
for the five countries with the highest reported fatalities in each covered week.
Methods and coverage limits are explained in the app’s Methodology & help.

**Author:** Aisha Alhemeiri

**Live app:** [https://conflicted.vercel.app/](https://conflicted.vercel.app/)

## Structure

- `app/`: frontend (`src/`), API, SQLite database, and Vercel configuration
- `scripts/`: downloads, imports, news generation, and local preview
- `tests/`: Python and JavaScript checks
- `data/`: source Excel files
- `evaluation/`: local Ollama summary evaluation and results notebook
- `.github/workflows/`: scheduled updates

## Prerequisites and installation

Tested locally on macOS 27.2.1 (Apple Silicon M2 Pro, 16 GB RAM), with
Python 3.13.15 in both locked environments, uv 0.12.7, and Node.js 20.9.0.
The preview also ran with system Python 3.12.0. CI is configured for Ubuntu,
Python 3.13 and Node.js 22; see the Actions run for the submitted commit.
Python dependencies support 3.11–3.13. Use a current Chrome/Chromium browser.

Install Git, Python, [Node.js](https://nodejs.org/), and
[uv](https://docs.astral.sh/uv/getting-started/installation/), then run:

```sh
git clone https://github.com/shewholives/conflicted.git
cd conflicted
# For grading, replace this with the exact hash in the submitted report:
git checkout "COMMIT_HASH_FROM_REPORT"
uv python install 3.13.15
uv sync --frozen --python 3.13.15
npm ci
cp .env.example .env
```

The dashboard uses the committed database and needs no credentials or local AI
model. A normal laptop is sufficient for previewing it; no dedicated GPU is
required. Full evaluation was run on the 16 GB machine above; allow approximately
6 GB for the model/runtime plus environments and evidence caches. Lower-memory
hardware has not been validated, and CPU-only judging may be substantially slower.

## Configuration and usage

Leave `.env` placeholders unused for preview and tests. To download new data,
replace `ACLED_USERNAME` and `ACLED_PASSWORD` with an authorized ACLED account.
For news generation or fresh evaluation, set `OPENAI_API_KEY` to an OpenAI API
project key with billing and access to GPT-5 mini and web search. These API calls
are paid; a ChatGPT subscription alone does not provide API credits. Local Ollama
judging has no cloud API fee. Do not commit the edited `.env`.

```sh
uv run python scripts/serve.py
```

Open http://127.0.0.1:8080. Select a week with the timeline, inspect countries on
the map, open News from Highest Fatalities, or switch to Global Trends.
The committed SQLite database is ready to use. Builds export a versioned dashboard
snapshot for fast loading; each deployment publishes the updated data.

## Data access and versions

The six committed regional Excel workbooks are the ACLED release labelled
`2026-11-21` (about 122 MB combined). The SQLite snapshot contains eight news weeks;
the evaluation comparison covers six weeks, 30 summaries per prompt and 136 unique
shared articles. Source filenames, sizes and SHA-256 hashes are recorded in the
database's `source_files` table; evaluation targets and evidence hashes are in
`evaluation/runs/grounded/`. Small synthetic test inputs are embedded in the test
scripts, so offline tests do not require a separate download.

Access the [ACLED aggregated data portal](https://acleddata.com/conflict-data/download-data-files/aggregated-data)
with an account entitled to download these files. Observe ACLED's access and reuse
terms. Graders can use the committed snapshot without credentials. For a new
release, download into a new directory and process only the complete six-file set:

```sh
uv run python scripts/download_all_acled.py --output /tmp/conflicted-new-data
uv run python scripts/update_database.py --data-dir /tmp/conflicted-new-data
```

The first command retrieves the currently available release, not necessarily the
submitted release. The second can incur OpenAI charges and updates the database;
use a separate checkout for experiments. Preserve the submitted commit.

## Deploy and automate

- Push the project root to GitHub; set Vercel's root directory to `app`.
- Add GitHub Actions secrets: `ACLED_USERNAME`, `ACLED_PASSWORD`, and `OPENAI_API_KEY`.
- Enable Vercel Git deployments, or add a `VERCEL_DEPLOY_HOOK` secret.
- Allow the workflow to push database updates to the production branch.

Every Wednesday at 08:30 Dubai time, GitHub Actions downloads all six Excel
files concurrently. Processing starts only when all six validate and share the
same reporting week. Changed data triggers calculations, AI news generation,
and a SQLite update. Failed batches leave the previous version intact.

Never commit `.env` or credentials. News generation uses the paid OpenAI API.
ACLED source terms apply; reported fatalities and AI summaries require care.

## Testing

CI runs on pushes to `main` and pull requests. These checks use the committed
dataset and mocked pipeline calls, with no paid API requests:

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

On Linux, use `npx playwright install --with-deps chromium` to install browser
system dependencies. See [Test results](docs/test-results.md) for the tested
code revision and results. Browser traces and HTML reports are generated locally;
saved summary-evaluation results are committed in `evaluation/runs/grounded/`.

The app includes publication freshness, retryable loading, methodology help,
and keyboard-accessible controls. To enforce CI before merging, configure a
GitHub branch rule requiring the `checks` job; Vercel Git deployment is separate.

## Summary evaluation

We evaluated two summary-generation prompts using two LLMs: GPT-5 mini generated
the summaries, and Qwen3:8B judged them against the same source articles across six
metrics: faithfulness, completeness, relevance, neutrality, coherence, and instruction
adherence. We selected [prompt 2](scripts/news_prompt.txt) for the app because it
achieved the higher overall average (92.44% versus 91.39%), although prompt 1 scored
higher on faithfulness and coherence. These are automated judge ratings.
The [evaluation notebook](evaluation/summary_evaluation.ipynb) presents the comparison;
final inputs, results, and the runner are retained in `evaluation/`.

To rebuild the notebook from saved results (no API key or model needed), run from the project root:

```sh
uv sync --project evaluation --frozen --python 3.13.15
uv run --project evaluation python evaluation/grounded.py report
```

To repeat the experiment, use a fresh checkout of the submitted commit (without
local caches), install [Ollama](https://ollama.com/download), and set the root
`.env` API key. Start `ollama serve` in another terminal, then run:

```sh
ollama pull qwen3:8b
mkdir -p evaluation/.runtime
curl -fL https://huggingface.co/Qwen/Qwen3-8B/resolve/main/tokenizer.json -o evaluation/.runtime/tokenizer.json
echo "aeb13307a71acd8fe81861d94ad54ab689df773318809eed3cbe794b4492dae4  evaluation/.runtime/tokenizer.json" | shasum -a 256 -c -
curl --fail http://127.0.0.1:11434/api/tags
uv run --project evaluation python evaluation/grounded.py all
```

The saved judge used Ollama **0.40.21**, **Qwen3:8B Q4_K_M**, model digest
`500a1f067a9f782620b40bee6f7b0c89e17ae61f686b92c24933e4ca4b2b8b41`.
Compare `/api/tags` with this digest before scoring. The tokenizer's original
repository revision was not recorded; the checksum above identifies the exact
bytes used. If the checksum or model digest differs, do not describe the run as
using identical artifacts. Saved result configurations also record DeepEval
4.3.7, context 16384, temperature 0, seed 42, and thinking disabled. Generation
used the `gpt-5-mini` API alias; provider changes can affect future outputs.

Research and generation use the paid OpenAI API; judging runs locally. The runner
resumes cached work without changing app data. For a fresh run, use a separate
checkout without caches and preserve the supplied results. Original article-body
caches are excluded from Git. Article URLs, dates, evidence hashes, both prompts,
summaries and scores are retained; the `all` command fetches fresh evidence with
Python and regenerates both prompts against the same newly selected bodies.
It overwrites experiment outputs in that checkout, but not the production database.
Fresh retrieval and model outputs may differ, and articles may become inaccessible.

Rebuilding the notebook from committed results reproduces the submitted comparison
without article bodies. Exact re-scoring of the original evidence requires the
original local `evaluation/runs/grounded/.cache/` evidence and checkpoints, which
are not available from this repository. Do not claim a fresh run exactly reproduces
the saved scores. No model files, virtual environments, caches or secrets belong
in the submitted repository.
