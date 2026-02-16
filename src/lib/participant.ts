// src/lib/participant.ts
export type Participant = {
  sessionId?: string;
  age?: number;
};

export function setParticipant(p: Participant) {
  if (typeof window === "undefined") return;
  const current = getParticipant();
  const merged = { ...current, ...p };
  localStorage.setItem("participant", JSON.stringify(merged));
}

export function getParticipant(): Participant {
  if (typeof window === "undefined") return {};
  const data = localStorage.getItem("participant");
  if (!data) return {};
  try {
    return JSON.parse(data);
  } catch {
    return {};
  }
}

export function clearParticipant() {
  if (typeof window === "undefined") return;
  localStorage.removeItem("participant");
}

export function makeAnonTag(): string {
  const now = new Date();
  const ts = now.toISOString().slice(0, 19).replace(/[-:T]/g, "");
  const rand = Math.random().toString(36).substring(2, 6);
  return `guest-${ts}-${rand}`;
}
