CREATE TABLE attempts_with_mock (
  user_id TEXT NOT NULL,
  id TEXT NOT NULL,
  attempt_type TEXT NOT NULL CHECK (attempt_type IN ('lesson', 'mixed', 'mock')),
  lesson_id TEXT,
  submitted_at INTEGER NOT NULL,
  attempt_json TEXT NOT NULL CHECK (
    CASE WHEN json_valid(attempt_json) THEN json_type(attempt_json) = 'object' ELSE 0 END
  ),
  CHECK (
    (attempt_type = 'lesson' AND lesson_id IS NOT NULL AND lesson_id IN ('k1', 'k2', 'v1', 'g1', 'r1', 'l1'))
    OR (attempt_type IN ('mixed', 'mock') AND lesson_id IS NULL)
  ),
  PRIMARY KEY (user_id, id)
) STRICT;

INSERT INTO attempts_with_mock (user_id, id, attempt_type, lesson_id, submitted_at, attempt_json)
SELECT user_id, id, attempt_type, lesson_id, submitted_at, attempt_json FROM attempts;

DROP TABLE attempts;
ALTER TABLE attempts_with_mock RENAME TO attempts;

CREATE INDEX attempts_history ON attempts (user_id, lesson_id, submitted_at DESC, id DESC);
CREATE INDEX attempts_account_history ON attempts (user_id, submitted_at DESC, id DESC);
