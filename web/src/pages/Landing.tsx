import {
  Crown,
  Gamepad2,
  Link2,
  Plus,
  Radar,
  Snowflake,
  Swords,
  type LucideIcon,
} from "lucide-react";
import { GoldDivider } from "@/components/GoldDivider";
import { PageShell } from "@/components/PageShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { INVITE_PATH, LINK_ACCOUNT_PATH } from "@/lib/site";

interface Feature {
  icon: LucideIcon;
  title: string;
  body: string;
}

const FEATURES: Feature[] = [
  {
    icon: Radar,
    title: "Automatic game tracking",
    body: "No commands to run. When a linked member starts an ARAM, Penta Bot sees it in their Discord activity and groups them with friends in the same lobby.",
  },
  {
    icon: Crown,
    title: "Pentakill detection",
    body: "When the game ends, Penta Bot pulls the match from Riot's API and records every pentakill your party gets.",
  },
  {
    icon: Swords,
    title: "Stolen pentas",
    body: "Four kills in, then a teammate takes the fifth? Penta Bot reads the match timeline to work out who took it.",
  },
  {
    icon: Snowflake,
    title: "Snowball stats",
    body: "Counts every snowball each player hits and misses, so you can settle who has the worst aim.",
  },
];

interface Step {
  icon: LucideIcon;
  title: string;
  body: string;
}

const STEPS: Step[] = [
  {
    icon: Plus,
    title: "Add Penta Bot to your server",
    body: "A server admin adds it with the invite link. It needs to read and send messages in the channels you'll use it in.",
  },
  {
    icon: Link2,
    title: "Link your League account",
    body: "Add League of Legends under Discord Settings → Connections, then sign in with Discord here. Penta Bot only reads your League connection.",
  },
  {
    icon: Gamepad2,
    title: "Play ARAM",
    body: "Keep “Share your activity” turned on in Discord. Penta Bot picks up the game when it starts and analyses it when it ends.",
  },
];

interface Command {
  usage: string;
  description: string;
  inProgress?: boolean;
}

const COMMANDS: Command[] = [
  {
    usage: "!history [@member]",
    description:
      "Your combined K/D/A over your last 10 ARAM games, or another linked member's.",
  },
  {
    usage: "!leaderboard",
    description:
      "Pentas, stolen pentas and missed snowballs for everyone in the server.",
    inProgress: true,
  },
  { usage: "!ping", description: "Checks that Penta Bot is online." },
];

function SectionHeading({ kicker, title }: { kicker: string; title: string }) {
  return (
    <div className="mx-auto mb-10 max-w-xl text-center">
      <p className="font-heading text-xs text-teal-200">{kicker}</p>
      <h2 className="font-heading text-gilded mt-3 text-2xl sm:text-3xl">
        {title}
      </h2>
      <GoldDivider className="mx-auto mt-5 w-48" />
    </div>
  );
}

