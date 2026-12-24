"use client";

import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { LEVELS, type Level } from "@/lib/data/types";

/** Um ou mais níveis JLPT, sempre com pelo menos um marcado. */
export function LevelPicker({ value, onChange }: { value: readonly Level[]; onChange: (levels: Level[]) => void }) {
  return (
    <ToggleGroup
      type="multiple"
      aria-label="Níveis do JLPT"
      value={value.map(String)}
      onValueChange={(next) => next.length && onChange(LEVELS.filter((level) => next.includes(String(level))))}
    >
      {LEVELS.map((level) => (
        <ToggleGroupItem key={level} value={String(level)}>
          N{level}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
