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
    CASE WHEN json_valid(examples_json) THEN json_type(examples_json) = 'array' ELSE 0 END
  ),
  listening_json TEXT NOT NULL CHECK (
    CASE WHEN json_valid(listening_json) THEN json_type(listening_json) = 'object' ELSE 0 END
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
