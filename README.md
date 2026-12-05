# Conflicted

An interactive ACLED dashboard with weekly fatality statistics, a world map,
and AI news briefs for each week's top five fatality countries.

## Structure

- `app/`: frontend (`src/`), API, SQLite database, and Vercel configuration
- `scripts/`: downloads, imports, news generation, and local preview
- `tests/`: Python and JavaScript checks
- `data/`: source Excel files
- `.github/workflows/`: scheduled updates

## Run locally

```sh
python3 scripts/serve.py
```

Open http://127.0.0.1:8080. The committed SQLite database is ready to use.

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
