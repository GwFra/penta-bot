-- Removes duplicate steals left by reprocessed matches so 0002 can add the
-- unique constraint. Keeps the lowest id of each duplicate group.
DELETE FROM "stolen_pentas" a
USING "stolen_pentas" b
WHERE a."match_id" = b."match_id"
	AND a."stolen_by" = b."stolen_by"
	AND a."stolen_from" = b."stolen_from"
	AND a."game_timestamp" = b."game_timestamp"
	AND a."id" > b."id";
