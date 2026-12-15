// Runs around every test (setupFiles in vitest.config.ts).
const realFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = realFetch;
  vi.useRealTimers();
});
