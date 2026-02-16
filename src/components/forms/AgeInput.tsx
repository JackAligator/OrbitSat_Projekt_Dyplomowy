// src/components/forms/AgeInput.tsx
"use client";

type Props = {
  value?: number | "";                // kontrolowany: numer lub pusty string
  onChange: (val: number | "") => void;
  placeholder?: string;
  min?: number;
  max?: number;
  label?: string;
};

export default function AgeInput({
  value = "",                         // domyślnie puste
  onChange,
  placeholder = "np. 24",
  min = 16,
  max = 90,
  label = "Wiek",
}: Props) {
  return (
    <div className="space-y-1">
      <label className="text-sm opacity-80">{label}</label>
      <input
        type="number"
        inputMode="numeric"
        autoComplete = 'off'
        min={min}
        max={max}
        value={value === undefined ? "" : value}   
        onChange={(e) => {
          const raw = e.target.value;
          if (raw === "") return onChange("");
          const n = Number(raw);
          if (Number.isNaN(n)) return;
          onChange(n);
        }}
        placeholder={placeholder}
        className="w-full rounded-md bg-black/40 border border-white/10 px-3 py-2 outline-none focus:ring-2 focus:ring-white/20"
      />
      <p className="text-xs text-gray-400">
        Dozwolony zakres: {min}–{max} lat.
      </p>
    </div>
  );
}
