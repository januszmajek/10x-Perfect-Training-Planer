import { ArrowLeft, Search } from "lucide-react";
import { useLocale } from "@/components/i18n";
import { commonMessages } from "@/lib/i18n/messages/common";
import { workoutsMessages } from "@/lib/i18n/messages/workouts";
import type { EquipmentType } from "@/lib/manual-workout-builder";

interface Props {
  open: boolean;
  active: boolean;
  search: string;
  selectedMuscles: string[];
  selectedEquipment: EquipmentType[];
  muscles: [string, string][];
  equipment: EquipmentType[];
  onClose: () => void;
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
    <details className="rounded-xl border border-white/10 bg-black/10 p-4">
      <summary className="cursor-pointer text-sm font-semibold text-white">
        {summary(options.filter(([value]) => selected.includes(value)).length)}
      </summary>
      <fieldset>
        <legend className="sr-only">{label}</legend>
        {options.map(([value, name]) => (
          <label key={value} className="mt-2 flex min-h-10 items-center gap-3 text-sm text-blue-100/75">
            <input
              type="checkbox"
              checked={selected.includes(value)}
              onChange={() => {
                onToggle(value);
              }}
              className="size-4 accent-purple-500"
            />
            {name}
          </label>
        ))}
      </fieldset>
    </details>
  );
}

export default function WorkoutCatalogueFilters({
  open,
  active,
  search,
  selectedMuscles,
  selectedEquipment,
  muscles,
  equipment,
  onClose,
  onReset,
  onSearchChange,
  onToggleMuscle,
  onToggleEquipment,
}: Props) {
  const locale = useLocale();
  const text = workoutsMessages[locale].filters;

  return (
    <>
      {open && (
        <button aria-label={text.close} className="fixed inset-0 z-[100] bg-black/60 lg:hidden" onClick={onClose} />
      )}
      <aside
        className={`fixed inset-y-0 left-0 z-[110] w-[min(20rem,calc(100vw-2rem))] overflow-y-auto rounded-r-2xl border border-white/10 bg-slate-950 p-4 shadow-2xl transition-transform duration-300 lg:static lg:w-auto lg:translate-x-0 lg:overflow-visible lg:rounded-2xl lg:bg-white/5 lg:p-6 lg:shadow-none ${open ? "translate-x-0" : "-translate-x-full"}`}
      >
        <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-4">
          <button
            type="button"
            aria-label={text.close}
            onClick={onClose}
            className="inline-flex size-10 items-center justify-center rounded-lg border border-white/15 text-blue-50 lg:hidden"
          >
            <ArrowLeft aria-hidden="true" className="size-5" />
          </button>
          <h2 className="mr-auto text-xl font-bold text-white">{text.heading}</h2>
          <button
            type="button"
            disabled={!active}
            onClick={onReset}
            className="inline-flex min-h-9 shrink-0 items-center justify-center rounded-lg border border-white/15 px-2 py-1 text-xs font-semibold text-blue-50 transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-purple-300 disabled:cursor-not-allowed disabled:opacity-45"
          >
            {text.reset}
          </button>
        </div>
        <label htmlFor="exercise-search" className="mt-4 block text-sm font-medium text-blue-50">
          {text.searchLabel}
        </label>
        <div className="relative mt-2">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-white/35"
          />
          <input
            id="exercise-search"
            type="search"
            value={search}
            onChange={(event) => {
              onSearchChange(event.target.value);
            }}
            className="min-h-11 w-full rounded-lg border border-white/15 bg-black/20 py-2 pr-3 pl-10 text-white"
            placeholder={text.searchPlaceholder}
          />
        </div>
        <div className="mt-4 grid gap-4">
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
      </aside>
    </>
  );
}
