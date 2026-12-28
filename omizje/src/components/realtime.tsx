"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

/**
 * Subscribes to the server's event stream and refreshes server-rendered data when something
 * changes (a guest responds, claims an item, the organizer edits from another device …).
 */
export function LiveRefresh({ url, onChange }: { url: string; onChange?: (topic: string) => void }) {
  const router = useRouter();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cb = useRef(onChange);
  useEffect(() => {
    cb.current = onChange;
  });
  useEffect(() => {
    if (typeof EventSource === "undefined") return;
    const es = new EventSource(url);
    const handler = (e: MessageEvent) => {
      let topic = "event";
      try {
        topic = JSON.parse(e.data).topic;
      } catch {}
      cb.current?.(topic);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => router.refresh(), 350);
    };
    es.addEventListener("change", handler as EventListener);
    return () => {
      es.removeEventListener("change", handler as EventListener);
      es.close();
      if (timer.current) clearTimeout(timer.current);
    };
  }, [url, router]);
  return null;
}
