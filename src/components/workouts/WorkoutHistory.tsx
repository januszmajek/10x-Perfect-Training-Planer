import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, CalendarDays, SlidersHorizontal } from "lucide-react";
import { LocaleProvider, useLocale } from "@/components/i18n";
import { WorkoutHistoryEntry } from "@/components/workouts/WorkoutHistoryEntry";
import {
  HISTORY_EQUIPMENT_OPTIONS,
  historyPresetRange,
  isCurrentHistoryRequest,
  localDateRangeToHistoryFilters,
  mergeWorkoutHistoryPage,
  parseWorkoutHistoryResponse,
  toWorkoutHistoryApiUrl,
  toWorkoutHistoryPageUrl,
  type MuscleOption,
  type WorkoutHistoryFilters,
  type WorkoutHistoryPage,
} from "@/lib/workout-history-client";
import { getMuscleLabel } from "@/lib/i18n/labels";
import type { Locale } from "@/lib/i18n/locale";
import { commonMessages } from "@/lib/i18n/messages/common";
import { historyMessages } from "@/lib/i18n/messages/history";
import type { HistoryMessages } from "@/lib/i18n/messages/en/history";
import type { EquipmentType } from "@/lib/manual-workout-builder";

interface Props {
  initialFilters: WorkoutHistoryFilters;
  initialPage: WorkoutHistoryPage;
  muscleOptions: MuscleOption[];
  locale: Locale;
}

interface LocalDateRange {
  start: string;
  end: string;
}

