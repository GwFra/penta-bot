import { requireEnv } from "../src/config.ts";
import { createRiotClient } from "../src/riot/client.ts";

const riot = createRiotClient({
  apiKey: requireEnv("RIOT_API_KEY"),
  regionalBaseUrl: requireEnv("RIOT_BASE_API"),
});
const puuid = requireEnv("DEV_PUUID");
const matchIds = await riot.getMatchIds(puuid, 1);
console.log("matches result:", matchIds);

// Obtains the latest match
const [matchId] = matchIds;
const matchData = await riot.getMatch(matchId);
const timeline = await riot.getTimeline(matchId);
console.log(matchData.info.participants[0].participantId);
console.log(matchData.info.participants[2].participantId);
console.log(matchData.info.participants[4].participantId);
// console.log(timeline.info.frames[0]);
// console.log(timeline.info.frames[2]);
// console.log(timeline.info.frames[15]);

process.exit(0);
