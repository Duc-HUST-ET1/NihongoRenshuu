CREATE TABLE attempts_n5 (
  user_id TEXT NOT NULL,
  id TEXT NOT NULL,
  lesson_id TEXT NOT NULL CHECK (lesson_id IN ('k1', 'k2', 'v1', 'g1', 'r1', 'l1')),
  submitted_at INTEGER NOT NULL,
  attempt_json TEXT NOT NULL CHECK (
    CASE WHEN json_valid(attempt_json) THEN json_type(attempt_json) = 'object' ELSE 0 END
  ),
  PRIMARY KEY (user_id, id)
) STRICT;

INSERT INTO attempts_n5 (user_id, id, lesson_id, submitted_at, attempt_json)
SELECT user_id, id, lesson_id, submitted_at, attempt_json FROM attempts;

DROP TABLE attempts;
ALTER TABLE attempts_n5 RENAME TO attempts;

CREATE INDEX attempts_history ON attempts (user_id, lesson_id, submitted_at DESC, id DESC);
CREATE INDEX attempts_account_history ON attempts (user_id, submitted_at DESC, id DESC);
