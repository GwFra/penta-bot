// Formats a finished match's analysis as a Discord message. Pure - the
// caller looks up the users and sends it (see features/games/tracking.ts).
import type { User } from "../../infra/db/schema.ts";
import type { MatchResultSummary } from "./analysis.ts";

const MULTIKILL_NAMES = [
  "none",
  "single kill",
  "double kill",
  "triple kill",
  "quadra kill",
  "penta kill",
];

const multikillName = (n: number): string =>
  MULTIKILL_NAMES[Math.min(n, MULTIKILL_NAMES.length - 1)];

// In-game time, e.g. 309000 -> "5:09".
const gameTime = (ms: number): string => {
  const totalSeconds = Math.floor(ms / 1000);
  const seconds = String(totalSeconds % 60).padStart(2, "0");
  return `${Math.floor(totalSeconds / 60)}:${seconds}`;
};

// usersByPuuid: the tracked players' users rows, keyed by puuid. Players are
// shown as mentions; send the message with mentions disabled so nobody is
// pinged for every game. mode is the queue's name, e.g. "ARAM: Mayhem".
export function formatMatchResults(
  matchId: string,
  results: MatchResultSummary[],
  usersByPuuid: Map<string, User>,
  mode = "ARAM",
): string {
  const name = (puuid: string): string => {
    const user = usersByPuuid.get(puuid);
    return user ? `<@${user.discordId}>` : "an unknown player";
  };

  // Each steal is only listed under the player it was stolen from.
  const steals = results.flatMap((r) =>
    r.stolenPentas.map(
      (s) =>
        `🚨 ${name(s.stolenBy)} stole ${name(s.stolenFrom)}'s penta at ` +
        gameTime(s.timestamp),
    ),
  );

  const players = results.map((r) => {
    const puuid = r.discordId ?? "";
    const pentas =
      r.pentaKills > 0
        ? `🏆 ${r.pentaKills} penta${r.pentaKills === 1 ? "" : "s"} · `
        : "";
    return (
      `${name(puuid)}: ${pentas}best streak: ` +
      `${multikillName(r.largestMultiKill)} · snowballs ` +
      `${r.snowballsHit} hit / ${r.snowballsMissed} missed`
    );
  });

  return [`**${mode} results** · \`${matchId}\``, ...steals, ...players].join(
    "\n",
  );
}

// For a game whose match data Riot doesn't publish (ARAM: Mayhem): who
// played and roughly for how long, from what the spectator API showed.
export function formatBasicResults(
  matchId: string,
  mode: string,
  puuids: string[],
  usersByPuuid: Map<string, User>,
  { durationMs }: { durationMs?: number } = {},
): string {
  const names = puuids.map((puuid) => {
    const user = usersByPuuid.get(puuid);
    return user ? `<@${user.discordId}>` : "an unknown player";
  });
  const players =
    names.length > 1
      ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`
      : (names[0] ?? "nobody tracked");
  const length = durationMs
    ? ` for about ${Math.max(1, Math.round(durationMs / 60_000))} min`
    : "";
  return [
    `**${mode}** · \`${matchId}\``,
    `${players} played${length}.`,
    `Riot doesn't share ${mode} match data yet, so there are no pentas or stats for this one.`,
  ].join("\n");
}
