# Penta Bot — Privacy Policy

**Effective date:** 16 December 2026  
**Developer:** gwfranklin  
**Contact:** george.franklin66@gmail.com

> The website shows this policy at `/privacy` (`web/src/pages/Privacy.tsx`).
> Keep the two in sync when either changes.

---

## 1. Overview

This policy explains what data **Penta Bot** ("the Bot", "we") collects, why,
and how long it is kept. It covers the Discord bot and the Penta Bot website,
including the page you use to link your League of Legends account.

---

## 2. Data we collect

### When you link your League account

You sign in with Discord and grant the `identify` and `connections` scopes. We
then:

- store your **Discord user ID** and **Discord username**;
- read your list of Discord connections **once**, to find your League of
  Legends connection, and store only its **Riot ID** (name and tag);
- send that Riot ID to the Riot Games API to look up your **PUUID** (Riot's
  account identifier), and store it.

We don't store your Discord access token, your email address or any of your
other connections.

### Game data, for linked members

When a linked member plays an ARAM game, we fetch the match from the Riot Games
API and store:

- the **match ID**;
- **pentakills**, **snowballs hit** and **snowballs missed**;
- **stolen pentakills**: the match ID, which linked member took the kill, which
  linked member it was taken from, and when in the game it happened.

### Discord activity (presence)

The Bot receives the online status and activity of members in servers it has
been added to. It uses this only to notice when a linked member starts or
finishes a League of Legends ARAM game. While that game is being tracked, the
member's Discord ID, PUUID, Discord party ID and the time they joined the lobby
are kept in a cache. We don't store presence for members who haven't linked an
account, though their Discord ID and username can appear in logs (see below).

### Messages

The Bot reads messages in channels it can see, to spot commands that start with
`!`. It doesn't store messages. When you run a command, we log the command name,
its arguments, and your Discord ID and username.

### Logs

Operational logs can contain Discord IDs, usernames, Riot IDs, PUUIDs, match IDs
and party IDs. We use them to run and fix the Bot.

---

## 3. Data we don't collect

- The content of your messages, other than the command lines described above
- Discord access tokens, passwords or email addresses
- Payment details
- Any Discord connection other than League of Legends

---

## 4. How we use your data

- To track the ARAM games of linked members and work out their stats
- To answer commands. Stats are visible to other members of the server: for
  example, anyone can run `!history @you` to see your combined K/D/A, and
  `!leaderboard` lists stats for linked members.
- To keep the Bot running, secure and fixed

We don't use your data for advertising, and we don't sell it.

---

## 5. Legal basis (UK GDPR)

- **Contract:** to provide the service you asked for when you linked your
  account.
- **Legitimate interests:** to run, secure and improve the Bot, including
  reading activity and messages in servers that added it.

---

## 6. Who processes your data

We don't sell or share your data. These providers process it to run the Bot,
each under its own privacy policy:

- **Discord**: sign-in, messages and activity
- **Riot Games**: we send Riot IDs and PUUIDs to the Riot Games API to fetch
  account and match data
- **Railway**: hosts the Bot, its website, the activity cache and logs
- **Neon**: hosts the Postgres database

Some of these providers may process data outside the United Kingdom.

---

## 7. How long we keep it

- **Account and game data:** until you ask us to delete it, or the Bot shuts
  down.
- **Activity cache:** used only while a game is tracked; it holds your Discord
  ID, PUUID, party ID and the time you joined the lobby.
- **Logs:** kept for the hosting provider's log retention period.

---

## 8. Deleting your data and your rights

To have your data deleted, email george.franklin66@gmail.com from an address we
can verify, or tell us your Discord username. We'll delete your account record,
and with it your game stats and stolen-penta records, within **30 days** of
verifying the request.

Under UK GDPR you have the right to:

- access your data
- correct it
- have it deleted
- object to or restrict how we process it
- receive a copy in a portable format

You can also complain to the UK Information Commissioner's Office
(ico.org.uk).

---

## 9. Security

- Connections to Discord, Riot Games and the database are encrypted (TLS).
- The database is encrypted at rest by Neon.
- Secrets such as API keys are kept as environment variables in the hosting
  provider, not in the source code.

---

## 10. Children

You must meet Discord's minimum age to use the Bot.

---

## 11. Changes to this policy

When this policy changes, we'll update the effective date above.

---

## 12. Contact

For privacy questions or requests: george.franklin66@gmail.com
