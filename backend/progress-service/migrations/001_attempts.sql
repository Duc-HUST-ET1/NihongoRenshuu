CREATE TABLE attempts (
  user_id TEXT NOT NULL,
  id TEXT NOT NULL,
  lesson_id TEXT NOT NULL CHECK (lesson_id = 'k1'),
  submitted_at INTEGER NOT NULL,
  attempt_json TEXT NOT NULL CHECK (
    CASE WHEN json_valid(attempt_json) THEN json_type(attempt_json) = 'object' ELSE 0 END
  ),
  PRIMARY KEY (user_id, id)
) STRICT;

CREATE INDEX attempts_history ON attempts (user_id, lesson_id, submitted_at DESC, id DESC);
