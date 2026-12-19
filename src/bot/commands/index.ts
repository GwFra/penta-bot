// Command registry. To add a command, create a file in this folder that
// default-exports a Command, then add it to this list.
import type { Command } from "../types.ts";
import history from "./history.ts";
import leaderboard from "./leaderboard.ts";
import link from "./link.ts";
import ping from "./ping.ts";
import setup from "./setup.ts";

export const commands: Command[] = [ping, link, history, leaderboard, setup];
