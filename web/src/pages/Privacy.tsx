// Keep in sync with PRIVACY_POLICY.md at the repo root.
import { LegalDocument, type LegalSection } from "@/components/LegalDocument";
import { CONTACT_EMAIL } from "@/lib/site";

const email = <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>;

const SECTIONS: LegalSection[] = [
  {
    heading: "Overview",
    body: (
      <p>
        This policy explains what data <strong>Penta Bot</strong> ("the Bot",
        "we") collects, why, and how long it is kept. It covers the Discord bot
        and this website, including the page you use to link your League of
        Legends account.
      </p>
    ),
  },
  {
    heading: "Data we collect",
    body: (
      <>
        <h3>When you link your League account</h3>
        <p>
          You sign in with Discord and grant the <code>identify</code> and{" "}
          <code>connections</code> scopes. We then:
        </p>
        <ul>
          <li>
            store your <strong>Discord user ID</strong> and{" "}
            <strong>Discord username</strong>;
          </li>
          <li>
            read your list of Discord connections <strong>once</strong>, to find
            your League of Legends connection, and store only its{" "}
            <strong>Riot ID</strong> (name and tag);
          </li>
          <li>
            send that Riot ID to the Riot Games API to look up your{" "}
            <strong>PUUID</strong> (Riot's account identifier), and store it.
          </li>
        </ul>
        <p>
          We don't store your Discord access token, your email address or any of
          your other connections.
        </p>

        <h3>Game data, for linked members</h3>
        <p>
          When a linked member plays an ARAM game, we fetch the match from the
          Riot Games API and store:
        </p>
        <ul>
          <li>
            the <strong>match ID</strong>;
          </li>
          <li>
            <strong>pentakills</strong>, <strong>snowballs hit</strong> and{" "}
            <strong>snowballs missed</strong>;
          </li>
          <li>
            <strong>stolen pentakills</strong>: the match ID, which linked
            member took the kill, which linked member it was taken from, and
            when in the game it happened.
          </li>
        </ul>

        <h3>Discord activity (presence)</h3>
        <p>
          The Bot receives the online status and activity of members in servers
          it has been added to. It uses this only to notice when a linked member
          starts or finishes a League of Legends ARAM game. While that game is
          being tracked, the member's Discord ID, PUUID, Discord party ID and
          the time they joined the lobby are kept in a cache. We don't store
          presence for members who haven't linked an account, though their
          Discord ID and username can appear in logs (see below).
        </p>

        <h3>Messages</h3>
        <p>
          The Bot reads messages in channels it can see, to spot commands that
          start with <code>!</code>. It doesn't store messages. When you run a
          command, we log the command name, its arguments, and your Discord ID
          and username.
        </p>

        <h3>Logs</h3>
        <p>
          Operational logs can contain Discord IDs, usernames, Riot IDs, PUUIDs,
          match IDs and party IDs. We use them to run and fix the Bot.
        </p>
      </>
    ),
  },
  {
    heading: "Data we don't collect",
    body: (
      <ul>
        <li>
          The content of your messages, other than the command lines described
          above
        </li>
        <li>Discord access tokens, passwords or email addresses</li>
        <li>Payment details</li>
        <li>Any Discord connection other than League of Legends</li>
      </ul>
    ),
  },
  {
    heading: "How we use your data",
    body: (
      <>
        <ul>
          <li>
            To track the ARAM games of linked members and work out their stats
          </li>
          <li>
            To answer commands. Stats are visible to other members of the
            server: for example, anyone can run <code>!history @you</code> to
            see your combined K/D/A, and <code>!leaderboard</code> lists stats
            for linked members.
          </li>
          <li>To keep the Bot running, secure and fixed</li>
        </ul>
        <p>We don't use your data for advertising, and we don't sell it.</p>
      </>
    ),
  },
  {
    heading: "Legal basis (UK GDPR)",
    body: (
      <ul>
        <li>
          <strong>Contract:</strong> to provide the service you asked for when
          you linked your account.
        </li>
        <li>
          <strong>Legitimate interests:</strong> to run, secure and improve the
          Bot, including reading activity and messages in servers that added it.
        </li>
      </ul>
    ),
  },
  {
    heading: "Who processes your data",
    body: (
      <>
        <p>
          We don't sell or share your data. These providers process it to run
          the Bot, each under its own privacy policy:
        </p>
        <ul>
          <li>
            <strong>Discord</strong>: sign-in, messages and activity
          </li>
          <li>
            <strong>Riot Games</strong>: we send Riot IDs and PUUIDs to the Riot
            Games API to fetch account and match data
          </li>
          <li>
            <strong>Railway</strong>: hosts the Bot, this website, the activity
            cache and logs
          </li>
          <li>
            <strong>Neon</strong>: hosts the Postgres database
          </li>
        </ul>
        <p>
          Some of these providers may process data outside the United Kingdom.
        </p>
      </>
    ),
  },
  {
    heading: "How long we keep it",
    body: (
      <ul>
        <li>
          <strong>Account and game data:</strong> until you ask us to delete it,
          or the Bot shuts down.
        </li>
        <li>
          <strong>Activity cache:</strong> used only while a game is tracked; it
          holds your Discord ID, PUUID, party ID and the time you joined the
          lobby.
        </li>
        <li>
          <strong>Logs:</strong> kept for the hosting provider's log retention
          period.
        </li>
      </ul>
    ),
  },
  {
    heading: "Deleting your data and your rights",
    body: (
      <>
        <p>
          To have your data deleted, email {email} from an address we can
          verify, or tell us your Discord username. We'll delete your account
          record, and with it your game stats and stolen-penta records, within{" "}
          <strong>30 days</strong> of verifying the request.
        </p>
        <p>Under UK GDPR you have the right to:</p>
        <ul>
          <li>access your data</li>
          <li>correct it</li>
          <li>have it deleted</li>
          <li>object to or restrict how we process it</li>
          <li>receive a copy in a portable format</li>
        </ul>
        <p>
          You can also complain to the UK Information Commissioner's Office (
          <a href="https://ico.org.uk">ico.org.uk</a>).
        </p>
      </>
    ),
  },
  {
    heading: "Security",
    body: (
      <ul>
        <li>
          Connections to Discord, Riot Games and the database are encrypted
          (TLS).
        </li>
        <li>The database is encrypted at rest by Neon.</li>
        <li>
          Secrets such as API keys are kept as environment variables in the
          hosting provider, not in the source code.
        </li>
      </ul>
    ),
  },
  {
    heading: "Children",
    body: <p>You must meet Discord's minimum age to use the Bot.</p>,
  },
  {
    heading: "Changes to this policy",
    body: (
      <p>When this policy changes, we'll update the effective date above.</p>
    ),
  },
  {
    heading: "Contact",
    body: <p>For privacy questions or requests: {email}</p>,
  },
];

export function Privacy() {
  return (
    <LegalDocument
      title="Privacy Policy"
      effectiveDate="16 December 2026"
      sections={SECTIONS}
    />
  );
}
