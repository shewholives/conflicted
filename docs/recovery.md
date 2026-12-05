# Database recovery

The pipeline stages updates and replaces the published database only after validation.
It retains the two latest ready batches; Git history also stores published database versions.
Recovery does not download workbooks or call OpenAI.

1. In GitHub Actions, temporarily disable **Update ACLED database and news** and wait for any active run to finish. This prevents a scheduled update overwriting the recovery.
2. Pull the latest `main`, then find a known-good database commit:

   ```sh
   git pull --ff-only
   git log --oneline -- app/database/conflicted.db
   ```

3. Replace `GOOD_COMMIT` below with that commit hash. Export the whole snapshot and restore it:

   ```sh
   git show GOOD_COMMIT:app/database/conflicted.db > /tmp/conflicted-good.db
   python3 scripts/restore_database.py --source /tmp/conflicted-good.db
   ```

   The command checks SQLite integrity, six matching sources, and top-five news before replacing anything. It saves the current file as `app/database/conflicted.db.<UTC timestamp>.backup` (ignored by Git). A rejected source leaves the current database untouched.

4. Validate and preview:

   ```sh
   uv sync --frozen
   .venv/bin/python tests/test_database.py
   npm ci
   npm test
   python3 scripts/serve.py
   ```

   Check the reporting week, country totals, and news at http://127.0.0.1:8080.
5. Commit only the restored database and push. Vercel Git integration deploys it:

   ```sh
   git add app/database/conflicted.db
   git commit -m "Restore last known-good dataset"
   git push origin main
   ```

6. Check the live reporting week and API before re-enabling the scheduler. Fix the source/pipeline issue first, or the next update may publish the unwanted data again. Use the same restore command with the saved `.backup` path to undo recovery.

For an urgent app-code rollback, redeploy a known-good deployment in Vercel, then revert the offending Git commit so the next deployment preserves the fix. Do not commit credentials or source workbooks as part of recovery.
