PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS countries (
 id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, region TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS update_batches (
 id INTEGER PRIMARY KEY, reporting_week TEXT NOT NULL, fingerprint TEXT NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('downloading','processing','generating_news','ready','failed')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, published_at TEXT,
 metadata_json TEXT NOT NULL DEFAULT '{}', error TEXT
);
CREATE TABLE IF NOT EXISTS source_files (
 id INTEGER PRIMARY KEY, batch_id INTEGER NOT NULL REFERENCES update_batches(id) ON DELETE CASCADE,
 region TEXT NOT NULL, filename TEXT NOT NULL, sha256 TEXT NOT NULL, bytes INTEGER NOT NULL,
 reporting_week TEXT NOT NULL, UNIQUE(batch_id,region)
);
CREATE TABLE IF NOT EXISTS weekly_stats (
 batch_id INTEGER NOT NULL REFERENCES update_batches(id) ON DELETE CASCADE,
 country_id INTEGER NOT NULL REFERENCES countries(id), week TEXT NOT NULL,
 fatalities INTEGER CHECK(fatalities>=0), events INTEGER CHECK(events>=0),
 event_breakdown_json TEXT, has_source_records INTEGER NOT NULL CHECK(has_source_records IN (0,1)),
 PRIMARY KEY(batch_id,country_id,week),
 CHECK((fatalities IS NULL AND events IS NULL) OR (fatalities IS NOT NULL AND events IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS stats_by_week ON weekly_stats(batch_id,week,fatalities DESC);
CREATE TABLE IF NOT EXISTS country_briefs (
 id INTEGER PRIMARY KEY, batch_id INTEGER NOT NULL REFERENCES update_batches(id) ON DELETE CASCADE,
 country_id INTEGER NOT NULL REFERENCES countries(id), week TEXT NOT NULL,
 summary TEXT NOT NULL, summary_sources_json TEXT NOT NULL, model TEXT NOT NULL,
 generated_at TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('ready','no_articles')),
 UNIQUE(batch_id,country_id,week)
);
CREATE TABLE IF NOT EXISTS news_articles (
 id INTEGER PRIMARY KEY, brief_id INTEGER NOT NULL REFERENCES country_briefs(id) ON DELETE CASCADE,
 headline TEXT NOT NULL, publisher TEXT NOT NULL, publication_date TEXT NOT NULL,
 url TEXT NOT NULL CHECK(url LIKE 'https://%'), display_order INTEGER NOT NULL CHECK(display_order BETWEEN 1 AND 5),
 UNIQUE(brief_id,url), UNIQUE(brief_id,display_order)
);
CREATE TRIGGER IF NOT EXISTS ready_requires_sources BEFORE UPDATE OF status ON update_batches
WHEN NEW.status='ready'
BEGIN
 SELECT CASE WHEN (SELECT COUNT(*) FROM source_files WHERE batch_id=NEW.id)!=6
 OR EXISTS(SELECT 1 FROM source_files WHERE batch_id=NEW.id AND reporting_week!=NEW.reporting_week)
 THEN RAISE(ABORT,'Six matching regional files required') END;
END;
CREATE TABLE IF NOT EXISTS country_trend_stats (
 batch_id INTEGER NOT NULL REFERENCES update_batches(id) ON DELETE CASCADE,
 country_id INTEGER NOT NULL REFERENCES countries(id), week TEXT NOT NULL,
 event_counts_json TEXT NOT NULL, admin_complete INTEGER NOT NULL CHECK(admin_complete IN (0,1)),
 PRIMARY KEY(batch_id,country_id,week)
);
CREATE TABLE IF NOT EXISTS province_stats (
 batch_id INTEGER NOT NULL REFERENCES update_batches(id) ON DELETE CASCADE,
 country_id INTEGER NOT NULL REFERENCES countries(id), week TEXT NOT NULL,
 province TEXT NOT NULL, events INTEGER NOT NULL CHECK(events>0),
 PRIMARY KEY(batch_id,country_id,week,province)
);
