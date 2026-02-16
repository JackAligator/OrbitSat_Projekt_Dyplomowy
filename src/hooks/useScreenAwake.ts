"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type WakeLockSentinel = {
  release: () => Promise<void>;
  onrelease: (() => void) | null;
};

type NoSleepLike = {
  enable: () => void;
  disable?: () => void;
};

type NoSleepModule = {
  default?: unknown;
};

export type ScreenAwakeSupport = {
  wakeLock: boolean;
  nosleep: boolean;
};

function asNoSleepCtor(value: unknown): (new () => NoSleepLike) | null {
  if (typeof value !== "function") return null;
  return value as new () => NoSleepLike;
}

export default function useScreenAwake(active: boolean) {
  const sentinelRef = useRef<WakeLockSentinel | null>(null);
  const nosleepRef = useRef<NoSleepLike | null>(null);
  const armedRef = useRef(false);

  const [supported, setSupported] = useState<ScreenAwakeSupport>(() => ({
    wakeLock: typeof (globalThis as { navigator?: { wakeLock?: { request?: unknown } } }).navigator?.wakeLock?.request === "function",
    nosleep: true,
  }));

  const requestWakeLock = useCallback(async () => {
    try {
      if (!supported.wakeLock) return false;
      const nav = navigator as unknown as { wakeLock: { request: (type: "screen") => Promise<WakeLockSentinel> } };
      const sentinel = await nav.wakeLock.request("screen");
      sentinelRef.current = sentinel;
      sentinel.onrelease = () => {
        sentinelRef.current = null;
      };
      return true;
    } catch {
      sentinelRef.current = null;
      return false;
    }
  }, [supported.wakeLock]);

  const releaseWakeLock = useCallback(async () => {
    try {
      if (sentinelRef.current) {
        await sentinelRef.current.release();
      }
    } catch {
    }
    sentinelRef.current = null;
  }, []);

  const armFallback = useCallback(async () => {
    if (armedRef.current) return;
    armedRef.current = true;

    try {
      const imported = (await import("nosleep.js")) as NoSleepModule;
      const ctor = asNoSleepCtor(imported.default) ?? asNoSleepCtor(imported);
      if (!ctor) throw new Error("Invalid NoSleep export");

      const instance = new ctor();
      nosleepRef.current = instance;

      if (active) {
        try {
          instance.enable();
        } catch {
        }
      }
    } catch {
      setSupported((prev) => ({ ...prev, nosleep: false }));
    }
  }, [active]);

  const disableFallback = useCallback(() => {
    try {
      nosleepRef.current?.disable?.();
    } catch {
    }
    nosleepRef.current = null;
    armedRef.current = false;
  }, []);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      if (active) {
        const ok = await requestWakeLock();
        if (!ok && nosleepRef.current) {
          try {
            nosleepRef.current.enable();
          } catch {
          }
        }
      } else {
        await releaseWakeLock();
        disableFallback();
      }

      if (cancelled) return;
    })();

    return () => {
      cancelled = true;
    };
  }, [active, requestWakeLock, releaseWakeLock, disableFallback]);

  useEffect(() => {
    const onVisibility = async () => {
      if (document.visibilityState !== "visible") return;
      if (!active) return;
      if (sentinelRef.current) return;

      const ok = await requestWakeLock();
      if (!ok && nosleepRef.current) {
        try {
          nosleepRef.current.enable();
        } catch {
        }
      }
    };

    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [active, requestWakeLock]);

  useEffect(() => {
    return () => {
      void releaseWakeLock();
      disableFallback();
    };
  }, [releaseWakeLock, disableFallback]);

  return {
    supported,
    armFallback,
  };
}
