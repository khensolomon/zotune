-- The right spelling of a word editors labelled a misspelling (Searches):
-- the page of the misspelt word then says "written …" and links there
-- (GET /api/searches/meant). Always a headword, as its spelling is shown.
ALTER TABLE search_marks ADD COLUMN means TEXT CHECK (means IS NULL OR length(means) BETWEEN 1 AND 120);
