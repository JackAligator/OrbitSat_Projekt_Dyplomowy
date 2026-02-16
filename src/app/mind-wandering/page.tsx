// src/app/mind-wandering/page.tsx
import { Suspense } from "react";
import { MindWanderingClient } from "./client";

export default function MindWanderingPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-gray-400">Ładowanie…</div>}>
      <MindWanderingClient />
    </Suspense>
  );
}
