// Keep in sync with TERMS_OF_SERVICE.md at the repo root.
import { LegalDocument, type LegalSection } from "@/components/LegalDocument";
import { CONTACT_EMAIL, GITHUB_URL, RIOT_NOTICE } from "@/lib/site";

const email = <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>;

const SECTIONS: LegalSection[] = [
  {
    heading: "Acceptance",
    body: (
      <p>
        By adding <strong>Penta Bot</strong> ("the Bot") to a Discord server,
        linking your account, or using its commands or website, you agree to
        these terms. If you don't agree, stop using the Bot and remove it from
        any server you added it to.
      </p>
    ),
  },
  {
    heading: "The service",
    body: (
      <>
        <p>Penta Bot is a Discord bot for League of Legends ARAM games. It:</p>
        <ul>
          <li>
            tracks ARAM games of members who have linked their League account,
            using their Discord activity;
          </li>
          <li>
            analyses finished matches through the Riot Games API for pentakills,
            stolen pentakills and snowball stats;
          </li>
          <li>
            answers <code>!</code> commands such as <code>!history</code> and{" "}
            <code>!leaderboard</code>;
          </li>
          <li>
            provides this website for adding the Bot and linking your League
            account.
          </li>
        </ul>
        <p>Features may change, and some may be in progress.</p>
      </>
    ),
  },
  {
    heading: "Eligibility",
    body: (
      <p>
        You must follow Discord's Terms of Service and meet Discord's minimum
        age. You must also follow Riot Games' Terms of Service for the League
        account you link.
      </p>
    ),
  },
  {
    heading: "Your responsibilities",
    body: (
      <ul>
        <li>Use the Bot within Discord's and Riot Games' rules.</li>
        <li>Only link a League account that is yours.</li>
        <li>
          Server administrators who add the Bot are responsible for who can use
          it in their server, and for letting members know it reads activity and
          messages in the channels it can see.
        </li>
      </ul>
    ),
  },
  {
    heading: "Prohibited use",
    body: (
      <>
        <p>You may not:</p>
        <ul>
          <li>disrupt or overload the Bot or its infrastructure;</li>
          <li>get around rate limits or security measures;</li>
          <li>use the Bot to harass others or for anything unlawful;</li>
          <li>
            use the Bot, or data from it, in a way that breaks Riot Games' or
            Discord's policies.
          </li>
        </ul>
      </>
    ),
  },
  {
    heading: "Your data",
    body: (
      <p>
        What we collect and how we use it is described in the{" "}
        <a href="/privacy">Privacy Policy</a>.
      </p>
    ),
  },
  {
    heading: "Intellectual property",
    body: (
      <>
        <p>
          The Bot's source code is published under the MIT License (see{" "}
          <a href={`${GITHUB_URL}/blob/main/LICENSE`}>LICENSE</a> in the
          repository).
        </p>
        <p>{RIOT_NOTICE}</p>
      </>
    ),
  },
  {
    heading: "Third-party services",
    body: (
      <p>
        The Bot relies on Discord, the Riot Games API, Railway (hosting) and
        Neon (database). Each has its own terms, and the Bot may stop working if
        any of them are unavailable or change.
      </p>
    ),
  },
  {
    heading: "Availability",
    body: (
      <p>
        The Bot is provided <strong>"as is"</strong> and{" "}
        <strong>"as available"</strong>, without warranties of any kind. We
        don't guarantee uptime, or that stats are complete or accurate.
      </p>
    ),
  },
  {
    heading: "Limitation of liability",
    body: (
      <>
        <p>
          To the fullest extent the law allows, the developer isn't liable for:
        </p>
        <ul>
          <li>lost data;</li>
          <li>downtime;</li>
          <li>indirect or consequential losses;</li>
          <li>lost profits or revenue.</li>
        </ul>
      </>
    ),
  },
  {
    heading: "Ending use",
    body: (
      <p>
        You can stop using the Bot at any time by removing it from your server,
        and ask for your data to be deleted as described in the{" "}
        <a href="/privacy">Privacy Policy</a>. We may stop providing the Bot, or
        block its use in any server, at any time.
      </p>
    ),
  },
  {
    heading: "Changes to these terms",
    body: (
      <p>
        When these terms change, we'll update the effective date above.
        Continuing to use the Bot after a change means you accept the new terms.
      </p>
    ),
  },
  {
    heading: "Governing law",
    body: (
      <p>
        These terms are governed by the laws of{" "}
        <strong>England and Wales, United Kingdom</strong>.
      </p>
    ),
  },
  {
    heading: "Contact",
    body: <p>For questions about these terms: {email}</p>,
  },
];

export function Terms() {
  return (
    <LegalDocument
      title="Terms of Service"
      effectiveDate="16 December 2026"
      sections={SECTIONS}
    />
  );
}
