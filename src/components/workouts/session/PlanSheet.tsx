import { Check, GripVertical, Minus, Plus } from "lucide-react";
import { useReorder } from "@/components/hooks/useReorder";
import { useLocale } from "@/components/i18n";
import { Sheet } from "@/components/ui/sheet";
import { planMessages } from "@/lib/i18n/messages/plan";
import { sessionMessages } from "@/lib/i18n/messages/session";
import { MAX_WORKOUT_EXERCISES } from "@/lib/manual-workout-builder";
import type { SessionItem, WorkoutSession } from "@/lib/workout-session";
import { cn } from "@/lib/utils";

interface Props {
  open: boolean;
  session: WorkoutSession;
  nameOf: (exerciseId: string) => string;
  onClose: () => void;
  onDoNow: (exerciseId: string) => void;
  onMove: (from: number, to: number) => void;
  onAdd: () => void;
  onFinish: () => void;
}

export function PlanSheet({ open, session, nameOf, onClose, onDoNow, onMove, onAdd, onFinish }: Props) {
  const locale = useLocale();
  const text = sessionMessages[locale].sheet;
  const { listRef, handleProps } = useReorder(onMove);
  const settled = session.items.filter(({ status }) => status !== "todo");
  const queue = session.items.filter(({ status }) => status === "todo");
  const full = session.items.length >= MAX_WORKOUT_EXERCISES;

  function row(item: SessionItem, current: boolean) {
    const name = nameOf(item.exerciseId);
    const done = item.status === "done";
    const details = (
      <>
        <span
          className={cn(
            "line-clamp-2 leading-snug wrap-break-word",
            item.status === "todo" ? "text-foreground" : "text-muted-foreground",
            current && "text-primary",
          )}
        >
          {name}
        </span>
        <span className="text-muted-foreground mt-0.5 flex items-center gap-1 text-sm tabular-nums">
          {item.status === "todo" ? (
            <>
              {current && `${text.now} · `}
              {planMessages[locale].prescription(item.sets, item.reps)}
            </>
          ) : (
            <>
              {done ? <Check aria-hidden="true" className="size-4" /> : <Minus aria-hidden="true" className="size-4" />}
              {done ? text.done : text.skipped}
            </>
          )}
        </span>
      </>
    );
    if (current) {
      return (
        <div aria-current="step" className="min-w-0 flex-1 py-2.5">
          {details}
        </div>
      );
    }
    return (
      <button
        type="button"
        aria-label={text.doNow(name)}
        onClick={() => {
          onDoNow(item.exerciseId);
        }}
        className="press min-w-0 flex-1 rounded-lg py-2.5 text-left"
      >
        {details}
      </button>
    );
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={text.title}
      footer={
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            disabled={full}
            onClick={onAdd}
            className="press bg-secondary inline-flex min-h-13 items-center justify-center gap-2 rounded-2xl px-3 font-medium disabled:opacity-45"
          >
            <Plus aria-hidden="true" className="size-5" /> {text.add}
          </button>
          <button type="button" onClick={onFinish} className="press bg-secondary min-h-13 rounded-2xl px-3 font-medium">
            {text.finish}
          </button>
        </div>
      }
    >
      {full && <p className="text-caution pb-3 text-sm">{text.full(MAX_WORKOUT_EXERCISES)}</p>}
      {settled.length > 0 && (
        <ul className="border-border border-b pb-2">
          {settled.map((item) => (
            <li key={item.exerciseId} className="flex min-h-15">
              {row(item, false)}
            </li>
          ))}
        </ul>
      )}
      <ol ref={listRef} className="pt-2">
        {queue.map((item, index) => (
          <li
            key={item.exerciseId}
            data-reorder-row
            className="bg-popover data-dragging:bg-secondary relative flex h-18 items-center gap-2 rounded-xl data-dragging:px-2"
          >
            {row(item, index === 0)}
            {queue.length > 1 && (
              <button
                type="button"
                aria-label={text.reorder(nameOf(item.exerciseId))}
                className="text-muted-foreground -mr-3 inline-flex size-12 shrink-0 cursor-grab touch-none items-center justify-center active:cursor-grabbing"
                {...handleProps(index, queue.length)}
              >
                <GripVertical aria-hidden="true" className="size-5" />
              </button>
            )}
          </li>
        ))}
      </ol>
    </Sheet>
  );
}
