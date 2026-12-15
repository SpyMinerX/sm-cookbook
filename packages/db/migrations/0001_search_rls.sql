-- Search document, typo-tolerant title search, ownership integrity and row-level security.

-- pg_trgm speeds up the title ILIKE fallback. Managed Postgres may not allow extensions:
-- in that case search still works, only without the trigram index.
DO $$
BEGIN
  CREATE EXTENSION IF NOT EXISTS pg_trgm;
  EXECUTE 'CREATE INDEX IF NOT EXISTS recipes_title_trgm_idx ON recipes USING gin (title gin_trgm_ops)';
EXCEPTION WHEN insufficient_privilege OR undefined_file OR feature_not_supported THEN
  RAISE NOTICE 'pg_trgm unavailable (%), skipping trigram index', SQLERRM;
END $$;
--> statement-breakpoint

-- Child rows must belong to the same user as their recipe (an FK alone ignores RLS).
ALTER TABLE recipes ADD CONSTRAINT recipes_id_user_uq UNIQUE (id, user_id);
--> statement-breakpoint
ALTER TABLE ingredients ADD CONSTRAINT ingredients_recipe_owner_fk
  FOREIGN KEY (recipe_id, user_id) REFERENCES recipes (id, user_id) ON DELETE CASCADE;
--> statement-breakpoint
ALTER TABLE steps ADD CONSTRAINT steps_recipe_owner_fk
  FOREIGN KEY (recipe_id, user_id) REFERENCES recipes (id, user_id) ON DELETE CASCADE;
--> statement-breakpoint
ALTER TABLE recipe_notes ADD CONSTRAINT recipe_notes_recipe_owner_fk
  FOREIGN KEY (recipe_id, user_id) REFERENCES recipes (id, user_id) ON DELETE CASCADE;
--> statement-breakpoint

-- Full-text document: title (A), cuisine/tags/ingredients (B), description/author (C), notes (D).
-- 'simple' config: no stemming, so it behaves the same for recipes in any language.
CREATE OR REPLACE FUNCTION recipe_search_doc(r recipes) RETURNS tsvector
LANGUAGE sql STABLE AS $$
  SELECT
    setweight(to_tsvector('simple', coalesce(r.title, '')), 'A') ||
    setweight(to_tsvector('simple', coalesce(r.cuisine, '') || ' ' || array_to_string(r.tags, ' ')), 'B') ||
    setweight(to_tsvector('simple', coalesce(
      (SELECT string_agg(i.item, ' ') FROM ingredients i WHERE i.recipe_id = r.id), '')), 'B') ||
    setweight(to_tsvector('simple', coalesce(r.description, '') || ' ' || coalesce(r.source_author, '')), 'C') ||
    setweight(to_tsvector('simple', coalesce(
      (SELECT string_agg(n.body, ' ') FROM recipe_notes n WHERE n.recipe_id = r.id), '')), 'D')
$$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION recipes_search_trigger() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW.search_tsv := recipe_search_doc(NEW);
  RETURN NEW;
END $$;
--> statement-breakpoint

CREATE TRIGGER recipes_search BEFORE INSERT OR UPDATE ON recipes
  FOR EACH ROW EXECUTE FUNCTION recipes_search_trigger();
--> statement-breakpoint

-- When ingredients or notes change, touch the parent recipe once per statement so its
-- BEFORE UPDATE trigger rebuilds the document.
CREATE OR REPLACE FUNCTION recipes_search_child_trigger() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    UPDATE recipes SET search_tsv = NULL WHERE id IN (SELECT DISTINCT recipe_id FROM old_rows);
  ELSE
    UPDATE recipes SET search_tsv = NULL WHERE id IN (SELECT DISTINCT recipe_id FROM new_rows);
  END IF;
  RETURN NULL;
END $$;
--> statement-breakpoint

CREATE TRIGGER ingredients_search_ins AFTER INSERT ON ingredients
  REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION recipes_search_child_trigger();
--> statement-breakpoint
CREATE TRIGGER ingredients_search_upd AFTER UPDATE ON ingredients
  REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION recipes_search_child_trigger();
--> statement-breakpoint
CREATE TRIGGER ingredients_search_del AFTER DELETE ON ingredients
  REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION recipes_search_child_trigger();
--> statement-breakpoint
CREATE TRIGGER notes_search_ins AFTER INSERT ON recipe_notes
  REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION recipes_search_child_trigger();
--> statement-breakpoint
CREATE TRIGGER notes_search_upd AFTER UPDATE ON recipe_notes
  REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION recipes_search_child_trigger();
--> statement-breakpoint
CREATE TRIGGER notes_search_del AFTER DELETE ON recipe_notes
  REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION recipes_search_child_trigger();
--> statement-breakpoint

-- Row-level security. The API and worker set app.user_id per transaction (see withUser in
-- src/index.ts). FORCE applies the policies to the table owner too. A superuser still bypasses
-- RLS, so run the app as a normal role.
CREATE OR REPLACE FUNCTION app_user_id() RETURNS text
LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('app.user_id', true), '') $$;
--> statement-breakpoint

ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE profiles FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY profiles_owner ON profiles USING (id = app_user_id()) WITH CHECK (id = app_user_id());
--> statement-breakpoint

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['devices', 'recipes', 'ingredients', 'steps', 'recipe_notes', 'import_jobs'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY %I ON %I USING (user_id = app_user_id()) WITH CHECK (user_id = app_user_id())',
      t || '_owner', t);
  END LOOP;
END $$;
