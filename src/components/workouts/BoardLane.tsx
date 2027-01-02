import type { ComponentPropsWithRef, ReactNode } from "react";
import { ArrowDown, ArrowUp, Check, Forward, GripVertical, Play, Replace, RotateCcw, X } from "lucide-react";
import { useLocale } from "@/components/i18n";
import { useLaneSwipe } from "@/components/hooks/useLaneSwipe";
import { boardMessages } from "@/lib/i18n/messages/board";
import { planMessages } from "@/lib/i18n/messages/plan";
import { cn } from "@/lib/utils";
import type { Lane } from "@/lib/workout-session";

export type LanePosition = "current" | "next" | "queued";

interface Props {
  lane: Lane;
  name: string;
  number: number;
  position: LanePosition;
  /** The lane shows its buttons. Only a lane that is not the current one needs this. */
  expanded: boolean;
  disabled: boolean;
  /** The lanes move to one straight line, because the workout started now. */
  fromStart: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
  handleProps: ComponentPropsWithRef<"button">;
  picker: ReactNode;
  onToggle: () => void;
  onDone: () => void;
  onSkip: () => void;
  onLater: () => void;
  onNow: () => void;
  onSwap: () => void;
  onMove: (step: -1 | 1) => void;
  onBringBack: () => void;
}

/** The distance between two starts of the staggered start line. */
export function staggerOffset(index: number): string {
  return `${Math.min(index, 7) * 9}px`;
}

/** "4×10" for the eye and "4 sets × 10 reps" for a screen reader. */
export function Prescription({ sets, reps, className }: { sets: number; reps: number; className?: string }) {
  const locale = useLocale();
  return (
    <span className={cn("shrink-0 whitespace-nowrap", className)}>
      <span className="sr-only">{planMessages[locale].prescription(sets, reps)}</span>
      <span aria-hidden="true" className="type-numeral">
        {sets}
        <span className="mx-[0.06em] font-bold">×</span>
        {reps}
      </span>
    </span>
  );
}

function LaneButton({ primary = false, className, ...props }: ComponentPropsWithRef<"button"> & { primary?: boolean }) {
  return (
    <button
      type="button"
      {...props}
      className={cn(
        "press type-name inline-flex min-h-12 min-w-0 items-center justify-center gap-1.5 rounded-sm px-1.5 text-base whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current disabled:opacity-45",
        primary ? "bg-ink text-white" : "border-2 border-current",
        className,
      )}
    />
  );
}

