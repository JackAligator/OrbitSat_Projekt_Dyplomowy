// src/lib/mct/protocol.ts
export const STEP_MS = 1000;          // 1 s na krok
export const STEP_DEG = 24;           // zwykły skok
export const DOUBLE_STEP_DEG = 48;    // podwójny skok (deviant)
export const TOTAL_STEPS = 720;       // 12 minut
export const BLOCKS = 4;
export const STEPS_PER_BLOCK = TOTAL_STEPS / BLOCKS; // 180
export const DEVIANTS_PER_BLOCK = 15;
export const MIN_GAP_DEV = 8;         // minimalny odstęp między deviantami
export const RT_WINDOW_MS = 800;      // okno reakcji dla HIT/FA
