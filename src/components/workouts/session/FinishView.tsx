import { useEffect, useRef } from "react";
import { Check } from "lucide-react";
import { useLocale } from "@/components/i18n";
import { planMessages } from "@/lib/i18n/messages/plan";
import { sessionMessages } from "@/lib/i18n/messages/session";
import type { FinishErrorCode } from "@/lib/finish-workout";
import { currentItem, recordedItems, type WorkoutSession } from "@/lib/workout-session";
import { cn } from "@/lib/utils";

interface Props {
  session: WorkoutSession;
  nameOf: (exerciseId: string) => string;
  saving: boolean;
  error: { code: FinishErrorCode; requestId: string | null } | null;
  onToggle: (exerciseId: string, recorded: boolean) => void;
  onConfirm: () => void;
  onBack: () => void;
  onKeep: () => void;
}

/** Shows exactly what goes into the history before it goes there. */
export function FinishView({ session, nameOf, saving, error, onToggle, onConfirm, onBack, onKeep }: Props) {
  const locale = useLocale();
  const text = sessionMessages[locale].finish;
  const headingRef = useRef<HTMLHeadingElement>(null);
  const count = recordedItems(session).length;
  const unfinished = currentItem(session) !== null;

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  return (
    <div className="mx-auto flex min-h-dvh max-w-lg flex-col px-5 pt-[calc(3.5rem+env(safe-area-inset-top))]">
      <h1
        ref={headingRef}
        tabIndex={-1}
        className="text-4xl leading-none font-medium tracking-tight text-balance outline-none"
      >
        {count === 0 ? text.headingNone : unfinished ? text.headingEarly : text.headingDone}
      </h1>
      <p className="mt-4 text-lg leading-snug" role="status">
        {count === 0 ? text.noneExplanation : text.summary(count, session.items.length)}
      </p>
      {count > 0 && <p className="text-muted-foreground mt-1 leading-snug">{text.explanation}</p>}

      <ul aria-label={text.listLabel} className="mt-6 flex-1 pb-6">
        {session.items.map((item) => {
          const recorded = item.status === "done";
          const name = nameOf(item.exerciseId);
          return (
            <li key={item.exerciseId}>
              <label
                className={cn("press flex min-h-16 cursor-pointer items-center gap-4 py-2", saving && "opacity-60")}
              >
                <input
                  type="checkbox"
                  checked={recorded}
                  disabled={saving}
                  aria-label={text.record(name)}
                  onChange={() => {
                    onToggle(item.exerciseId, !recorded);
                  }}
                  className="peer sr-only"
                />
                <span
                  aria-hidden="true"
                  className={cn(
                    "peer-focus-visible:outline-ring flex size-7 shrink-0 items-center justify-center rounded-full border-2 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2",
                    recorded ? "border-primary bg-primary text-primary-foreground" : "border-input",
                  )}
                >
                  {recorded && <Check className="size-4" strokeWidth={3} />}
                </span>
                <span className="min-w-0">
                  <span
                    className={cn("block text-lg leading-snug wrap-break-word", !recorded && "text-muted-foreground")}
                  >
                    {name}
                  </span>
                  <span className="text-muted-foreground block text-sm tabular-nums">
                    {recorded ? planMessages[locale].prescription(item.sets, item.reps) : text.leftOut}
                  </span>
                </span>
              </label>
            </li>
          );
        })}
      </ul>

      <div className="bg-background sticky bottom-0 -mx-5 px-5 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        {error && (
          <p role="alert" className="text-destructive mb-3 leading-snug">
            {text.errors[error.code]}
            {error.requestId && (
              <span className="mt-1 block text-xs">
                {planMessages[locale].supportRequestId} {error.requestId}
              </span>
            )}
          </p>
        )}
        <button
          type="button"
          disabled={saving}
          onClick={count === 0 ? onKeep : onConfirm}
          className="press bg-primary text-primary-foreground min-h-16 w-full rounded-3xl px-5 text-xl font-semibold disabled:opacity-60"
        >
          {saving ? text.saving : count === 0 ? text.keep : text.confirm(count)}
        </button>
        {unfinished && (
          <button
            type="button"
            disabled={saving}
            onClick={onBack}
            className="press text-muted-foreground mt-1 min-h-12 w-full rounded-2xl font-medium disabled:opacity-60"
          >
            {text.back}
          </button>
        )}
      </div>
    </div>
  );
}
