-- When a lesson saved for review should come back. `stage` counts the times it was remembered in
-- a row and `due_on` is a day in the learner's own calendar. Both stay empty until the first
-- rating, and removing the lesson from the list removes its schedule with it.
ALTER TABLE study_lessons ADD COLUMN stage INTEGER CHECK (stage BETWEEN 0 AND 5);
ALTER TABLE study_lessons ADD COLUMN due_on TEXT CHECK (
  (due_on IS NULL) = (stage IS NULL)
  AND (due_on IS NULL OR (list = 'review' AND due_on GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'))
);
