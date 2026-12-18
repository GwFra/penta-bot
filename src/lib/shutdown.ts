import type { Logger } from "./logger.ts";

export interface ShutdownStep {
  name: string;
  run: () => unknown;
}

export interface ShutdownOptions {
  // Run in order; one failing is logged and the rest still run.
  steps: ShutdownStep[];
  logger: Logger;
  // Exits with 1 if the steps haven't finished by then.
  timeoutMs?: number;
  exit?: (code: number) => void;
}

export const SHUTDOWN_TIMEOUT_MS = 10_000;

// Returns a shutdown(signal) that runs the steps once and exits: 0 when
// they finish, 1 if they take longer than timeoutMs. Calls after the first
// are ignored.
export function createShutdown({
  steps,
  logger,
  timeoutMs = SHUTDOWN_TIMEOUT_MS,
  exit = (code) => process.exit(code),
}: ShutdownOptions) {
  let shuttingDown = false;

  return async (signal: string): Promise<void> => {
    if (shuttingDown) {
      logger.warn("Got {signal} while already shutting down", { signal });
      return;
    }
    shuttingDown = true;
    const startedAt = Date.now();
    logger.info("Got {signal}, shutting down", { signal });

    const forceExit = setTimeout(() => {
      logger.error("Shutdown took over {timeoutMs}ms, exiting anyway", {
        timeoutMs,
      });
      exit(1);
    }, timeoutMs);
    forceExit.unref();

    for (const { name, run } of steps) {
      try {
        await run();
        logger.debug("Shutdown: {step} done", { step: name });
      } catch (err) {
        logger.error("Shutdown: {step} failed", { step: name, err });
      }
    }

    clearTimeout(forceExit);
    logger.info("Shut down cleanly in {durationMs}ms", {
      durationMs: Date.now() - startedAt,
    });
    exit(0);
  };
}
