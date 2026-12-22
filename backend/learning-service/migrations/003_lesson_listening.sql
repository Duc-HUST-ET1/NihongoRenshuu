ALTER TABLE lessons ADD COLUMN listening_json TEXT CHECK (
  CASE
    WHEN listening_json IS NULL THEN 1
    WHEN json_valid(listening_json) THEN json_type(listening_json) = 'object'
    ELSE 0
  END
);
