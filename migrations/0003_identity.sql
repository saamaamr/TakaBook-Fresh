CREATE TABLE google_users (
  subject TEXT NOT NULL PRIMARY KEY,
  owner TEXT UNIQUE NOT NULL
);
CREATE TABLE sessions (
  hash TEXT NOT NULL PRIMARY KEY,
  owner TEXT NOT NULL,
  expires INTEGER NOT NULL
);
CREATE INDEX sessions_expiry ON sessions(expires);
CREATE INDEX devices_owner ON devices(owner);
