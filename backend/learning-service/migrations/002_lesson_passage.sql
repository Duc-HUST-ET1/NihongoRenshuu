ALTER TABLE lessons ADD COLUMN passage TEXT CHECK (passage IS NULL OR length(trim(passage)) > 0);
