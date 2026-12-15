// Structured logging. Each event is a message template plus properties:
//
//   log.info("{username} joined party {partyId}", { username, partyId });
//
// Events go to up to three places:
// - the console, with the template filled in, for watching a run live;
// - a JSON-lines file, so a run can be read back afterwards;
// - Seq, a local web UI for searching and expanding events (see the Logging
//   section of the README). Seq groups events by template, so keep values
//   in properties rather than building the message string by hand.
import winston from "winston";
import { SeqTransport } from "@datalust/winston-seq";

export type Logger = winston.Logger;

export interface LoggingConfig {
  // One of winston's npm levels: error, warn, info, http, verbose, debug, silly.
  level: string;
  // JSON-lines log file. Omit to log to the console (and Seq) only.
  file?: string;
  seq?: { serverUrl: string; apiKey?: string };
}

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_FILES = 5;

// Error fields aren't enumerable, so an Error in the properties would log as
// {}. Copy each one into a plain object (keeping extras like HttpError's
// status), and put the first stack on info.stack, which Seq shows as the
// event's exception.
const serializeErrors = winston.format((info) => {
  for (const [key, value] of Object.entries(info)) {
    if (value instanceof Error) {
      info[key] = {
        ...value,
        name: value.name,
        message: value.message,
        stack: value.stack,
      };
      info.stack ??= value.stack;
    }
  }
  return info;
});

const TEMPLATE_HOLE = /\{(\w+)\}/g;

// Fills "{name}" holes from props, the way Seq renders templates. Returns the
// text and which props it used, so the console doesn't repeat them.
function renderTemplate(
  template: string,
  props: Record<string, unknown>,
): { text: string; used: Set<string> } {
  const used = new Set<string>();
  const text = template.replace(TEMPLATE_HOLE, (hole, name: string) => {
    if (!(name in props)) return hole;
    used.add(name);
    const value = props[name];
    return typeof value === "string" ? value : JSON.stringify(value);
  });
  return { text, used };
}

// 18:04:12.345 info  Alice joined party abc {"puuid":"..."}
const consoleFormat = winston.format.combine(
  winston.format.colorize(),
  winston.format.printf((info) => {
    const { level, message, timestamp, stack, ...props } = info;
    const { text, used } = renderTemplate(String(message), props);
    const rest = Object.fromEntries(
      Object.entries(props).filter(([key]) => !used.has(key)),
    );
    // The stack is printed on its own lines below, so leave it out here.
    const extra = Object.keys(rest).length
      ? ` ${JSON.stringify(rest, (key, value) => (key === "stack" ? undefined : value))}`
      : "";
    const time = String(timestamp).slice(11, 23);
    return `${time} ${level} ${text}${extra}${stack ? `\n${stack}` : ""}`;
  }),
);

// One JSON object per line: the filled-in message, the original template,
// and every property.
const fileFormat = winston.format.combine(
  winston.format((info) => {
    const template = String(info.message);
    info.messageTemplate = template;
    info.message = renderTemplate(template, info).text;
    return info;
  })(),
  winston.format.json(),
);

export function createLogger({ level, file, seq }: LoggingConfig): Logger {
  if (!(level in winston.config.npm.levels)) {
    throw new Error(
      `Invalid LOG_LEVEL "${level}" - use one of ${Object.keys(winston.config.npm.levels).join(", ")}`,
    );
  }

  const transports: winston.transport[] = [
    new winston.transports.Console({ format: consoleFormat }),
  ];
  if (file) {
    transports.push(
      new winston.transports.File({
        filename: file,
        format: fileFormat,
        maxsize: MAX_FILE_BYTES,
        maxFiles: MAX_FILES,
        tailable: true,
      }),
    );
  }
  if (seq) {
    transports.push(
      new SeqTransport({
        serverUrl: seq.serverUrl,
        apiKey: seq.apiKey,
        // The logger can't report its own delivery failures, so these go
        // straight to stderr.
        onError: (err) =>
          console.error(
            `Could not send logs to Seq at ${seq.serverUrl}: ${err.message}`,
          ),
      }),
    );
  }

  return winston.createLogger({
    level,
    format: winston.format.combine(
      serializeErrors(),
      winston.format.timestamp(),
    ),
    transports,
  });
}
