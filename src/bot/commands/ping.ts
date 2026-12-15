import type { Command } from "../types.ts";

const ping: Command = {
  name: "ping",
  execute(message) {
    message.reply("Pong!");
  },
};

export default ping;
