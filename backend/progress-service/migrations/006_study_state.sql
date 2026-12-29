-- What a learner has marked as learned and saved for review. `sequence` keeps the order in
-- which lessons were added, which the web uses to show the newest first.
CREATE TABLE study_lessons (
  sequence INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  list TEXT NOT NULL CHECK (list IN ('learned', 'review')),
  lesson_id TEXT NOT NULL CHECK (
    lesson_id GLOB '[kvgrl][1-9]*' AND substr(lesson_id, 2) NOT GLOB '*[^0-9]*'
  ),
  UNIQUE (user_id, list, lesson_id)
) STRICT;

CREATE TABLE study_settings (
  user_id TEXT PRIMARY KEY NOT NULL,
  settings_json TEXT NOT NULL CHECK (
    CASE WHEN json_valid(settings_json) THEN json_type(settings_json) = 'object' ELSE 0 END
  )
) STRICT;
