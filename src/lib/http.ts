export class HttpError extends Error {
  readonly status: number;
  // Riot sends Retry-After (seconds) on 429s - converted to ms here so
  // callers (see withRetry) can use it directly as a setTimeout delay.
  readonly retryAfterMs?: number;
  // Riot's X-Rate-Limit-Type on a 429: "application" or "method" when this
  // API key went over a limit, "service" when Riot's own service is
  // throttling. Absent means the service too.
  readonly rateLimitType?: string;

  constructor(
    status: number,
    statusText: string,
    retryAfterMs?: number,
    rateLimitType?: string,
  ) {
    super(`API request failed: ${status} ${statusText}`);
    this.name = "HttpError";
    this.status = status;
    this.retryAfterMs = retryAfterMs;
    this.rateLimitType = rateLimitType;
  }
}

export function httpErrorFrom(res: Response): HttpError {
  const retryAfterHeader = res.headers.get("Retry-After");
  const retryAfterMs = retryAfterHeader
    ? Number(retryAfterHeader) * 1000
    : undefined;
  return new HttpError(
    res.status,
    res.statusText,
    retryAfterMs,
    res.headers.get("X-Rate-Limit-Type") ?? undefined,
  );
}

// Worth trying again: rate limited (429) or a server error (5xx). Anything
// else, such as a 403 or 404, will give the same answer next time.
export const isTransientHttpError = (err: unknown): boolean =>
  err instanceof HttpError && (err.status === 429 || err.status >= 500);

export async function fetchJSON<T>(
  url: string,
  options: RequestInit = {},
): Promise<T> {
  const res = await fetch(url, options);
  if (!res.ok) throw httpErrorFrom(res);
  return res.json() as Promise<T>;
}
