import { EventEmitter } from "node:events";

export type RealtimeTopic =
  | "tables.updated"
  | "settings.updated"
  | "vouchers.updated"
  | "ai.updated";

export interface RealtimeEvent {
  topic: RealtimeTopic;
  payload?: Record<string, unknown>;
  ts: string;
}

const globalForBus = globalThis as unknown as {
  __dipkopRealtimeBus?: EventEmitter;
};

function getBus(): EventEmitter {
  if (!globalForBus.__dipkopRealtimeBus) {
    const emitter = new EventEmitter();
    emitter.setMaxListeners(200);
    globalForBus.__dipkopRealtimeBus = emitter;
  }
  return globalForBus.__dipkopRealtimeBus;
}

export function publishRealtime(
  topic: RealtimeTopic,
  payload?: Record<string, unknown>
): void {
  const evt: RealtimeEvent = {
    topic,
    payload,
    ts: new Date().toISOString(),
  };
  getBus().emit("event", evt);
}

export function subscribeRealtime(
  listener: (evt: RealtimeEvent) => void
): () => void {
  const bus = getBus();
  bus.on("event", listener);
  return () => {
    bus.off("event", listener);
  };
}