export default function BoardLane({
  lane,
  name,
  number,
  position,
  expanded,
  disabled,
  fromStart,
  canMoveUp,
  canMoveDown,
  handleProps,
  picker,
  onToggle,
  onDone,
  onSkip,
  onLater,
  onNow,
  onSwap,
  onMove,
  onBringBack,
}: Props) {
  const locale = useLocale();
  const text = boardMessages[locale];
  const isTodo = lane.status === "todo";
  const isCurrent = isTodo && position === "current";
  const optionsId = `lane-options-${lane.exerciseId}`;
  const { surfaceRef, swipeProps } = useLaneSwipe({
    enabled: isTodo && !picker && !disabled,
    onSwipeLeft: onSkip,
    onSwipeRight: isCurrent ? onDone : onNow,
  });

  const start = fromStart
    ? {
        className: "stagger-start",
        style: { "--stagger": staggerOffset(number - 1) } as React.CSSProperties,
      }
    : {};

  return (
    <li
      data-lane={lane.exerciseId}
      data-state={lane.status}
      data-current={isCurrent ? "" : undefined}
      aria-current={isCurrent ? "step" : undefined}
      className="lane"
    >
      {isTodo && (
        <>
          <div aria-hidden="true" data-side="right" className="lane-reveal type-name gap-2 text-xl">
            {isCurrent ? <Check className="size-6" /> : <Play className="size-6" />}
            {isCurrent ? text.done : text.doNow}
          </div>
          <div aria-hidden="true" data-side="left" className="lane-reveal type-name justify-end gap-2 text-xl">
            {text.skip}
            <Forward className="size-6" />
          </div>
        </>
      )}
      <div ref={surfaceRef} {...swipeProps} className="lane-surface">
        {picker ??
          (isCurrent ? (
            <div {...start}>
              <div
                key="current"
                className="lane-enter px-4 pt-3.5 pb-3 sm:flex sm:items-center sm:gap-6 sm:px-6 sm:py-4"
              >
                <div className="flex min-w-0 flex-1 items-start gap-3 sm:items-center sm:gap-6">
                  <span
                    aria-hidden="true"
                    className="type-numeral text-track min-w-[1.02em] pt-1 text-[5rem] sm:text-[8rem]"
                  >
                    {number}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="type-label text-track-deep">{text.now}</p>
                    <h3 className="type-name mt-1 text-[1.625rem] sm:text-4xl">{name}</h3>
                    <p className="mt-2 flex flex-wrap items-baseline gap-x-1.5 gap-y-2 sm:mt-3">
                      <span className="sr-only">{planMessages[locale].prescription(lane.sets, lane.reps)}</span>
                      <span aria-hidden="true" className="type-numeral text-4xl sm:text-6xl">
                        {lane.sets}
                      </span>
                      <span aria-hidden="true" className="text-sm font-semibold">
                        {text.sets}
                      </span>
                      <span aria-hidden="true" className="type-numeral ml-2 text-4xl sm:text-6xl">
                        {lane.reps}
                      </span>
                      <span aria-hidden="true" className="text-sm font-semibold">
                        {text.reps}
                      </span>
                    </p>
                  </div>
                </div>
                <div className="mt-3.5 flex flex-wrap gap-1.5 *:flex-[1_0_auto] sm:mt-0 sm:w-[26rem] sm:gap-2">
                  <LaneButton primary disabled={disabled} aria-label={text.actions.done(name)} onClick={onDone}>
                    <Check aria-hidden="true" className="size-5 shrink-0" strokeWidth={3} />
                    {text.done}
                  </LaneButton>
                  <LaneButton disabled={disabled} aria-label={text.actions.skip(name)} onClick={onSkip}>
                    {text.skip}
                  </LaneButton>
                  <LaneButton
                    disabled={disabled || !canMoveDown}
                    aria-label={text.actions.later(name)}
                    onClick={onLater}
                  >
                    {text.later}
                  </LaneButton>
                  <LaneButton disabled={disabled} aria-label={text.actions.swap(name)} onClick={onSwap}>
                    {text.swap}
                  </LaneButton>
                </div>
              </div>
            </div>
          ) : (
            <div {...start}>
              <div className="flex min-h-14 items-stretch text-white sm:min-h-16">
                <button
                  type="button"
                  disabled={disabled || !isTodo}
                  aria-expanded={isTodo ? expanded : undefined}
                  aria-controls={expanded ? optionsId : undefined}
                  onClick={onToggle}
                  className="press-row flex min-w-0 flex-1 items-center gap-3 py-1.5 pl-4 text-left focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-white sm:gap-6 sm:pl-6"
                >
                  <span aria-hidden="true" className="type-numeral w-[1.5em] shrink-0 text-[2rem] sm:text-[2.5rem]">
                    {lane.status === "done" ? (
                      <Check className="size-8 sm:size-10" strokeWidth={4} />
                    ) : lane.status === "skipped" ? (
                      <X className="size-8 sm:size-10" strokeWidth={4} />
                    ) : (
                      number
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    {position === "next" && isTodo && <span className="type-label mb-1 block">{text.next}</span>}
                    {!isTodo && (
                      <>
                        <span className="sr-only">{text.states[lane.status]}</span>{" "}
                      </>
                    )}
                    <span
                      className={cn(
                        "type-name line-clamp-2 text-lg sm:text-2xl",
                        lane.status === "skipped" && "line-through decoration-2",
                      )}
                    >
                      {name}
                    </span>
                  </span>
                  <Prescription sets={lane.sets} reps={lane.reps} className="text-xl sm:text-3xl" />
                </button>
                {isTodo ? (
                  <button
                    type="button"
                    disabled={disabled}
                    aria-label={text.actions.reorder(name)}
                    className="inline-flex w-12 shrink-0 cursor-grab touch-none items-center justify-center select-none focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-white disabled:opacity-45 sm:w-16"
                    {...handleProps}
                  >
                    <GripVertical aria-hidden="true" className="size-5" />
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={disabled}
                    aria-label={text.actions.bringBack(name)}
                    title={text.bringBack}
                    onClick={onBringBack}
                    className="press inline-flex w-12 shrink-0 items-center justify-center focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-white disabled:opacity-45 sm:w-16"
                  >
                    <RotateCcw aria-hidden="true" className="size-5" />
                  </button>
                )}
              </div>
              {expanded && isTodo && (
                <div
                  id={optionsId}
                  role="group"
                  aria-label={text.actions.options(name)}
                  className="lane-enter flex flex-wrap gap-1.5 px-4 pb-3 text-white *:flex-[1_0_auto] sm:max-w-xl sm:px-6"
                >
                  <LaneButton
                    disabled={disabled}
                    aria-label={text.actions.doNow(name)}
                    onClick={onNow}
                    className="text-ink border-white bg-white"
                  >
                    {text.doNow}
                  </LaneButton>
                  <LaneButton
                    disabled={disabled || !canMoveUp}
                    aria-label={text.actions.up(name)}
                    title={text.up}
                    className="w-12"
                    onClick={() => {
                      onMove(-1);
                    }}
                  >
                    <ArrowUp aria-hidden="true" className="size-5" />
                  </LaneButton>
                  <LaneButton
                    disabled={disabled || !canMoveDown}
                    aria-label={text.actions.down(name)}
                    title={text.down}
                    className="w-12"
                    onClick={() => {
                      onMove(1);
                    }}
                  >
                    <ArrowDown aria-hidden="true" className="size-5" />
                  </LaneButton>
                  <LaneButton disabled={disabled} aria-label={text.actions.skip(name)} onClick={onSkip}>
                    {text.skip}
                  </LaneButton>
                  <LaneButton disabled={disabled} aria-label={text.actions.swap(name)} onClick={onSwap}>
                    <Replace aria-hidden="true" className="hidden size-4 sm:block" />
                    {text.swap}
                  </LaneButton>
                </div>
              )}
            </div>
          ))}
      </div>
    </li>
  );
}
