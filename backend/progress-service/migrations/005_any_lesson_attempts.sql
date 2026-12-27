-- Lessons are added by content alone, so the table checks the shape of a lesson ID
-- (a skill prefix and a number) instead of listing every lesson.
CREATE TABLE attempts_any_lesson (
  user_id TEXT NOT NULL,
  id TEXT NOT NULL,
  attempt_type TEXT NOT NULL CHECK (attempt_type IN ('lesson', 'mixed', 'mock')),
  lesson_id TEXT,
  submitted_at INTEGER NOT NULL,
  attempt_json TEXT NOT NULL CHECK (
    CASE WHEN json_valid(attempt_json) THEN json_type(attempt_json) = 'object' ELSE 0 END
  ),
  CHECK (
    (attempt_type = 'lesson' AND lesson_id IS NOT NULL
      AND lesson_id GLOB '[kvgrl][1-9]*' AND substr(lesson_id, 2) NOT GLOB '*[^0-9]*')
    OR (attempt_type IN ('mixed', 'mock') AND lesson_id IS NULL)
  ),
  PRIMARY KEY (user_id, id)
) STRICT;

INSERT INTO attempts_any_lesson (user_id, id, attempt_type, lesson_id, submitted_at, attempt_json)
SELECT user_id, id, attempt_type, lesson_id, submitted_at, attempt_json FROM attempts;

DROP TABLE attempts;
ALTER TABLE attempts_any_lesson RENAME TO attempts;

CREATE INDEX attempts_history ON attempts (user_id, lesson_id, submitted_at DESC, id DESC);
CREATE INDEX attempts_account_history ON attempts (user_id, submitted_at DESC, id DESC);