export function Landing() {
  return (
    <PageShell>
      {/* Hero */}
      <section className="mx-auto max-w-6xl px-4 pt-16 pb-12 text-center sm:pt-20">
        <p className="font-heading text-xs text-teal-200">
          ARAM tracker for Discord
        </p>

        {/* The "five" between your side and theirs */}
        <div
          aria-hidden="true"
          className="mx-auto mt-6 flex max-w-md items-center gap-4"
        >
          <span className="h-1 flex-1 rounded-full bg-linear-to-r from-transparent via-teal-300 to-teal-200 shadow-[0_0_10px_rgb(10_200_185/0.7)]" />
          <span className="font-heading text-gilded text-4xl">5</span>
          <span className="h-1 flex-1 rounded-full bg-linear-to-l from-transparent via-enemy/80 to-enemy shadow-[0_0_10px_rgb(190_30_55/0.6)]" />
        </div>

        <h1 className="font-heading text-gilded mt-5 text-4xl leading-tight sm:text-6xl">
          Every penta.
          <br />
          Every steal.
        </h1>
        <p className="mx-auto mt-6 max-w-2xl text-base leading-7 text-muted-foreground sm:text-lg">
          Penta Bot follows your party's ARAM games through Discord, then checks
          each match for pentakills, pentas a teammate stole, and how many
          snowballs actually landed.
        </p>

        <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
          <Button size="lg" asChild>
            <a href={INVITE_PATH}>
              <Plus />
              Add to Discord
            </a>
          </Button>
          <Button size="lg" variant="outline" asChild>
            <a href={LINK_ACCOUNT_PATH}>
              <Link2 />
              Link your League account
            </a>
          </Button>
        </div>
      </section>

      {/* Features */}
      <section
        id="features"
        className="mx-auto max-w-6xl scroll-mt-20 px-4 py-16"
      >
        <SectionHeading kicker="What it does" title="Built for ARAM nights" />
        <div className="grid gap-5 sm:grid-cols-2">
          {FEATURES.map(({ icon: Icon, title, body }) => (
            <Card key={title}>
              <CardHeader className="grid-cols-[auto_1fr] grid-rows-1 items-center gap-4">
                <span className="grid size-11 place-items-center rounded-full border border-teal-300/60 bg-teal-500/50 text-teal-100 shadow-[0_0_14px_rgb(10_200_185/0.35)]">
                  <Icon className="size-5" />
                </span>
                <CardTitle className="text-sm">{title}</CardTitle>
              </CardHeader>
              <CardContent>
                <CardDescription className="text-sm leading-6">
                  {body}
                </CardDescription>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      {/* How it works */}
      <section
        id="how-it-works"
        className="mx-auto max-w-6xl scroll-mt-20 px-4 py-16"
      >
        <SectionHeading kicker="Getting started" title="Three steps to queue" />
        <ol className="grid gap-5 md:grid-cols-3">
          {STEPS.map(({ icon: Icon, title, body }, i) => (
            <li key={title}>
              <Card className="h-full">
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <span className="font-heading text-gilded text-3xl">
                      {i + 1}
                    </span>
                    <Icon className="size-5 text-gold-200" />
                  </div>
                  <CardTitle className="mt-3 text-sm leading-5">
                    {title}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <CardDescription className="text-sm leading-6">
                    {body}
                  </CardDescription>
                </CardContent>
              </Card>
            </li>
          ))}
        </ol>
      </section>

      {/* Commands */}
      <section
        id="commands"
        className="mx-auto max-w-4xl scroll-mt-20 px-4 py-16"
      >
        <SectionHeading kicker="In Discord" title="Commands" />
        <Card className="py-2">
          <CardContent className="px-2 sm:px-4">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Command</TableHead>
                  <TableHead>What it does</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {COMMANDS.map((command) => (
                  <TableRow key={command.usage}>
                    <TableCell className="whitespace-nowrap font-mono text-teal-100">
                      {command.usage}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {command.description}
                      {command.inProgress && (
                        <Badge variant="outline" className="ml-2">
                          In progress
                        </Badge>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </section>

      {/* Closing call to action */}
      <section className="mx-auto max-w-3xl px-4 pt-8 text-center">
        <GoldDivider className="mx-auto mb-10 max-w-sm" />
        <h2 className="font-heading text-gilded text-2xl sm:text-3xl">
          Ready for the next game?
        </h2>
        <p className="mt-4 text-muted-foreground">
          Add Penta Bot, link your account, and find out who really got that
          penta.
        </p>
        <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
          <Button size="lg" asChild>
            <a href={INVITE_PATH}>
              <Plus />
              Add to Discord
            </a>
          </Button>
          <Button size="lg" variant="outline" asChild>
            <a href={LINK_ACCOUNT_PATH}>
              <Link2 />
              Link your account
            </a>
          </Button>
        </div>
      </section>
    </PageShell>
  );
}
