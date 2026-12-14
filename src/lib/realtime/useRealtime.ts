"use client";

import { useEffect, useRef } from "react";
import type { RealtimeTopic } from "@/lib/realtime/bus";

export function useRealtime(
  topics: RealtimeTopic[],
  onEvent: (topic: RealtimeTopic, payload?: Record<string, unknown>) => void
) {
  const callbackRef = useRef(onEvent);
  callbackRef.current = onEvent;
  const topicsKey = topics.join(",");

  useEffect(() => {
    const activeTopics = topicsKey.split(",").filter(Boolean) as RealtimeTopic[];
    const primaryTopic = activeTopics[0] ?? "tables.updated";
    const isLocalHost =
      typeof window !== "undefined" &&
      (window.location.hostname === "localhost" ||
        window.location.hostname === "127.0.0.1");

    let source: EventSource | null = null;
    const handlers: Array<{ topic: RealtimeTopic; fn: (e: MessageEvent) => void }> = [];

    if (isLocalHost) {
      source = new EventSource("/api/realtime/stream");
      for (const topic of activeTopics) {
        const fn = (e: MessageEvent) => {
          try {
            const parsed = JSON.parse(e.data);
            callbackRef.current(topic, parsed?.payload);
          } catch {
            callbackRef.current(topic);
          }
        };
        source.addEventListener(topic, fn);
        handlers.push({ topic, fn });
      }
    }

    // Cloud/serverless live sync: fast polling + focus refresh ensures instant updates across lambdas
    const intervalMs = isLocalHost ? 30000 : 4000;
    const poll = setInterval(() => {
      if (typeof document === "undefined" || document.visibilityState === "visible") {
        callbackRef.current(primaryTopic);
      }
    }, intervalMs);

    const onFocus = () => callbackRef.current(primaryTopic);
    window.addEventListener("focus", onFocus);

    return () => {
      clearInterval(poll);
      window.removeEventListener("focus", onFocus);
      if (source) {
        for (const { topic, fn } of handlers) {
          source.removeEventListener(topic, fn);
        }
        source.close();
      }
    };
  }, [topicsKey]);
}
