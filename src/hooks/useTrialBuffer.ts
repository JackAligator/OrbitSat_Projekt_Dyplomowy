import { useEffect, useRef } from "react";

export type TrialRow = {
  trialIndex: number;
  blockNumber: number;
  isDeviant: boolean;
  responded: boolean;
  reactionMs?: number | null;
  correct?: boolean | null;
  responseCount?: number | null;
  timestamp?: number | string | Date;
};

export function useTrialBuffer(sessionId: string) {
  const bufferRef = useRef<TrialRow[]>([]);
  const sendingRef = useRef(false);

  const push = (row: TrialRow) => {
    bufferRef.current.push(row);
    if (bufferRef.current.length >= 10) void flush("threshold");
  };

  const flush = async (reason: string = "manual") => {
    if (sendingRef.current) return;
    if (bufferRef.current.length === 0) return;

    const batch = bufferRef.current;
    bufferRef.current = [];
    sendingRef.current = true;
    let shouldRequeue = true;

    try {
      const res = await fetch("/api/mct/trials", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId, rows: batch }),
        keepalive: true,
      });
      if (!res.ok) {
        shouldRequeue = res.status >= 500 || res.status === 429;
        throw new Error(`Flush failed (${reason}): HTTP ${res.status}`);
      }
    } catch (err) {
      if (shouldRequeue) {
        bufferRef.current.unshift(...batch);
      } else {
        console.warn("Dropping non-retryable MCT batch:", err);
      }
    } finally {
      sendingRef.current = false;
    }
  };

  useEffect(() => {
    const iv = setInterval(() => { void flush("interval"); }, 15000);

    const onHide = () => { void flush("visibilitychange"); };
    const onUnload = () => { void flush("beforeunload"); };

    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("beforeunload", onUnload);

    return () => {
      clearInterval(iv);
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("beforeunload", onUnload);
      void flush("unmount");
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);

  return { push, flush, bufferRef };
}
