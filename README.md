# Conflicted

Conflicted is an interactive dashboard for exploring political violence worldwide
using Armed Conflict Location & Event Data (ACLED). It combines a world map,
weekly fatality statistics, calculated global trends, and AI-generated news briefs
for the five countries with the highest reported fatalities in each covered week.
Methods and coverage limits are explained in the app’s Methodology & help.

## Structure

- `app/`: frontend (`src/`), API, SQLite database, and Vercel configuration
- `scripts/`: downloads, imports, news generation, and local preview
- `tests/`: Python and JavaScript checks
- `data/`: source Excel files
- `evaluation/`: local Ollama summary evaluation and results notebook
- `.github/workflows/`: scheduled updates

## Run locally

```sh
python3 scripts/serve.py
```

Open http://127.0.0.1:8080. The committed SQLite database is ready to use. Builds export a versioned dashboard snapshot for fast loading; each deployment publishes the updated data.

Install pipeline dependencies with `uv sync --frozen`.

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

## Checks and recovery

CI runs on pushes to `main` and pull requests; checks use the committed dataset
and mocked pipeline calls, with no paid API requests. Run `npm ci && npm test`,
then `npx playwright install chromium && npm run test:browser` for browser and
accessibility checks. Python checks use `.venv/bin/python tests/test_database.py`,
`tests/test_pipeline.py`, and `tests/test_recovery.py`.

The app includes publication freshness, retryable loading, methodology help,
and keyboard-accessible controls. See [database recovery](docs/recovery.md)
for validated rollback and backups. To enforce CI before merging, configure a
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
uv sync --project evaluation --frozen
uv run --project evaluation python evaluation/grounded.py report
```

To repeat the experiment, install Ollama, run `ollama pull qwen3:8b`, start
`ollama serve`, and set `OPENAI_API_KEY` in the root `.env`. Then run:

```sh
mkdir -p evaluation/.runtime
curl -fL https://huggingface.co/Qwen/Qwen3-8B/resolve/main/tokenizer.json -o evaluation/.runtime/tokenizer.json
uv run --project evaluation python evaluation/grounded.py all
```

Research and generation use the paid OpenAI API; judging runs locally. The runner
resumes cached work without changing app data. For a fresh run, use a separate
checkout without caches and preserve the supplied results. Original article-body
caches are ignored by Git; share them separately to reuse identical evidence.
Fresh retrieval and model outputs may differ.
