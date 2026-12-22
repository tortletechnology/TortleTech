CREATE TABLE IF NOT EXISTS sites (
  url TEXT PRIMARY KEY,
  host TEXT NOT NULL,
  title TEXT,
  source TEXT,
  verified_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sites_host ON sites(host);

CREATE TABLE IF NOT EXISTS rejected (
  url TEXT PRIMARY KEY,
  reason TEXT,
  rejected_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS seen (
  ip TEXT NOT NULL,
  host TEXT NOT NULL,
  url TEXT NOT NULL,
  seen_at BIGINT NOT NULL,
  PRIMARY KEY (ip, host)
);

CREATE TABLE IF NOT EXISTS candidates (
  url TEXT PRIMARY KEY,
  source TEXT,
  added_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_seen_ip ON seen(ip);
