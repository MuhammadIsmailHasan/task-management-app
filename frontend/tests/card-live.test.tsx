import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CardModal } from "@/components/card/CardModal";
import { api } from "@/lib/api";
import { keepEdits, toDraft } from "@/lib/autosave";
import { LIVE_DEBOUNCE_MS } from "@/lib/live";
import type { ActivityEntry, Board, Card, Comment, LiveEvent } from "@/lib/types";

const entry = (id: string, actor: string): ActivityEntry => ({
  id,
  actor_id: `u-${id}`,
  actor_name: actor,
  action: "card.updated",
  target_type: "card",
  target_id: "c1",
  metadata: { title: "Design page" },
  created_at: "2026-12-01T08:00:00Z",
});

const older = entry("a1", "Andi Older");
const newer = entry("a2", "Rina Newer");

const card = {
  id: "c1",
  column_id: "col1",
  title: "Design page",
  description: null,
  priority: "medium",
  start_date: null,
  end_date: null,
  category_id: null,
  assignee_id: null,
  order: 1,
  attachments: [],
  subtasks: [{ id: "s1", card_id: "c1", title: "Outline", is_done: false, order: 1 }],
  comments: [],
  activity: [older],
} as unknown as Card;

const changed = {
  ...card,
  title: "Design page v2",
  subtasks: [{ id: "s1", card_id: "c1", title: "Check mobile", is_done: false, order: 1 }],
  activity: [newer, older],
} as unknown as Card;

const comment = { id: "m1", card_id: "c1", author_id: "u2", author_name: "Rina", content: "Looks good", is_priority: false, reply_count: 0, replies: [], created_at: "2026-12-01T08:00:00Z" } as unknown as Comment;

const listeners = new Set<(event: LiveEvent) => void>();
vi.mock("@/lib/live", async (original) => ({
  ...(await original<typeof import("@/lib/live")>()),
  onLive: (listener: (event: LiveEvent) => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
}));

vi.mock("@/lib/api", () => ({
  api: {
    cards: { get: vi.fn(), activity: vi.fn(async () => []) },
    boards: { members: vi.fn(async () => []) },
    comments: { list: vi.fn() },
  },
}));
vi.mock("@/components/shell/ShellContext", () => ({ useShell: () => ({ session: { userId: "u1", role: "manager" } }) }));

const board = { id: "b1", name: "B", columns: [] } as unknown as Board;
const noop = () => undefined;
const modal = () => render(<CardModal cardId="c1" board={board} columns={[]} categories={[]} onClose={noop} onChanged={noop} onDeleted={noop} />);

function send(event: LiveEvent) {
  act(() => {
    for (const l of [...listeners]) l(event);
  });
}

async function settle() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(LIVE_DEBOUNCE_MS);
  });
}

describe("card modal live reload (LIVE-09)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.mocked(api.cards.get).mockReset().mockResolvedValueOnce(card).mockResolvedValue(changed);
    vi.mocked(api.comments.list).mockReset().mockResolvedValue({ items: [comment], total: 1 });
  });

  afterEach(() => {
    vi.useRealTimers();
    listeners.clear();
  });

  it("shows new fields, renamed subtasks, comments, and activity when its board changes", async () => {
    modal();
    expect(await screen.findByDisplayValue("Design page")).toBeInTheDocument();
    expect(screen.getByDisplayValue("Outline")).toBeInTheDocument();

    send({ type: "board", board_id: "b1" });
    await settle();

    expect(await screen.findByDisplayValue("Design page v2")).toBeInTheDocument();
    expect(screen.getByDisplayValue("Check mobile")).toBeInTheDocument();
    expect(screen.getByText("Looks good")).toBeInTheDocument();
    expect(screen.getByText("Rina Newer")).toBeInTheDocument();
    expect(screen.getAllByText("Andi Older")).toHaveLength(1);
  });

  it("keeps a field the user is still editing", async () => {
    modal();
    const title = await screen.findByDisplayValue("Design page");
    fireEvent.change(title, { target: { value: "My unsaved title" } });

    send({ type: "board", board_id: "b1" });
    await settle();

    expect(await screen.findByDisplayValue("Check mobile")).toBeInTheDocument();
    expect(screen.getByDisplayValue("My unsaved title")).toBeInTheDocument();
  });

  it("ignores changes on another board", async () => {
    modal();
    await screen.findByDisplayValue("Design page");

    send({ type: "board", board_id: "other" });
    await settle();

    expect(api.cards.get).toHaveBeenCalledTimes(1);
  });
});

describe("keepEdits", () => {
  it("takes fresh values except fields that differ from the last saved copy", () => {
    const saved = toDraft(card);
    const fresh = toDraft(changed);
    expect(keepEdits(saved, saved, fresh).title).toBe("Design page v2");
    expect(keepEdits({ ...saved, title: "Typing" }, saved, fresh).title).toBe("Typing");
  });
});
