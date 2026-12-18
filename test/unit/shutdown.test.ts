import { createShutdown } from "../../src/lib/shutdown.ts";
import { silentLogger, useFakeClock } from "../helpers.ts";

describe("createShutdown", () => {
  it("runs the steps in order, then exits 0", async () => {
    const order: string[] = [];
    const exit = vi.fn();
    const shutdown = createShutdown({
      logger: silentLogger(),
      exit,
      steps: ["web", "watchers", "discord", "redis"].map((name) => ({
        name,
        run: async () => void order.push(name),
      })),
    });

    await shutdown("SIGTERM");

    expect(order).toEqual(["web", "watchers", "discord", "redis"]);
    expect(exit).toHaveBeenCalledExactlyOnceWith(0);
  });

  it("keeps going when a step fails", async () => {
    const exit = vi.fn();
    const last = vi.fn();
    const logger = silentLogger();
    const error = vi.spyOn(logger, "error");
    const shutdown = createShutdown({
      logger,
      exit,
      steps: [
        {
          name: "broken",
          run: () => {
            throw new Error("boom");
          },
        },
        { name: "last", run: last },
      ],
    });

    await shutdown("SIGTERM");

    expect(last).toHaveBeenCalledOnce();
    expect(error).toHaveBeenCalledWith(expect.stringContaining("failed"), {
      step: "broken",
      err: expect.any(Error),
    });
    expect(exit).toHaveBeenCalledExactlyOnceWith(0);
  });

  it("exits 1 when the steps take longer than the timeout", async () => {
    useFakeClock();
    const exit = vi.fn();
    const shutdown = createShutdown({
      logger: silentLogger(),
      exit,
      timeoutMs: 10_000,
      steps: [{ name: "hangs", run: () => new Promise(() => {}) }],
    });

    void shutdown("SIGTERM");
    await vi.advanceTimersByTimeAsync(9_999);
    expect(exit).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(exit).toHaveBeenCalledExactlyOnceWith(1);
  });

  it("ignores a second signal", async () => {
    const exit = vi.fn();
    const run = vi.fn();
    const shutdown = createShutdown({
      logger: silentLogger(),
      exit,
      steps: [{ name: "step", run }],
    });

    await Promise.all([shutdown("SIGTERM"), shutdown("SIGINT")]);

    expect(run).toHaveBeenCalledOnce();
    expect(exit).toHaveBeenCalledOnce();
  });
});
