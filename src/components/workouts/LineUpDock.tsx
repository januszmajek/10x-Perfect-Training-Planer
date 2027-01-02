import type { ReactNode, Ref } from "react";
import { ChevronUp } from "lucide-react";
import { useLocale } from "@/components/i18n";
import { boardMessages } from "@/lib/i18n/messages/board";
import type { CatalogueExercise, ManualWorkoutDraftItem } from "@/lib/manual-workout-builder";
import { workoutsMessages } from "@/lib/i18n/messages/workouts";
import { cn } from "@/lib/utils";

const MIN_CELLS = 6;
const MAX_CELLS = 8;

interface Props {
  draft: readonly ManualWorkoutDraftItem[];
  exercisesById: ReadonlyMap<string, CatalogueExercise>;
  replacingIndex: number | null;
  waiting: boolean;
  openerRef: Ref<HTMLButtonElement>;
  notices: ReactNode;
  actions: ReactNode;
  onOpen: () => void;
}

/** The whole line-up in the reach of the thumb while the catalogue scrolls behind it. */
export default function LineUpDock({
  draft,
  exercisesById,
  replacingIndex,
  waiting,
  openerRef,
  notices,
  actions,
  onOpen,
}: Props) {
  const locale = useLocale();
  const text = boardMessages[locale].dock;
  const hasMore = draft.length > MAX_CELLS;
  const shown = hasMore ? draft.slice(0, MAX_CELLS - 1) : draft;
  const emptyCells = Math.max(0, MIN_CELLS - draft.length) + (draft.length === MIN_CELLS + 1 ? 1 : 0);

  return (
    <section
      aria-label={text.label}
      data-dock=""
      className="bg-track fixed inset-x-0 bottom-0 z-40 text-white shadow-[0_-6px_20px_rgb(26_20_18/0.25)] sm:left-20 xl:hidden"
    >
      {notices}
      <button
        ref={openerRef}
        type="button"
        aria-haspopup="dialog"
        aria-label={text.open(draft.length)}
        onClick={onOpen}
        className="press-row relative block w-full text-left focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-white"
      >
        <span aria-hidden="true" className="grid grid-cols-2">
          {shown.map((item, index) => (
            <Cell key={item.exerciseId} index={index} active={replacingIndex === index} waiting={waiting}>
              <span
                data-landing={item.exerciseId}
                data-number={index + 1}
                className="type-name min-w-0 flex-1 truncate text-[0.9375rem]"
              >
                {exercisesById.get(item.exerciseId)?.name ?? workoutsMessages[locale].draft.unknownExercise}
              </span>
            </Cell>
          ))}
          {hasMore && (
            <span className="type-name flex h-8 items-center border-b border-white/70 px-4 text-[0.9375rem]">
              {text.more(draft.length - shown.length)}
            </span>
          )}
          {Array.from({ length: emptyCells }, (_, index) => (
            <Cell key={`empty-${index}`} index={draft.length + index} active={false} waiting={waiting} empty>
              {draft.length === 0 && index === 0 && !waiting && (
                <span className="truncate text-sm font-semibold">{text.hint}</span>
              )}
            </Cell>
          ))}
        </span>
        <ChevronUp
          aria-hidden="true"
          className="bg-track absolute -top-5 left-1/2 h-5 w-14 -translate-x-1/2 rounded-t-sm"
          strokeWidth={3}
        />
      </button>
      <div className="px-4 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">{actions}</div>
    </section>
  );
}

function Cell({
  index,
  active,
  waiting,
  empty = false,
  children,
}: {
  index: number;
  active: boolean;
  waiting: boolean;
  empty?: boolean;
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        "flex h-8 min-w-0 items-center gap-2 border-b border-white/70 pr-2 pl-4 odd:border-r",
        active && "text-ink bg-white",
      )}
    >
      <span
        style={waiting ? { animationDelay: `${index * 130}ms` } : undefined}
        className={cn("type-numeral w-[1.15em] shrink-0 text-lg", empty && "opacity-60", waiting && "lane-wait")}
      >
        {index + 1}
      </span>
      {children}
    </span>
  );
}
