CREATE TABLE lessons (
  id TEXT PRIMARY KEY NOT NULL,
  title TEXT NOT NULL,
  skill TEXT NOT NULL,
  level TEXT NOT NULL,
  topic TEXT NOT NULL,
  japanese TEXT NOT NULL,
  reading TEXT NOT NULL,
  meaning TEXT NOT NULL,
  detail TEXT NOT NULL,
  examples_json TEXT NOT NULL CHECK (
    CASE WHEN json_valid(examples_json)
      THEN json_type(examples_json) = 'array'
      ELSE 0
    END
  )
) STRICT;

CREATE TABLE questions (
  id TEXT PRIMARY KEY NOT NULL,
  lesson_id TEXT NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  position INTEGER NOT NULL CHECK (position >= 1),
  prompt TEXT NOT NULL,
  options_json TEXT NOT NULL CHECK (
    CASE WHEN json_valid(options_json)
      THEN json_type(options_json) = 'array' AND json_array_length(options_json) >= 2
      ELSE 0
    END
  ),
  answer INTEGER NOT NULL CHECK (
    CASE WHEN json_valid(options_json)
      THEN answer >= 0 AND answer < json_array_length(options_json)
      ELSE 0
    END
  ),
  explanation TEXT NOT NULL,
  UNIQUE (lesson_id, position)
) STRICT;

-- JSON array shape/range are CHECK constraints; each option must also be text.
CREATE TRIGGER questions_options_insert
BEFORE INSERT ON questions
WHEN json_valid(NEW.options_json)
BEGIN
  SELECT CASE WHEN EXISTS (
    SELECT 1 FROM json_each(NEW.options_json)
    WHERE type <> 'text' OR length(trim(value)) = 0
  ) THEN RAISE(ABORT, 'Question options must be non-empty strings') END;
END;

CREATE TRIGGER questions_options_update
BEFORE UPDATE OF options_json ON questions
WHEN json_valid(NEW.options_json)
BEGIN
  SELECT CASE WHEN EXISTS (
    SELECT 1 FROM json_each(NEW.options_json)
    WHERE type <> 'text' OR length(trim(value)) = 0
  ) THEN RAISE(ABORT, 'Question options must be non-empty strings') END;
END;
