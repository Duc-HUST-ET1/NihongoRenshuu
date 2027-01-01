ALTER TABLE lessons ADD COLUMN words_json TEXT CHECK (
  CASE
    WHEN words_json IS NULL THEN 1
    WHEN json_valid(words_json) THEN json_type(words_json) = 'array' AND json_array_length(words_json) > 0
    ELSE 0
  END
);
