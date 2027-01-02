import { ArrowLeft, ChevronDown, Search } from "lucide-react";
import { useLocale } from "@/components/i18n";
import { commonMessages } from "@/lib/i18n/messages/common";
import { workoutsMessages } from "@/lib/i18n/messages/workouts";
import { cn } from "@/lib/utils";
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
    <details className="border-ink border-t-2">
      <summary className="focus-visible:outline-ink flex min-h-11 cursor-pointer items-center justify-between text-sm font-bold select-none focus-visible:outline-2 [&::-webkit-details-marker]:hidden [details[open]>&>svg]:rotate-180">
        {summary(options.filter(([value]) => selected.includes(value)).length)}
        <ChevronDown aria-hidden="true" className="size-5 transition-transform duration-200 ease-out" />
      </summary>
      <fieldset className="pb-2">
        <legend className="sr-only">{label}</legend>
        {options.map(([value, name]) => (
          <label key={value} className="flex min-h-11 items-center gap-3 font-medium">
            <input
              type="checkbox"
              checked={selected.includes(value)}
              onChange={() => {
                onToggle(value);
              }}
              className="accent-ink size-5"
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
    <div className="contents 2xl:sticky 2xl:top-6 2xl:block">
      {open && (
        <button aria-label={text.close} className="bg-ink/70 fixed inset-0 z-[100] xl:hidden" onClick={onClose} />
      )}
      <div className="bg-sheet sticky top-0 z-20 -mx-4 px-4 pt-2 pb-2.5 sm:-mx-6 sm:px-6 2xl:static 2xl:m-0 2xl:p-0">
        <label htmlFor="exercise-search" className="sr-only">
          {text.searchLabel}
        </label>
        <div className="relative">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2"
            strokeWidth={2.5}
          />
          <input
            id="exercise-search"
            type="search"
            enterKeyHint="search"
            autoComplete="off"
            value={search}
            onChange={(event) => {
              onSearchChange(event.target.value);
            }}
            className="border-ink placeholder:text-ink/65 focus-visible:outline-track min-h-12 w-full rounded-sm border-2 bg-white pr-3 pl-11 text-base font-semibold placeholder:font-medium focus-visible:outline-2"
            placeholder={text.searchPlaceholder}
          />
        </div>
      </div>
      <aside
        className={cn(
          "ease-drawer fixed inset-y-0 left-0 z-[110] w-[min(20rem,calc(100vw-3rem))] overflow-y-auto overscroll-contain bg-white p-4 pt-[max(1rem,env(safe-area-inset-top))] transition-[translate,visibility] duration-300 motion-reduce:transition-none xl:visible xl:static xl:mt-1 xl:w-auto xl:translate-x-0 xl:overflow-visible xl:bg-transparent xl:p-0",
          open ? "translate-x-0" : "invisible -translate-x-full",
        )}
      >
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            aria-label={text.close}
            onClick={onClose}
            className="press focus-visible:outline-ink -ml-2 inline-flex size-11 items-center justify-center rounded-sm focus-visible:outline-2 xl:hidden"
          >
            <ArrowLeft aria-hidden="true" className="size-6" />
          </button>
          <h2 className="type-name mr-auto text-xl">{text.heading}</h2>
          <button
            type="button"
            disabled={!active}
            onClick={onReset}
            className="press focus-visible:outline-ink inline-flex min-h-11 shrink-0 items-center rounded-sm text-sm font-bold underline decoration-2 underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:no-underline disabled:opacity-50"
          >
            {text.reset}
          </button>
        </div>
        <div className="border-ink mt-2 border-b-2 xl:grid xl:grid-cols-2 xl:items-start xl:gap-x-6 2xl:block">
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
    </div>
  );
}
