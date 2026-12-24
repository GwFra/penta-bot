// Minimal shapes for the parts of Riot's API responses this bot actually
// reads - not a full mapping of match-v5/spectator-v5's schemas.

export interface RiotAccount {
  puuid: string;
}

// spectator-v5 active game. gameQueueConfigId is the queue (450 = ARAM,
// 2400 = ARAM: Mayhem, 0 = custom); gameId becomes the match-v5 id via toMatchId.
export interface ActiveGame {
  gameId: number;
  gameQueueConfigId: number;
  // Epoch ms; 0 while the game is still loading.
  gameStartTime?: number;
  participants: ActiveGameParticipant[];
  [key: string]: unknown;
}

export interface ActiveGameParticipant {
  puuid: string;
  teamId: number;
  [key: string]: unknown;
}

export interface RiotChallenges {
  poroExplosions: number;
  snowballsHit: number;
  [key: string]: unknown;
}

export interface RiotParticipant {
  puuid: string;
  participantId: number;
  teamId: number;
  summonerName: string;
  championId: number;
  championName: string;
  win: boolean;
  kills: number;
  deaths: number;
  assists: number;
  summoner1Id: number;
  summoner1Casts: number;
  summoner2Id: number;
  summoner2Casts: number;
  doubleKills: number;
  tripleKills: number;
  quadraKills: number;
  pentaKills: number;
  largestMultiKill: number;
  largestKillingSpree: number;
  challenges: RiotChallenges;
  [key: string]: unknown;
}

export interface RiotMatch {
  info: {
    // Same ids as the spectator API's gameQueueConfigId.
    queueId?: number;
    // Epoch ms the game started (after loading).
    gameStartTimestamp: number;
    // Seconds, for matches on patch 11.20 and later (all we ever see).
    gameDuration: number;
    // e.g. "15.24.734.7485" - the patch is the first two parts.
    gameVersion: string;
    participants: RiotParticipant[];
    [key: string]: unknown;
  };
}

export interface RiotTimelineEvent {
  type: string;
  killerId: number;
  timestamp: number;
  [key: string]: unknown;
}

export interface RiotTimelineFrame {
  events: RiotTimelineEvent[];
  [key: string]: unknown;
}

// Timeline participants only carry participantId/puuid - teamId lives on
// the match's own participants list, not the timeline's.
export interface RiotTimelineParticipant {
  participantId: number;
  puuid: string;
}

export interface RiotMatchTimeline {
  info: {
    frames: RiotTimelineFrame[];
    participants: RiotTimelineParticipant[];
  };
}
