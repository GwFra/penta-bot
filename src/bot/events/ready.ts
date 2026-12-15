import type { Client } from "discord.js";

export function registerReady(client: Client): void {
  client.once("clientReady", () => {
    console.log(`Logged in as ${client.user?.tag}`);
  });
}