interface HistoryFailure {
  /** A key, so that the text follows the language. */
  key: keyof HistoryMessages["failures"];
  requestId: string | null;
  retryable: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function utcDateValue(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

function utcRangeFromFilters(filters: WorkoutHistoryFilters): LocalDateRange | null {
  const start = filters.completedFrom ? new Date(filters.completedFrom) : null;
  const exclusiveEnd = filters.completedBefore ? new Date(filters.completedBefore) : null;
  if (!start && !exclusiveEnd) return null;
  if ((start && Number.isNaN(start.getTime())) || (exclusiveEnd && Number.isNaN(exclusiveEnd.getTime()))) return null;
  exclusiveEnd?.setUTCDate(exclusiveEnd.getUTCDate() - 1);
  return {
    start: start ? utcDateValue(start) : "",
    end: exclusiveEnd ? utcDateValue(exclusiveEnd) : "",
  };
}

function openDatePicker(input: HTMLInputElement | null): void {
  try {
    input?.showPicker();
  } catch {
    input?.focus();
  }
}

function filtersFromControls(
  range: LocalDateRange | null,
  muscles: readonly string[],
  equipment: readonly EquipmentType[],
): WorkoutHistoryFilters | null {
  if (!range || (!range.start && !range.end))
    return { muscles: [...new Set(muscles)].sort(), equipment: [...equipment].sort() };
  const filters = localDateRangeToHistoryFilters(range, muscles);
  return filters ? { ...filters, equipment: [...equipment].sort() } : null;
}

function hasFilters(
  range: LocalDateRange | null,
  muscles: readonly string[],
  equipment: readonly EquipmentType[],
): boolean {
  return muscles.length > 0 || equipment.length > 0 || range !== null;
}

async function readFailure(response: Response): Promise<HistoryFailure> {
  const fallback: HistoryFailure = {
    key: "requestFailed",
    requestId: response.headers.get("X-Request-ID"),
    retryable: response.status >= 500,
  };
  try {
    const value: unknown = await response.json();
    if (!isRecord(value) || typeof value.requestId !== "string") return fallback;
    return { ...fallback, requestId: value.requestId };
  } catch {
    return fallback;
  }
}

function ErrorMessage({
  failure,
  retryLabel,
  onRetry,
}: {
  failure: HistoryFailure;
  retryLabel: string;
  onRetry: () => void;
}) {
  const text = historyMessages[useLocale()];
  return (
    <div
      role="alert"
      className="border-destructive/35 bg-destructive/8 text-destructive rounded-xl border px-4 py-3 text-sm"
    >
      <p>{text.failures[failure.key]}</p>
      {failure.requestId && (
        <p className="text-destructive mt-1 text-xs">
          {text.supportRequestId} {failure.requestId}
        </p>
      )}
      <button
        type="button"
        onClick={onRetry}
        className="border-destructive/35 text-destructive hover:bg-destructive/8 focus-visible:outline-ring mt-3 inline-flex min-h-11 items-center justify-center rounded-lg border px-3 py-2 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        {retryLabel}
      </button>
    </div>
  );
}

export default function WorkoutHistory({ locale, ...props }: Props) {
  return (
    <LocaleProvider locale={locale}>
      <HistoryView {...props} />
    </LocaleProvider>
  );
}

function HistoryView({ initialFilters, initialPage, muscleOptions }: Omit<Props, "locale">) {
  const locale = useLocale();
  const text = historyMessages[locale];
  const equipmentLabels = commonMessages[locale].equipment;
  const muscles = muscleOptions
    .map(({ code, name }) => ({ code, name: getMuscleLabel(locale, code, name) }))
    .sort((left, right) => left.name.localeCompare(right.name, locale));
  const [dateRange, setDateRange] = useState<LocalDateRange | null>(() => utcRangeFromFilters(initialFilters));
  const [selectedMuscles, setSelectedMuscles] = useState<string[]>(initialFilters.muscles);
  const [selectedEquipment, setSelectedEquipment] = useState<EquipmentType[]>(initialFilters.equipment ?? []);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [selectedPreset, setSelectedPreset] = useState<"all" | "7d" | "30d" | "90d" | "custom">(() =>
    initialFilters.completedFrom && initialFilters.completedBefore ? "custom" : "all",
  );
  const [page, setPage] = useState<WorkoutHistoryPage>(initialPage);
  const [committedFilters, setCommittedFilters] = useState<WorkoutHistoryFilters>(initialFilters);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
  const [isReplacing, setIsReplacing] = useState(false);
  const [isAppending, setIsAppending] = useState(false);
  const [refreshFailure, setRefreshFailure] = useState<HistoryFailure | null>(null);
  const [appendFailure, setAppendFailure] = useState<HistoryFailure | null>(null);
  const pageRef = useRef(initialPage);
  const requestRef = useRef<AbortController | null>(null);
  const debounceTimerRef = useRef<number | null>(null);
  const appendRetryTimerRef = useRef<number | null>(null);
  const appendRetryResolverRef = useRef<(() => void) | null>(null);
  const appendInFlightRef = useRef(false);
  const appendFailureLockedRef = useRef(false);
  const appendExitObservedRef = useRef(false);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const generationRef = useRef(0);
  const mountedRef = useRef(true);
  const clearFiltersRef = useRef<HTMLButtonElement>(null);
  const filterTriggerRef = useRef<HTMLButtonElement>(null);
  const startDateRef = useRef<HTMLInputElement>(null);
  const endDateRef = useRef<HTMLInputElement>(null);

  const toggleExpanded = useCallback((id: string) => {
    setExpandedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const cancelActiveWork = useCallback(() => {
    generationRef.current += 1;
    requestRef.current?.abort();
    requestRef.current = null;
    if (debounceTimerRef.current !== null) window.clearTimeout(debounceTimerRef.current);
    debounceTimerRef.current = null;
    if (appendRetryTimerRef.current !== null) window.clearTimeout(appendRetryTimerRef.current);
    appendRetryTimerRef.current = null;
    appendRetryResolverRef.current?.();
    appendRetryResolverRef.current = null;
    appendInFlightRef.current = false;
  }, []);

  const resetAppendRecovery = useCallback(() => {
    appendFailureLockedRef.current = false;
    appendExitObservedRef.current = false;
  }, []);

  const startReplacement = useCallback(
    async (filters: WorkoutHistoryFilters, shouldWriteUrl: boolean) => {
      cancelActiveWork();
      const generation = generationRef.current + 1;
      generationRef.current = generation;
      const controller = new AbortController();
      requestRef.current = controller;
      setIsReplacing(true);
      setIsAppending(false);
      resetAppendRecovery();
      setRefreshFailure(null);
      setAppendFailure(null);
      setExpandedIds(new Set());
      setCommittedFilters(filters);
      if (shouldWriteUrl) {
        // The ClientRouter restores this entry on Back and Forward. It ignores entries without its state.
        const state = window.history.state as { index?: number } | null;
        window.history.pushState(
          { index: (state?.index ?? 0) + 1, scrollX: 0, scrollY: 0 },
          "",
          toWorkoutHistoryPageUrl(filters),
        );
      }

      try {
        const response = await fetch(toWorkoutHistoryApiUrl(filters), {
          credentials: "same-origin",
          headers: { Accept: "application/json" },
          signal: controller.signal,
        });
        if (!response.ok) {
          const failure = await readFailure(response);
          if (mountedRef.current && isCurrentHistoryRequest(generation, generationRef.current))
            setRefreshFailure(failure);
          return;
        }
        const value: unknown = await response.json();
        const nextPage = parseWorkoutHistoryResponse(value);
        if (!nextPage) {
          if (mountedRef.current && isCurrentHistoryRequest(generation, generationRef.current)) {
            setRefreshFailure({
              key: "incomplete",
              requestId: response.headers.get("X-Request-ID"),
              retryable: false,
            });
          }
          return;
        }
        if (mountedRef.current && isCurrentHistoryRequest(generation, generationRef.current)) {
          pageRef.current = nextPage;
          setPage(nextPage);
        }
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
        if (mountedRef.current && isCurrentHistoryRequest(generation, generationRef.current)) {
          setRefreshFailure({
            key: "unreachable",
            requestId: null,
            retryable: true,
          });
        }
      } finally {
        if (mountedRef.current && isCurrentHistoryRequest(generation, generationRef.current)) {
          setIsReplacing(false);
          if (requestRef.current === controller) requestRef.current = null;
        }
      }
    },
    [cancelActiveWork, resetAppendRecovery],
  );

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      setDateRange(utcRangeFromFilters(initialFilters));
      setSelectedEquipment(initialFilters.equipment ?? []);
    });
    return () => {
      window.cancelAnimationFrame(frame);
    };
  }, [initialFilters]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      cancelActiveWork();
    };
  }, [cancelActiveWork]);

  useEffect(() => {
    if (!filtersOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setFiltersOpen(false);
    };
    const previousOverflow = document.body.style.overflow;
    const trigger = filterTriggerRef.current;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
      trigger?.focus();
    };
  }, [filtersOpen]);

  function scheduleReplacement(
    nextRange: LocalDateRange | null,
    nextMuscles: string[],
    immediate = false,
    nextEquipment: EquipmentType[] = selectedEquipment,
  ) {
    setDateRange(nextRange);
    setSelectedMuscles(nextMuscles);
    setSelectedEquipment(nextEquipment);
    const filters = filtersFromControls(nextRange, nextMuscles, nextEquipment);
    cancelActiveWork();
    const emptyPage = { entries: [], nextCursor: null } satisfies WorkoutHistoryPage;
    pageRef.current = emptyPage;
    setPage(emptyPage);
    setIsReplacing(false);
    resetAppendRecovery();
    setAppendFailure(null);
    if (!filters) {
      setRefreshFailure({
        key: "invalidDate",
        requestId: null,
        retryable: false,
      });
      return;
    }
    setRefreshFailure(null);
    setIsReplacing(true);
    const request = () => void startReplacement(filters, true);
    if (immediate) request();
    else debounceTimerRef.current = window.setTimeout(request, 250);
  }

  const loadMore = useCallback(async () => {
    const cursor = pageRef.current.nextCursor;
    if (!cursor || isReplacing || appendInFlightRef.current) return;
    cancelActiveWork();
    const generation = generationRef.current + 1;
    generationRef.current = generation;
    appendInFlightRef.current = true;
    setIsAppending(true);
    setAppendFailure(null);

    try {
      let failure: HistoryFailure | null = null;
      for (let attempt = 0; attempt <= 2; attempt += 1) {
        const controller = new AbortController();
        requestRef.current = controller;
        try {
          const response = await fetch(toWorkoutHistoryApiUrl(committedFilters, cursor), {
            credentials: "same-origin",
            headers: { Accept: "application/json" },
            signal: controller.signal,
          });
          if (!response.ok) {
            failure = await readFailure(response);
          } else {
            const value: unknown = await response.json();
            const nextPage = parseWorkoutHistoryResponse(value);
            if (!nextPage) {
              failure = {
                key: "appendIncomplete",
                requestId: response.headers.get("X-Request-ID"),
                retryable: false,
              };
            } else if (mountedRef.current && isCurrentHistoryRequest(generation, generationRef.current)) {
              setPage((current) => {
                const merged = mergeWorkoutHistoryPage(current, nextPage, "append");
                pageRef.current = merged;
                return merged;
              });
              return;
            } else {
              return;
            }
          }
        } catch (error) {
          if (error instanceof DOMException && error.name === "AbortError") return;
          failure = {
            key: "appendFailed",
            requestId: null,
            retryable: true,
          };
        } finally {
          if (requestRef.current === controller) requestRef.current = null;
        }
        if (!failure.retryable || attempt === 2) break;
        await new Promise<void>((resolve) => {
          const finish = () => {
            appendRetryTimerRef.current = null;
            appendRetryResolverRef.current = null;
            resolve();
          };
          appendRetryResolverRef.current = finish;
          appendRetryTimerRef.current = window.setTimeout(finish, 500 * (attempt + 1));
        });
        if (!mountedRef.current || !isCurrentHistoryRequest(generation, generationRef.current)) return;
      }
      if (mountedRef.current && isCurrentHistoryRequest(generation, generationRef.current)) {
        appendFailureLockedRef.current = true;
        appendExitObservedRef.current = false;
        setAppendFailure(failure);
      }
    } finally {
      if (mountedRef.current && isCurrentHistoryRequest(generation, generationRef.current)) {
        setIsAppending(false);
      }
      if (isCurrentHistoryRequest(generation, generationRef.current)) appendInFlightRef.current = false;
    }
  }, [cancelActiveWork, committedFilters, isReplacing]);

  useEffect(() => {
    const target = sentinelRef.current;
    if (!target || !page.nextCursor || isReplacing || isAppending) return;
    const handleIntersection: IntersectionObserverCallback = ([entry]) => {
      if (!entry.isIntersecting) {
        appendExitObservedRef.current = true;
        return;
      }
      if (appendFailureLockedRef.current) {
        if (!appendExitObservedRef.current) return;
        resetAppendRecovery();
        setAppendFailure(null);
      }
      void loadMore();
    };
    let observer = new IntersectionObserver(handleIntersection, { rootMargin: "0px 0px 400px" });
    observer.observe(target);
    // Look further ahead only while the user scrolls. An idle list or a failed load keeps the short distance.
    const lookFurtherAhead = () => {
      if (appendFailureLockedRef.current) return;
      observer.disconnect();
      observer = new IntersectionObserver(handleIntersection, { rootMargin: "0px 0px 2400px" });
      observer.observe(target);
    };
    window.addEventListener("scroll", lookFurtherAhead, { once: true, passive: true });
    return () => {
      window.removeEventListener("scroll", lookFurtherAhead);
      observer.disconnect();
    };
  }, [isAppending, isReplacing, loadMore, page.nextCursor, resetAppendRecovery]);

  const filtersActive = hasFilters(dateRange, selectedMuscles, selectedEquipment);
  const initialView = !filtersActive && page.entries.length === 0;
  const visibleMuscles = dateRange
    ? [
        dateRange.start === "" ? text.filters.startDate : dateRange.start,
        dateRange.end === "" ? text.filters.endDate : dateRange.end,
      ]
    : [];
  function muscleFacet(options: MuscleOption[]) {
    const count = options.filter((option) => selectedMuscles.includes(option.code)).length;
    return (
      <details className="border-border bg-background mt-4 rounded-xl border p-4">
        <summary className="text-foreground cursor-pointer text-sm font-semibold">
          {text.filters.musclesSelected(count)}
        </summary>
        <div className="mt-3 grid gap-2">
          {options.map((muscle) => {
            const selected = selectedMuscles.includes(muscle.code);
            return (
              <label key={muscle.code} className="text-muted-foreground flex min-h-11 items-center gap-3 text-sm">
                <input
                  type="checkbox"
                  checked={selected}
                  onChange={() => {
                    const next = selected
                      ? selectedMuscles.filter((code) => code !== muscle.code)
                      : [...selectedMuscles, muscle.code].sort();
                    scheduleReplacement(dateRange, next, true);
                  }}
                  className="accent-primary size-4"
                />
                {muscle.name}
              </label>
            );
          })}
        </div>
      </details>
    );
  }

  return (
    <section aria-label={text.regionLabel} aria-busy={isReplacing || isAppending}>
      {filtersOpen && (
        <button
          aria-label={text.filters.close}
          className="bg-scrim fixed inset-0 z-[100] lg:hidden"
          onClick={() => {
            setFiltersOpen(false);
          }}
        />
      )}
      <div className="grid gap-5 lg:grid-cols-[17rem_minmax(0,1fr)] lg:items-start">
        <aside
          className={`border-border bg-popover lg:bg-background/60 fixed inset-y-0 z-[110] w-[min(20rem,calc(100vw-2rem))] overflow-y-auto rounded-r-xl border p-4 transition-[left] duration-300 lg:static lg:left-auto lg:w-auto lg:overflow-visible lg:rounded-xl lg:p-5 lg:shadow-none ${filtersOpen ? "left-0" : "-left-full"}`}
        >
          <div className="border-border flex items-center justify-between gap-3 border-b pb-4">
            <button
              type="button"
              aria-label={text.filters.close}
              onClick={() => {
                setFiltersOpen(false);
              }}
              className="border-border text-foreground inline-flex size-10 items-center justify-center rounded-lg border lg:hidden"
            >
              <ArrowLeft aria-hidden="true" className="size-5" />
            </button>
            <h2 className="text-foreground mr-auto text-xl font-bold">{text.filters.heading}</h2>
            <button
              ref={clearFiltersRef}
              type="button"
              disabled={!filtersActive}
              onClick={() => {
                scheduleReplacement(null, [], true, []);
                window.requestAnimationFrame(() => clearFiltersRef.current?.focus());
              }}
              className="border-border text-foreground hover:bg-muted focus-visible:outline-ring inline-flex min-h-9 shrink-0 items-center justify-center rounded-lg border px-2 py-1 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-45"
            >
              {text.filters.reset}
            </button>
          </div>

          <details className="border-border bg-background mt-4 rounded-xl border p-4">
            <summary className="text-foreground cursor-pointer text-sm font-semibold">{text.filters.date}</summary>
            <fieldset className="mt-4 grid gap-2">
              <legend className="sr-only">{text.filters.dateRange}</legend>
              {(["all", "7d", "30d", "90d"] as const).map((preset) => (
                <label key={preset} className="text-muted-foreground flex min-h-10 items-center gap-3 text-sm">
                  <input
                    type="radio"
                    name="history-date-preset"
                    checked={selectedPreset === preset}
                    onChange={() => {
                      setSelectedPreset(preset);
                      scheduleReplacement(historyPresetRange(preset), selectedMuscles, true);
                    }}
                    className="accent-primary size-4"
                  />
                  {text.filters.presets[preset]}
                </label>
              ))}
            </fieldset>
            <div className="border-border mt-4 grid gap-3 border-t pt-4">
              <div>
                <label htmlFor="history-start-date" className="text-foreground text-sm font-medium">
                  {text.filters.startDate}
                </label>
                <div className="text-foreground relative mt-2">
                  <input
                    ref={startDateRef}
                    id="history-start-date"
                    type="date"
                    value={dateRange?.start ?? ""}
                    onClick={(event) => {
                      openDatePicker(event.currentTarget);
                    }}
                    onChange={(event) => {
                      setSelectedPreset("custom");
                      scheduleReplacement({ start: event.target.value, end: dateRange?.end ?? "" }, selectedMuscles);
                    }}
                    className="calendar-date-input border-border bg-background/60 text-foreground focus-visible:outline-ring min-h-11 w-full rounded-lg border py-2 pr-10 pl-3 focus-visible:outline-2 focus-visible:outline-offset-2"
                  />
                  <button
                    type="button"
                    aria-label={text.filters.openStartDatePicker}
                    onClick={() => {
                      openDatePicker(startDateRef.current);
                    }}
                    className="focus-visible:outline-ring absolute top-1/2 right-1 inline-flex size-9 -translate-y-1/2 items-center justify-center rounded-md text-current focus-visible:outline-2 focus-visible:outline-offset-1"
                  >
                    <CalendarDays aria-hidden="true" className="size-4" />
                  </button>
                </div>
              </div>
              <div>
                <label htmlFor="history-end-date" className="text-foreground text-sm font-medium">
                  {text.filters.endDate}
                </label>
                <div className="text-foreground relative mt-2">
                  <input
                    ref={endDateRef}
                    id="history-end-date"
                    type="date"
                    value={dateRange?.end ?? ""}
                    onClick={(event) => {
                      openDatePicker(event.currentTarget);
                    }}
                    onChange={(event) => {
                      setSelectedPreset("custom");
                      scheduleReplacement({ start: dateRange?.start ?? "", end: event.target.value }, selectedMuscles);
                    }}
                    className="calendar-date-input border-border bg-background/60 text-foreground focus-visible:outline-ring min-h-11 w-full rounded-lg border py-2 pr-10 pl-3 focus-visible:outline-2 focus-visible:outline-offset-2"
                  />
                  <button
                    type="button"
                    aria-label={text.filters.openEndDatePicker}
                    onClick={() => {
                      openDatePicker(endDateRef.current);
                    }}
                    className="focus-visible:outline-ring absolute top-1/2 right-1 inline-flex size-9 -translate-y-1/2 items-center justify-center rounded-md text-current focus-visible:outline-2 focus-visible:outline-offset-1"
                  >
                    <CalendarDays aria-hidden="true" className="size-4" />
                  </button>
                </div>
              </div>
            </div>
          </details>

          {muscleFacet(muscles)}

          <details className="border-border bg-background mt-4 rounded-xl border p-4">
            <summary className="text-foreground cursor-pointer text-sm font-semibold">
              {text.filters.equipmentSelected(selectedEquipment.length)}
            </summary>
            <div className="mt-3 grid gap-2">
              {HISTORY_EQUIPMENT_OPTIONS.map((equipment) => (
                <label key={equipment} className="text-muted-foreground flex min-h-11 items-center gap-3 text-sm">
                  <input
                    type="checkbox"
                    checked={selectedEquipment.includes(equipment)}
                    onChange={() => {
                      const next = selectedEquipment.includes(equipment)
                        ? selectedEquipment.filter((item) => item !== equipment)
                        : [...selectedEquipment, equipment];
                      scheduleReplacement(dateRange, selectedMuscles, true, next);
                    }}
                    className="accent-primary size-4"
                  />
                  {equipmentLabels[equipment]}
                </label>
              ))}
            </div>
          </details>

          {filtersActive && (
            <p className="text-muted-foreground mt-4 text-sm">
              {text.filters.active(
                [
                  ...visibleMuscles,
                  ...selectedMuscles.map((code) => muscles.find((option) => option.code === code)?.name ?? code),
                  ...selectedEquipment.map((equipment) => equipmentLabels[equipment]),
                ].join(", "),
              )}
            </p>
          )}
        </aside>

        <div className="min-w-0">
          <button
            ref={filterTriggerRef}
            type="button"
            onClick={() => {
              setFiltersOpen(true);
            }}
            className="border-border text-foreground mb-4 inline-flex min-h-11 items-center gap-2 rounded-lg border px-3 py-2 text-sm font-semibold lg:hidden"
          >
            <SlidersHorizontal aria-hidden="true" className="size-4" /> {text.filters.open}
          </button>
          <p aria-atomic="true" aria-live="polite" className="sr-only">
            {isReplacing
              ? text.status.updatingAnnouncement
              : isAppending
                ? text.status.loadingMoreAnnouncement
                : text.status.shownAnnouncement(page.entries.length)}
          </p>

          {refreshFailure && (
            <div className="mt-5">
              <ErrorMessage
                failure={refreshFailure}
                retryLabel={text.retryHistory}
                onRetry={() => void startReplacement(committedFilters, false)}
              />
            </div>
          )}

          <div className="mt-5 flex items-baseline justify-between gap-3">
            <p className="text-muted-foreground text-sm">
              {isReplacing ? text.status.updating : text.status.shown(page.entries.length)}
            </p>
          </div>

          {page.entries.length === 0 && !isReplacing ? (
            <div className="border-border mt-5 rounded-xl border border-dashed px-4 py-8 text-center">
              <p className="text-foreground font-semibold">
                {initialView ? text.empty.heading : text.noMatches.heading}
              </p>
              <p className="text-muted-foreground mt-2 text-sm leading-6">
                {initialView ? text.empty.text : text.noMatches.text}
              </p>
              {initialView ? (
                <a
                  href="/dashboard"
                  className="bg-primary text-primary-foreground hover:bg-primary focus-visible:outline-ring mt-5 inline-flex min-h-11 items-center justify-center rounded-lg px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2"
                >
                  {text.empty.goToDashboard}
                </a>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    scheduleReplacement(null, [], true);
                    window.requestAnimationFrame(() => clearFiltersRef.current?.focus());
                  }}
                  className="border-border text-foreground hover:bg-muted focus-visible:outline-ring mt-5 inline-flex min-h-11 items-center justify-center rounded-lg border px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2"
                >
                  {text.noMatches.clear}
                </button>
              )}
            </div>
          ) : (
            <ol className="mt-5 space-y-3" aria-label={text.completedWorkoutsLabel}>
              {page.entries.map((entry) => (
                <WorkoutHistoryEntry
                  key={entry.id}
                  entry={entry}
                  expanded={expandedIds.has(entry.id)}
                  onToggle={toggleExpanded}
                />
              ))}
            </ol>
          )}

          {(page.nextCursor !== null || appendFailure !== null) && (
            <div className="mt-5">
              {appendFailure && (
                <div
                  role="alert"
                  className="border-destructive/35 bg-destructive/8 text-destructive rounded-xl border px-4 py-3 text-sm"
                >
                  <p>{text.failures[appendFailure.key]}</p>
                  {appendFailure.requestId && (
                    <p className="text-destructive mt-1 text-xs">
                      {text.supportRequestId} {appendFailure.requestId}
                    </p>
                  )}
                  <p className="text-destructive mt-2 text-xs">{text.scrollToRetry}</p>
                </div>
              )}
              {page.nextCursor && <div ref={sentinelRef} aria-hidden="true" className="mt-3 h-px" />}
              {isAppending && (
                <div className="text-muted-foreground mt-3 flex items-center gap-2 text-sm">
                  <span
                    aria-hidden="true"
                    className="border-primary/40 border-t-primary size-4 animate-spin rounded-full border-2"
                  />
                  {text.status.loadingMore}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
