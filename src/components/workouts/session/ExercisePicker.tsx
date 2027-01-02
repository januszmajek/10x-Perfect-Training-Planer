import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { useLocale } from "@/components/i18n";
import { Sheet } from "@/components/ui/sheet";
import { getMuscleLabel } from "@/lib/i18n/labels";
import { commonMessages } from "@/lib/i18n/messages/common";
import { sessionMessages } from "@/lib/i18n/messages/session";
import { workoutsMessages } from "@/lib/i18n/messages/workouts";
import { filterCatalogue, type CatalogueExercise } from "@/lib/manual-workout-builder";
import { orderRecoveryAwareCatalogue, type RecoveryAwareCatalogueExercise } from "@/lib/recovery-aware-catalogue";
import { splitBySimilarity } from "@/lib/similar-exercises";

interface Props {
  open: boolean;
  /** The exercise to replace, or null to add one. */
  target: CatalogueExercise | null;
  catalogue: RecoveryAwareCatalogueExercise[];
  usedIds: ReadonlySet<string>;
  onPick: (exerciseId: string) => void;
  onClose: () => void;
}

export function ExercisePicker({ open, target, catalogue, usedIds, onPick, onClose }: Props) {
  const locale = useLocale();
  const text = sessionMessages[locale].picker;
  const messages = workoutsMessages[locale];
  const [search, setSearch] = useState("");

  const groups = useMemo(() => {
    const available = catalogue.filter(({ id, isDeleted }) => !isDeleted && !usedIds.has(id));
    const found = orderRecoveryAwareCatalogue(
      filterCatalogue(available, { search, muscleGroups: [], equipment: [] }),
      "ready-first",
    );
    if (!target) return [{ heading: null, exercises: found }];
    const { similar, others } = splitBySimilarity(found, target);
    return [
      { heading: messages.catalogue.sameMuscles, exercises: similar },
      { heading: messages.catalogue.otherMuscles, exercises: others },
    ].filter(({ exercises }) => exercises.length > 0);
  }, [catalogue, usedIds, search, target, messages]);

  return (
    <Sheet open={open} onClose={onClose} title={target ? text.replaceTitle(target.name) : text.addTitle}>
      {/* The list keeps its height while a search makes it shorter, so the field does not move under the finger. */}
      <div className="min-h-[70dvh]">
        <div className="bg-popover sticky top-0 z-10 pb-3">
          <label className="relative block">
            <span className="sr-only">{messages.filters.searchLabel}</span>
            <Search
              aria-hidden="true"
              className="text-muted-foreground pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2"
            />
            <input
              type="search"
              value={search}
              enterKeyHint="search"
              autoComplete="off"
              placeholder={messages.filters.searchPlaceholder}
              onChange={(event) => {
                setSearch(event.target.value);
              }}
              className="bg-secondary placeholder:text-muted-foreground min-h-12 w-full rounded-2xl pr-4 pl-12 text-base"
            />
          </label>
        </div>
        {groups.every(({ exercises }) => exercises.length === 0) && (
          <p role="status" className="text-muted-foreground py-8 text-center">
            {messages.catalogue.noMatches}
          </p>
        )}
        {groups.map(({ heading, exercises }) => (
          <section key={heading ?? "all"} className="pb-4">
            {heading && <h3 className="text-muted-foreground pt-2 pb-1 text-sm">{heading}</h3>}
            <ul>
              {exercises.map((exercise) => {
                const recovering = exercise.recovery.state === "recovering";
                return (
                  <li key={exercise.id} className="catalogue-row [contain-intrinsic-size:auto_4.25rem]">
                    <button
                      type="button"
                      onClick={() => {
                        onPick(exercise.id);
                      }}
                      className="press w-full rounded-lg py-2.5 text-left"
                    >
                      <span className="block text-lg leading-snug wrap-break-word">{exercise.name}</span>
                      <span className="text-muted-foreground mt-0.5 block text-sm">
                        {commonMessages[locale].equipment[exercise.equipment]}
                        {exercise.muscles
                          .filter(({ role }) => role === "primary")
                          .map(({ code, name }) => ` · ${getMuscleLabel(locale, code, name)}`)}
                        {recovering && <span className="text-caution"> · {messages.card.recovering}</span>}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </Sheet>
  );
}
