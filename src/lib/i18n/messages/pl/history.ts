import { selectPlural } from "../../format.ts";
import type { HistoryMessages } from "../en/history.ts";

const shownWorkouts = (count: number) =>
  selectPlural("pl", count, {
    one: `Pokazany ${count} trening`,
    few: `Pokazane ${count} treningi`,
    many: `Pokazanych ${count} treningów`,
  });
const setForms = (sets: number) => selectPlural("pl", sets, { one: "seria", few: "serie", many: "serii" });
const repForms = (reps: number) =>
  selectPlural("pl", reps, { one: "powtórzenie", few: "powtórzenia", many: "powtórzeń" });

export const history = {
  page: {
    title: "Historia | Perfect Training Planner",
    heading: "Historia treningów",
    loadFailedHeading: "Nie udało się wczytać historii treningów",
    loadFailedText: "Odśwież stronę albo wróć na pulpit. Żadne dane treningu się nie zmieniły.",
    tryAgain: "Spróbuj ponownie",
    returnToDashboard: "Wróć na pulpit",
  },
  regionLabel: "Historia wykonanych treningów",
  filters: {
    close: "Zamknij filtry",
    heading: "Filtry",
    reset: "Wyczyść filtry",
    open: "Filtry",
    date: "Data",
    dateRange: "Zakres dat",
    presets: { all: "Cały okres", "7d": "Ostatnie 7 dni", "30d": "Ostatnie 30 dni", "90d": "Ostatnie 90 dni" },
    startDate: "Data początkowa",
    endDate: "Data końcowa",
    openStartDatePicker: "Otwórz kalendarz daty początkowej",
    openEndDatePicker: "Otwórz kalendarz daty końcowej",
    musclesSelected: (count: number) => `Mięśnie (wybrane: ${count})`,
    equipmentSelected: (count: number) => `Sprzęt (wybrane: ${count})`,
    active: (filters: string) => `Aktywne filtry: ${filters}`,
  },
  status: {
    updatingAnnouncement: "Aktualizowanie historii.",
    updating: "Aktualizowanie historii…",
    loadingMoreAnnouncement: "Wczytywanie kolejnych treningów.",
    loadingMore: "Wczytywanie kolejnych treningów…",
    shownAnnouncement: (count: number) => `${shownWorkouts(count)}.`,
    shown: (count: number) => shownWorkouts(count),
  },
  empty: {
    heading: "Nie masz jeszcze wykonanych treningów",
    text: "Oznacz zaplanowany trening jako wykonany, a pojawi się tutaj z całym planem.",
    goToDashboard: "Przejdź na pulpit",
  },
  noMatches: {
    heading: "Żaden trening nie pasuje do filtrów",
    text: "Wybierz szerszy zakres dat albo odznacz część partii mięśniowych.",
    clear: "Usuń filtry",
  },
  failures: {
    requestFailed: "Nie udało się pobrać historii. Spróbuj ponownie.",
    incomplete: "Serwer przesłał niepełną historię. Spróbuj ponownie.",
    unreachable: "Nie udało się połączyć z serwerem, żeby pobrać historię. Spróbuj ponownie.",
    invalidDate: "Wybierz poprawną datę, zanim przefiltrujesz historię.",
    appendIncomplete: "Kolejna część historii jest niepełna. Wczytane treningi są nadal dostępne.",
    appendFailed: "Nie udało się wczytać kolejnej części historii. Wczytane treningi są nadal dostępne.",
  },
  supportRequestId: "Identyfikator zgłoszenia:",
  retryHistory: "Wczytaj historię ponownie",
  scrollToRetry: "Przewiń w górę i wróć na koniec listy, aby spróbować ponownie.",
  completedWorkoutsLabel: "Wykonane treningi",
  entry: {
    title: { manual: "Trening ułożony ręcznie", ai: "Trening przygotowany przez AI" },
    completed: (date: string) => `Wykonano ${date}`,
    completionTimeUnavailable: "Data wykonania niedostępna",
    exerciseCount: (count: number) =>
      selectPlural("pl", count, {
        one: `${count} ćwiczenie`,
        few: `${count} ćwiczenia`,
        many: `${count} ćwiczeń`,
      }),
    involvedMusclesLabel: "Trenowane partie mięśniowe",
    showDetails: "Pokaż szczegóły",
    hideDetails: "Ukryj szczegóły",
    originAndCreated: {
      manual: "Sposób ułożenia: ręcznie · Utworzono",
      ai: "Sposób ułożenia: AI · Utworzono",
    },
    prescriptionLabel: {
      manual: "Plan treningu ułożonego ręcznie",
      ai: "Plan treningu przygotowanego przez AI",
    },
    prescription: (sets: number, reps: number) => `${sets} ${setForms(sets)} × ${reps} ${repForms(reps)}`,
    muscleRolesLabel: (name: string) => `Rola partii mięśniowych: ${name}`,
  },
} satisfies HistoryMessages;
