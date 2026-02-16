// src/lib/mct/engine.ts
import { MIN_GAP_DEV, RT_WINDOW_MS } from "./protocol";

/** Pojedynczy krok (trial) w sekwencji MCT */
export type TrialSpec = {
  trialIndex: number;   // 0..totalTrials-1
  isDeviant: boolean;   // czy podwojny skok
  tStartMs: number;     // czas startu kroku od poczatku testu
  blockNumber: number;  // 1..blocks (dla analityki i uploadow)
};

/** Pojedyncza reakcja uzytkownika (nacisniecie) */
export type Response = {
  atMs: number;         // timestamp reakcji od poczatku testu
  trialIndex: number;   // do jakiego kroku przypisalismy te reakcje
};

/** Zewaluowany wynik dla kroku */
export type EvalResult = {
  trialIndex: number;
  blockNumber: number;
  isDeviant: boolean;
  responded: boolean;
  reactionMs: number | null;  // RT dla pierwszej reakcji w oknie, inaczej null
  correct: boolean | null;    // HIT(true)/MISS(false) dla deviant; FA(false)/CR(null) dla standard
  timestamp: string;          // ISO czasu ewaluacji (serwer moze uzyc wlasnego)
  responseCount: number;      // ile reakcji w oknie czasowym
};

function pickSortedUnique(rangeSize: number, count: number): number[] {
  if (!Number.isInteger(rangeSize) || rangeSize < 0) {
    throw new Error(`rangeSize must be >= 0, got ${rangeSize}`);
  }
  if (!Number.isInteger(count) || count < 0) {
    throw new Error(`count must be >= 0, got ${count}`);
  }
  if (count > rangeSize) {
    throw new Error(`count (${count}) cannot exceed rangeSize (${rangeSize})`);
  }

  const pool = Array.from({ length: rangeSize }, (_, i) => i);
  for (let i = 0; i < count; i++) {
    const j = i + Math.floor(Math.random() * (rangeSize - i));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, count).sort((a, b) => a - b);
}

/**
  Generator sekwencji z podzialem na bloki.
  - totalTrials: laczna liczba krokow (np. 720)
  - blocks: liczba blokow (np. 4)
  - criticalPerBlock: liczba deviantow w bloku (np. 15)
  - tickMs: czas trwania kroku (np. 1000 ms)
  - minGap: minimalny odstep miedzy deviantami (w krokach; domyslnie MIN_GAP_DEV)
 */
export function generateBlockedSequence(opts: {
  totalTrials: number;
  blocks: number;
  criticalPerBlock: number;
  tickMs: number;
  minGap?: number;
}): TrialSpec[] {
  const { totalTrials, blocks, criticalPerBlock, tickMs, minGap = MIN_GAP_DEV } = opts;

  if (blocks <= 0) throw new Error("blocks must be >= 1");
  if (totalTrials % blocks !== 0) throw new Error("totalTrials must be divisible by blocks");
  if (!Number.isInteger(criticalPerBlock) || criticalPerBlock < 0) {
    throw new Error("criticalPerBlock must be an integer >= 0");
  }
  if (!Number.isInteger(minGap) || minGap < 1) {
    throw new Error("minGap must be an integer >= 1");
  }

  const perBlock = totalTrials / blocks;
  const seq: TrialSpec[] = [];

  for (let b = 0; b < blocks; b++) {
    const blockStart = b * perBlock;
    const blockEnd = (b + 1) * perBlock; // exclusive

    // Unikamy brzegow bloku o szerokosci minGap.
    const pickable = perBlock - 2 * minGap;
    if (pickable < 0) {
      throw new Error(`minGap (${minGap}) too large for perBlock (${perBlock})`);
    }

    let chosen: number[] = [];
    if (criticalPerBlock > 0) {
      // Transformacja "compressed domain": gwarantuje minGap bez rejection sampling.
      // localIdx[i] = base[i] + i*(minGap-1)
      const compressed = pickable - (criticalPerBlock - 1) * (minGap - 1);
      if (compressed < criticalPerBlock) {
        throw new Error(
          `Cannot place ${criticalPerBlock} deviants in block (perBlock=${perBlock}, minGap=${minGap})`
        );
      }

      const base = pickSortedUnique(compressed, criticalPerBlock);
      chosen = base.map((v, i) => blockStart + minGap + v + i * (minGap - 1));
    }

    const criticalSet = new Set(chosen);
    for (let i = blockStart; i < blockEnd; i++) {
      seq.push({
        trialIndex: i,
        isDeviant: criticalSet.has(i),
        tStartMs: i * tickMs,
        blockNumber: b + 1, // numeracja 1..blocks (ulatwia raportowanie)
      });
    }
  }

  // Twardy invariant: ma byc dokladnie blocks * criticalPerBlock deviantow.
  const expectedDeviants = blocks * criticalPerBlock;
  const actualDeviants = seq.reduce((acc, t) => acc + (t.isDeviant ? 1 : 0), 0);
  if (actualDeviants !== expectedDeviants) {
    throw new Error(
      `Generator invariant broken: expected ${expectedDeviants} deviants, got ${actualDeviants}`
    );
  }

  return seq;
}

/**
  Ewaluacja pojedynczego kroku (trial).
  - deviant: HIT (pierwsza reakcja w oknie) albo MISS (brak)
  - standard: FALSE ALARM (jakakolwiek reakcja w oknie) albo CORRECT REJECTION (brak reakcji)
  Domyslne okno RT to RT_WINDOW_MS (np. 800 ms).
 */
export function evaluateTrial(
  trial: TrialSpec,
  responsesInTrial: Response[],
  windowMs: number = RT_WINDOW_MS
): EvalResult {
  const ts = new Date().toISOString();

  // Reakcje, ktore wpadly do okna czasowego tego kroku
  const validResponses = responsesInTrial.filter(
    (r) => r.atMs >= trial.tStartMs && r.atMs < trial.tStartMs + windowMs
  );

  if (trial.isDeviant) {
    // Oczekujemy reakcji - pierwszy odruch liczymy jako HIT
    const firstResp = validResponses[0];
    if (firstResp) {
      return {
        trialIndex: trial.trialIndex,
        blockNumber: trial.blockNumber,
        isDeviant: true,
        responded: true,
        reactionMs: Math.round(firstResp.atMs - trial.tStartMs),
        correct: true, // HIT
        timestamp: ts,
        responseCount: validResponses.length,
      };
    }
    // Brak reakcji -> MISS
    return {
      trialIndex: trial.trialIndex,
      blockNumber: trial.blockNumber,
      isDeviant: true,
      responded: false,
      reactionMs: null,
      correct: false, // MISS
      timestamp: ts,
      responseCount: 0,
    };
  }

  // Standard trial (nie oczekujemy reakcji)
  if (validResponses.length > 0) {
    // Jakakolwiek reakcja w oknie -> FALSE ALARM
    return {
      trialIndex: trial.trialIndex,
      blockNumber: trial.blockNumber,
      isDeviant: false,
      responded: true,
      reactionMs: Math.round(validResponses[0].atMs - trial.tStartMs),
      correct: false, // FALSE ALARM
      timestamp: ts,
      responseCount: validResponses.length,
    };
  }

  // Brak reakcji -> CORRECT REJECTION
  return {
    trialIndex: trial.trialIndex,
    blockNumber: trial.blockNumber,
    isDeviant: false,
    responded: false,
    reactionMs: null,
    correct: null, // CR (oznaczamy null, by odroznic od FA)
    timestamp: ts,
    responseCount: 0,
  };
}
