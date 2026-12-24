-- Gives every match already in match_stats or stolen_pentas a placeholder
-- matches row so 0006 can add the match_id foreign keys. Placeholders have
-- only match_id, with processed_at left null (not now()) so they can be
-- found and refetched.
INSERT INTO "matches" ("match_id", "processed_at")
SELECT "match_id", NULL::timestamp with time zone
FROM (
	SELECT "match_id" FROM "match_stats"
	UNION
	SELECT "match_id" FROM "stolen_pentas"
) AS "existing"
ON CONFLICT ("match_id") DO NOTHING;
