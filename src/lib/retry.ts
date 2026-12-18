import { HttpError } from "./http.ts";

// Resolves after ms, or as soon as `signal` aborts.
export const sleep = (ms: number, signal?: AbortSignal): Promise<void> =>
  new Promise((resolve) => {
    if (signal?.aborted) return resolve();
    const done = () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal?.addEventListener("abort", done, { once: true });
  });

interface RetryOptions {
  initialDelayMs?: number;
  maxDurationMs?: number;
  // Called after a failed attempt, before waiting delayMs to try again.
  onRetry?: (err: unknown, delayMs: number, attempt: number) => void;
  // Errors it returns false for are thrown straight away. Default: retry
  // everything.
  retryIf?: (err: unknown) => boolean;
}

const RATE_LIMIT_STATUS = 429;
// Fallback when a 429 doesn't carry a Retry-After header - Riot's rate
// limit windows run well past a normal backoff delay, so wait longer.
const DEFAULT_RATE_LIMIT_DELAY_MS = 30_000;

// Retries fn with exponentially increasing delays until it succeeds or
// maxDurationMs has elapsed since the first attempt, then throws the
// last error. A 429 (rate limited) extends the wait to whichever is
// longer: the normal backoff delay, or the server's Retry-After header.
export async function withRetry<T>(
  fn: () => Promise<T>,
  {
    initialDelayMs = 5000,
    maxDurationMs = 5 * 60 * 1000,
    onRetry,
    retryIf = () => true,
  }: RetryOptions = {},
): Promise<T> {
  const start = Date.now();
  let delay = initialDelayMs;
  let attempt = 0;

  while (true) {
    attempt++;
    try {
      return await fn();
    } catch (err) {
      if (!retryIf(err)) throw err;
      let nextDelay = delay;
      if (err instanceof HttpError && err.status === RATE_LIMIT_STATUS) {
        nextDelay = Math.max(
          delay,
          err.retryAfterMs ?? DEFAULT_RATE_LIMIT_DELAY_MS,
        );
      }

      const elapsed = Date.now() - start;
      if (elapsed + nextDelay > maxDurationMs) throw err;

      onRetry?.(err, nextDelay, attempt);
      await sleep(nextDelay);
      delay = nextDelay * 2;
    }
  }
}

interface PollOptions {
  intervalMs: number;
  maxDurationMs: number;
}

// Calls check every intervalMs until it returns a value (anything but
// undefined) and returns that value. Gives up and returns undefined once
// another wait would pass maxDurationMs. Errors from check are not caught -
// wrap it in withRetry to ride out transient failures.
export async function pollUntil<T>(
  check: () => Promise<T | undefined>,
  { intervalMs, maxDurationMs }: PollOptions,
): Promise<T | undefined> {
  const start = Date.now();
  while (true) {
    const result = await check();
    if (result !== undefined) return result;
    if (Date.now() - start + intervalMs > maxDurationMs) return undefined;
    await sleep(intervalMs);
  }
}
