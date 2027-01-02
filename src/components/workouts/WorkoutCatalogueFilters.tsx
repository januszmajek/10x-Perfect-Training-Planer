import { Search } from "lucide-react";
import { useLocale } from "@/components/i18n";
import { commonMessages } from "@/lib/i18n/messages/common";
import { workoutsMessages } from "@/lib/i18n/messages/workouts";
import type { EquipmentType } from "@/lib/manual-workout-builder";

interface Props {
  active: boolean;
  search: string;
  selectedMuscles: string[];
  selectedEquipment: EquipmentType[];
  muscles: [string, string][];
  equipment: EquipmentType[];
  onReset: () => void;
  onSearchChange: (value: string) => void;
  onToggleMuscle: (code: string) => void;
  onToggleEquipment: (equipment: EquipmentType) => void;
}

function OptionGroup({
  label,
  summary,
  options,
  selected,
  onToggle,
}: {
  label: string;
  summary: (selectedCount: number) => string;
  options: [string, string][];
  selected: string[];
  onToggle: (value: string) => void;
}) {
  return (
    <details className="bg-background/60 rounded-2xl px-4 open:col-span-2 open:pb-3">
      <summary className="text-foreground flex min-h-11 cursor-pointer items-center text-sm font-medium">
        {summary(options.filter(([value]) => selected.includes(value)).length)}
      </summary>
      <fieldset>
        <legend className="sr-only">{label}</legend>
        {options.map(([value, name]) => (
          <label key={value} className="text-muted-foreground flex min-h-11 items-center gap-3 text-sm">
            <input
              type="checkbox"
              checked={selected.includes(value)}
              onChange={() => {
                onToggle(value);
              }}
              className="accent-primary size-5"
            />
            {name}
          </label>
        ))}
      </fieldset>
    </details>
  );
}

export default function WorkoutCatalogueFilters({
  active,
  search,
  selectedMuscles,
  selectedEquipment,
  muscles,
  equipment,
  onReset,
  onSearchChange,
  onToggleMuscle,
  onToggleEquipment,
}: Props) {
  const locale = useLocale();
  const text = workoutsMessages[locale].filters;

  return (
    <div className="grid gap-2">
      <label className="relative block">
        <span className="sr-only">{text.searchLabel}</span>
        <Search
          aria-hidden="true"
          className="text-muted-foreground pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2"
        />
        <input
          type="search"
          value={search}
          autoComplete="off"
          enterKeyHint="search"
          onChange={(event) => {
            onSearchChange(event.target.value);
          }}
          className="bg-secondary text-foreground placeholder:text-muted-foreground min-h-12 w-full rounded-2xl pr-4 pl-12 text-base"
          placeholder={text.searchPlaceholder}
        />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <OptionGroup
          label={text.muscles}
          summary={text.musclesSelected}
          options={muscles}
          selected={selectedMuscles}
          onToggle={onToggleMuscle}
        />
        <OptionGroup
          label={text.equipment}
          summary={text.equipmentSelected}
          options={equipment.map((value) => [value, commonMessages[locale].equipment[value]])}
          selected={selectedEquipment}
          onToggle={(value) => {
            onToggleEquipment(value as EquipmentType);
          }}
        />
      </div>
      {active && (
        <button
          type="button"
          onClick={onReset}
          className="press text-primary min-h-11 justify-self-start rounded-lg text-sm font-medium"
        >
          {text.reset}
        </button>
      )}
    </div>
  );
}
