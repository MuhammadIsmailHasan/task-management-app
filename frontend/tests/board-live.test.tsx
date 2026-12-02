import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BoardView } from "@/components/board/BoardView";
import { LIVE_DEBOUNCE_MS } from "@/lib/live";
import type { Board, LiveEvent } from "@/lib/types";

const listeners = new Set<(event: LiveEvent) => void>();
vi.mock("@/lib/live", async (original) => ({
  ...(await original<typeof import("@/lib/live")>()),
  onLive: (listener: (event: LiveEvent) => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
}));

const get = vi.fn();
vi.mock("@/lib/api", () => ({
  api: {
    boards: { get: (...a: unknown[]) => get(...a), members: () => Promise.resolve([]) },
    categories: { listForBoard: () => Promise.resolve([]) },
    cards: { listForBoard: () => Promise.resolve([]) },
  },
}));

vi.mock("@/components/shell/ShellContext", () => ({ useShell: () => ({ session: { userId: "u1", role: "member" }, boards: [] }) }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/app/boards/b1",
  useSearchParams: () => new URLSearchParams(),
}));

const BOARD = { id: "b1", name: "Board", owner_id: "u2", columns: [] } as unknown as Board;
const DEBOUNCE_MS = LIVE_DEBOUNCE_MS;

function send(event: LiveEvent) {
  act(() => {
    for (const l of [...listeners]) l(event);
  });
}

describe("board live reload (LIVE-08)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    get.mockReset();
    get.mockResolvedValue({ ...BOARD, columns: [] });
  });

  afterEach(() => {
    vi.useRealTimers();
    listeners.clear();
  });

  it("reloads after a drop even when the dragged card left the page before dragend", async () => {
    render(<BoardView view="list" board={BOARD} initialCards={[]} initialCategories={[]} />);
    const dragged = document.createElement("div");
    document.body.append(dragged);
    dragged.dispatchEvent(new Event("dragstart", { bubbles: true }));
    dragged.remove();
    document.body.dispatchEvent(new Event("drop", { bubbles: true }));
    dragged.dispatchEvent(new Event("dragend", { bubbles: true }));

    send({ type: "board", board_id: "b1" });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(DEBOUNCE_MS);
    });
    expect(get).toHaveBeenCalledWith("b1");
  });

  it("waits for the drag to end before it reloads", async () => {
    render(<BoardView view="list" board={BOARD} initialCards={[]} initialCategories={[]} />);
    document.body.dispatchEvent(new Event("dragstart", { bubbles: true }));
    send({ type: "board", board_id: "b1" });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(DEBOUNCE_MS);
    });
    expect(get).not.toHaveBeenCalled();

    document.body.dispatchEvent(new Event("drop", { bubbles: true }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(DEBOUNCE_MS);
    });
    expect(get).toHaveBeenCalledWith("b1");
  });

  it("ignores events for another board", async () => {
    render(<BoardView view="list" board={BOARD} initialCards={[]} initialCategories={[]} />);
    send({ type: "board", board_id: "other" });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(DEBOUNCE_MS);
    });
    expect(get).not.toHaveBeenCalled();
  });
});
