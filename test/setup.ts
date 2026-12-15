// Runs around every test (setupFiles in vitest.config.ts).
const realFetch = globalThis.fetch;

beforeEach(() => {
  // The code under test logs every Riot response - keep test output readable.
  vi.spyOn(console, "log").mockImplementation(() => {});
});

afterEach(() => {
  globalThis.fetch = realFetch;
  vi.useRealTimers();
});
