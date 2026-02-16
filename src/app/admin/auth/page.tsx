// src/app/admin/auth/page.tsx
"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

export default function AdminAuthPage() {
  const [password, setPassword] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const router = useRouter();

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    try {
      const res = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        setErr(j.error || "Nieprawidłowe hasło");
        return;
      }
      router.replace("/admin");
      router.refresh();
    } catch {
      setErr("Błąd połączenia");
    }
  }

  async function demoLogout() {
    await fetch("/api/admin/login", { method: "DELETE" });
  }

  return (
    <main className="mx-auto max-w-sm p-6">
      <h1 className="text-xl font-semibold mb-4">Logowanie do panelu</h1>
      <form onSubmit={onSubmit} className="flex flex-col gap-3">
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Hasło administratora"
          className="border rounded px-3 py-2 text-sm text-black"
        />
        <button
          type="submit"
          className="bg-black text-white rounded px-3 py-2 text-sm"
        >
          Zaloguj
        </button>
        {err && <div className="text-sm text-red-500">{err}</div>}
        <button type="button" onClick={demoLogout} className="text-xs text-gray-500 underline">
          wyczyść sesję (logout)
        </button>
      </form>
    </main>
  );
}
