export class HttpError extends Error {
  readonly status: number;
  // Riot sends Retry-After (seconds) on 429s - converted to ms here so
  // callers (see withRetry) can use it directly as a setTimeout delay.
  readonly retryAfterMs?: number;

  constructor(status: number, statusText: string, retryAfterMs?: number) {
    super(`API request failed: ${status} ${statusText}`);
    this.name = "HttpError";
    this.status = status;
    this.retryAfterMs = retryAfterMs;
  }
}

export function httpErrorFrom(res: Response): HttpError {
  const retryAfterHeader = res.headers.get("Retry-After");
  const retryAfterMs = retryAfterHeader
    ? Number(retryAfterHeader) * 1000
    : undefined;
  return new HttpError(res.status, res.statusText, retryAfterMs);
}

export async function fetchJSON<T>(
  url: string,
  options: RequestInit = {},
): Promise<T> {
  const res = await fetch(url, options);
  if (!res.ok) throw httpErrorFrom(res);
  return res.json() as Promise<T>;
}
