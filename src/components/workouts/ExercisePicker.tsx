import { useEffect, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import { useLocale } from "@/components/i18n";
import { rankAlternatives } from "@/lib/exercise-alternatives";
import { getMuscleLabel } from "@/lib/i18n/labels";
import { boardMessages } from "@/lib/i18n/messages/board";
import { commonMessages } from "@/lib/i18n/messages/common";
import type { CatalogueExercise } from "@/lib/manual-workout-builder";

const FIRST_ROWS = 5;
const MORE_ROWS = 15;

interface Props {
  catalogue: readonly CatalogueExercise[];
  /** The exercise that the choice replaces. Without it, the choice is a new lane. */
  target: CatalogueExercise | null;
  targetName?: string;
  usedIds: ReadonlySet<string>;
  onSelect: (exerciseId: string) => void;
  onClose: () => void;
}

/** A short ranked list inside the board. The first rows need no search, because a gym has no time for a catalogue. */
export default function ExercisePicker({ catalogue, target, targetName, usedIds, onSelect, onClose }: Props) {
  const locale = useLocale();
  const text = boardMessages[locale].picker;
  const [search, setSearch] = useState("");
  const [limit, setLimit] = useState(FIRST_ROWS);
  const panelRef = useRef<HTMLDivElement>(null);
  const alternatives = rankAlternatives(catalogue, { target, usedIds, search });
  const shown = alternatives.slice(0, limit);
  const title = targetName === undefined ? text.addTitle : text.swapTitle(targetName);

  useEffect(() => {
    const panel = panelRef.current;
    // The search field does not get the focus, because its keyboard would cover the list.
    panel?.focus({ preventScroll: true });
    if (typeof panel?.scrollIntoView === "function") panel.scrollIntoView({ block: "nearest" });
  }, []);

  return (
    <div
      ref={panelRef}
      role="group"
      aria-label={title}
      tabIndex={-1}
      data-no-swipe=""
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.stopPropagation();
        onClose();
      }}
      className="lane-enter text-ink scroll-mb-24 bg-white px-4 pt-3 pb-4 outline-none sm:px-6"
    >
      <div className="flex items-center gap-2">
        <h3 className="type-name min-w-0 flex-1 text-lg">{title}</h3>
        <button
          type="button"
          aria-label={text.close}
          onClick={onClose}
          className="press focus-visible:outline-ink -mr-2 inline-flex size-11 shrink-0 items-center justify-center rounded-sm focus-visible:outline-2"
        >
          <X aria-hidden="true" className="size-5" />
        </button>
      </div>
      <div className="relative mt-1">
        <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
        <input
          type="search"
          enterKeyHint="search"
          autoComplete="off"
          aria-label={text.search}
          placeholder={text.search}
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            setLimit(FIRST_ROWS);
          }}
          className="border-ink placeholder:text-ink/65 focus-visible:outline-track min-h-11 w-full rounded-sm border-2 bg-white pr-3 pl-10 text-base font-medium focus-visible:outline-2"
        />
      </div>
      {shown.length === 0 ? (
        <p role="status" className="py-6 font-semibold">
          {text.empty}
        </p>
      ) : (
        <ul className="mt-2">
          {shown.map(({ exercise, sameMuscles, recovering }, index) => {
            const group = target ? (sameMuscles ? text.same : text.other) : text.suggested;
            const previous = shown.at(index - 1);
            const startsGroup = index === 0 || (target !== null && previous?.sameMuscles !== sameMuscles);
            const muscles = exercise.muscles
              .filter(({ role }) => role === "primary")
              .map(({ code, name }) => getMuscleLabel(locale, code, name))
              .join(", ");
            return (
              <li key={exercise.id}>
                {startsGroup && search === "" && <p className="type-label text-track-deep pt-3 pb-1">{group}</p>}
                <button
                  type="button"
                  onClick={() => {
                    onSelect(exercise.id);
                  }}
                  className="press-row border-ink/20 hover:bg-sheet focus-visible:outline-ink flex min-h-13 w-full items-center gap-3 border-t py-1.5 text-left focus-visible:outline-2"
                >
                  <span className="min-w-0 flex-1">
                    <span className="type-name block text-[1.0625rem]">{exercise.name}</span>{" "}
                    <span className="text-ink/75 mt-0.5 block text-sm leading-tight">
                      {[commonMessages[locale].equipment[exercise.equipment], muscles].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  {recovering && (
                    <span className="type-label border-ink/50 shrink-0 rounded-sm border px-1.5 py-1">
                      {text.recovering}
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {alternatives.length > limit && (
        <button
          type="button"
          onClick={() => {
            setLimit((current) => current + MORE_ROWS);
          }}
          className="press border-ink focus-visible:outline-ink mt-2 min-h-11 w-full rounded-sm border-2 font-bold focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          {text.more}
        </button>
      )}
    </div>
  );
}
