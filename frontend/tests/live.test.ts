import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const ticket = vi.fn();
vi.mock("@/lib/api", () => ({ api: { stream: { ticket: () => ticket() } } }));

import { onLive, startLive } from "@/lib/live";
import type { LiveEvent } from "@/lib/types";

class FakeSource {
  static all: FakeSource[] = [];
  listeners = new Map<string, (e: MessageEvent<string>) => void>();
  onerror: (() => void) | null = null;
  closed = false;
  constructor(public url: string) {
    FakeSource.all.push(this);
  }
  addEventListener(type: string, fn: (e: MessageEvent<string>) => void) {
    this.listeners.set(type, fn);
  }
  close() {
    this.closed = true;
  }
  fire(type: string, data: unknown = {}) {
    this.listeners.get(type)?.({ data: JSON.stringify(data) } as MessageEvent<string>);
  }
}

const flush = () => new Promise((r) => setTimeout(r, 0));

describe("live updates", () => {
  beforeEach(() => {
    FakeSource.all = [];
    ticket.mockReset().mockResolvedValue({ url: "/api/stream?user=u&exp=1&sig=s", expires_at: 1 });
    vi.stubGlobal("EventSource", FakeSource);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("opens the signed stream URL and passes board and notification events on", async () => {
    const got: LiveEvent[] = [];
    const off = onLive((e) => got.push(e));
    const stop = startLive();
    await flush();
    const source = FakeSource.all[0];
    expect(source.url).toContain("/api/stream?user=u");
    source.fire("ready");
    source.fire("board", { type: "board", board_id: "b1" });
    source.fire("notification", { type: "notification", user_id: "u" });
    expect(got).toEqual([
      { type: "board", board_id: "b1" },
      { type: "notification", user_id: "u" },
    ]);
    off();
    stop();
    expect(source.closed).toBe(true);
  });

  it("reconnects with a new ticket after an error and asks listeners to resync", async () => {
    vi.useFakeTimers();
    const got: LiveEvent[] = [];
    const off = onLive((e) => got.push(e));
    const stop = startLive();
    await vi.advanceTimersByTimeAsync(0);
    FakeSource.all[0].fire("ready");
    FakeSource.all[0].onerror?.();
    expect(FakeSource.all[0].closed).toBe(true);
    await vi.advanceTimersByTimeAsync(2000);
    expect(ticket).toHaveBeenCalledTimes(2);
    FakeSource.all[1].fire("ready");
    expect(got).toEqual([{ type: "resync" }]);
    off();
    stop();
  });

  it("retries when the ticket request fails and stops cleanly", async () => {
    vi.useFakeTimers();
    ticket.mockRejectedValueOnce(new Error("offline"));
    const stop = startLive();
    await vi.advanceTimersByTimeAsync(0);
    expect(FakeSource.all).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(2000);
    expect(FakeSource.all).toHaveLength(1);
    stop();
    expect(FakeSource.all[0].closed).toBe(true);
  });
});
