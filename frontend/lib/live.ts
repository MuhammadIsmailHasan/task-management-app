import { api } from "./api";
import { apiAsset } from "./http";
import type { LiveEvent } from "./types";

type Listener = (event: LiveEvent) => void;

const RETRY_BASE_MS = 2000;
const RETRY_MAX_MS = 60000;
const STREAM_EVENTS = ["board", "notification"] as const;
export const LIVE_DEBOUNCE_MS = 300;

const listeners = new Set<Listener>();

export function onLive(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function parse(raw: string): LiveEvent | null {
  try {
    return JSON.parse(raw) as LiveEvent;
  } catch {
    return null;
  }
}

function emit(event: LiveEvent) {
  for (const listener of [...listeners]) listener(event);
}

export function startLive(): () => void {
  let source: EventSource | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let attempt = 0;
  let connected = false;
  let stopped = false;

  const retry = () => {
    if (stopped) return;
    const wait = Math.min(RETRY_MAX_MS, RETRY_BASE_MS * 2 ** attempt);
    attempt += 1;
    timer = setTimeout(() => void connect(), wait);
  };

  async function connect() {
    if (stopped || typeof EventSource === "undefined") return;
    try {
      const { url } = await api.stream.ticket();
      if (stopped) return;
      const stream = new EventSource(apiAsset(url));
      source = stream;
      stream.addEventListener("ready", () => {
        attempt = 0;
        if (connected) emit({ type: "resync" });
        connected = true;
      });
      for (const type of STREAM_EVENTS) {
        stream.addEventListener(type, (message) => {
          const event = parse((message as MessageEvent<string>).data);
          if (event) emit(event);
        });
      }
      stream.onerror = () => {
        stream.close();
        if (source === stream) source = null;
        retry();
      };
    } catch {
      retry();
    }
  }

  void connect();
  return () => {
    stopped = true;
    clearTimeout(timer);
    source?.close();
    source = null;
  };
}
