// src/lib/forms/mindWandering.ts
export type Likert = 1 | 2 | 3 | 4 | 5 | 6; // 6-stopniowa skala

export type MWItem = {
  id: string;
  text: string;
  reverse?: boolean;
};

// Teksty wg polskiej adaptacji MWQ (Krukow, 2022)
export const mindWanderingItems: MWItem[] = [
  { id: "mw1", text: "Trudno mi utrzymać uwagę na prostych lub powtarzających się aktywnościach." },
  { id: "mw2", text: "W trakcie czytania łapię się na tym, że nie myślę o tekście i muszę dany fragment przeczytać od nowa." },
  { id: "mw3", text: "Robię różne rzeczy bez zwracania na nie pełnej uwagi." },
  { id: "mw4", text: "Kiedy się zamyślę, zdarza mi się, że „słucham coś jednym uchem, a wypuszczam drugim”." },
  { id: "mw5", text: "Błądzę myślami w trakcie wykładów czy prezentacji." },
];

export function scoreItem(value: Likert, reverse?: boolean) {
  return reverse ? (7 - value) : value; // 6-punktowa: 1..6 → odwrócenie
}

export function computeMWScore(answers: Record<string, Likert>) {
  const keys = mindWanderingItems.map(i => i.id);
  const allAnswered = keys.every(k => answers[k] !== undefined);

  const raw = keys.reduce((sum, k) => {
    const item = mindWanderingItems.find(i => i.id === k)!;
    const v = answers[k]!;
    return sum + scoreItem(v, item.reverse);
  }, 0);

  // zakres skali MWQ: min=5, max=30
  const min = mindWanderingItems.length * 1; // 5
  const max = mindWanderingItems.length * 6; // 30
  const norm0to100 = ((raw - min) / (max - min)) * 100;

  return { raw, norm0to100, allAnswered, min, max };
}
