CREATE TABLE IF NOT EXISTS team_members (
 email TEXT PRIMARY KEY,
 name TEXT NOT NULL,
 role TEXT NOT NULL CHECK (role IN ('operator','viewer')),
 active INTEGER NOT NULL DEFAULT 1,
 updated TEXT NOT NULL
);
