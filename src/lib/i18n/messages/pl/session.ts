import { selectPlural } from "../../format.ts";
import type { SessionMessages } from "../en/session.ts";

export const session = {
  title: "Trening w toku | Perfect Training Planner",
  loadFailedHeading: "Nie udało się wczytać treningu",
  loadFailedText: "Nic się nie zmieniło. Sprawdź połączenie i spróbuj ponownie.",
  dashboard: {
    start: "Zacznij trening",
    resume: "Kontynuuj trening",
    inProgress: "Trening w toku",
    marked: (marked: number, total: number) => `Za tobą ${marked} z ${total}`,
    startOver: "Zacznij od nowa",
  },
  close: "Zamknij i zachowaj postęp",
  plan: "Plan",
  position: (position: number, total: number) => `${position} z ${total}`,
  progress: (done: number, skipped: number, total: number) =>
    `Zrobione: ${done}, pominięte: ${skipped}, razem: ${total}`,
  sets: (sets: number) => selectPlural("pl", sets, { one: "seria", few: "serie", many: "serii" }),
  reps: (reps: number) => selectPlural("pl", reps, { one: "powtórzenie", few: "powtórzenia", many: "powtórzeń" }),
  next: "Następne",
  last: "To już ostatnie",
  done: "Zrobione",
  skip: "Pomiń",
  later: "Później",
  replace: "Wymień",
  undo: "Cofnij",
  undone: "Cofnięto.",
  events: {
    done: (name: string) => `Zrobione: ${name}`,
    skipped: (name: string) => `Pominięte: ${name}`,
    later: (name: string) => `Na koniec: ${name}`,
    replaced: (name: string) => `Teraz: ${name}`,
    added: (name: string) => `Dodane: ${name}`,
    moved: (name: string, position: number) => `${name}: teraz numer ${position} do zrobienia`,
  },
  noStorage: "Ta przeglądarka blokuje zapis danych. Nie zamykaj tej strony, bo stracisz postęp.",
  changedElsewhere: "Plan zmienił się gdzie indziej. Wszystko, co masz zrobione, nadal tu jest.",
  sheet: {
    title: "Twój plan",
    add: "Dodaj",
    finish: "Zakończ trening",
    now: "Teraz",
    done: "Zrobione",
    skipped: "Pominięte",
    doNow: (name: string) => `Zrób teraz: ${name}`,
    reorder: (name: string) => `Przenieś ${name}. Przeciągnij albo użyj strzałek w górę i w dół.`,
    full: (maximum: number) =>
      selectPlural("pl", maximum, {
        one: `Trening może mieć najwyżej ${maximum} ćwiczenie.`,
        few: `Trening może mieć najwyżej ${maximum} ćwiczenia.`,
        many: `Trening może mieć najwyżej ${maximum} ćwiczeń.`,
      }),
  },
  picker: {
    replaceTitle: (name: string) => `Zamiast: ${name}`,
    addTitle: "Dodaj ćwiczenie",
  },
  finish: {
    headingDone: "To już wszystko.",
    headingEarly: "Kończysz tutaj?",
    headingNone: "Nie ma czego zapisać.",
    summary: (count: number, total: number) => `Do historii trafi ${count} z ${total}.`,
    explanation: "Zapisują się tylko zaznaczone ćwiczenia i tylko one liczą się do regeneracji.",
    noneExplanation:
      "Żadne ćwiczenie nie jest zaznaczone. Zaznacz, co udało się zrobić, albo zamknij trening i zostaw plan na później.",
    listLabel: "Co zostanie zapisane",
    record: (name: string) => `Zapisz ${name}`,
    leftOut: "Nie trafi do historii",
    confirm: (count: number) =>
      selectPlural("pl", count, {
        one: `Zapisz ${count} ćwiczenie`,
        few: `Zapisz ${count} ćwiczenia`,
        many: `Zapisz ${count} ćwiczeń`,
      }),
    saving: "Zapisywanie…",
    back: "Wróć do treningu",
    keep: "Zostaw plan na później",
    errors: {
      validation_failed:
        "Nie udało się sprawdzić treningu. Jeśli któreś z tych ćwiczeń zostało usunięte gdzie indziej, odznacz je i spróbuj ponownie.",
      confirmation_required: "Nie udało się zapisać treningu. Nic nie przepadło, spróbuj ponownie.",
      unauthenticated: "Twoja sesja wygasła. Zaloguj się ponownie na tym urządzeniu, trening tu zostanie.",
      origin_rejected: "Kontrola bezpieczeństwa odrzuciła żądanie. Odśwież stronę i spróbuj ponownie.",
      persistence_failed: "Nie udało się zapisać treningu. Nic nie przepadło, spróbuj ponownie.",
      network: "Brak połączenia. Nic nie przepadło, spróbuj ponownie, gdy wróci zasięg.",
      unconfirmed: "Nie udało się sprawdzić, czy trening się zapisał. Spróbuj ponownie, nie zapisze się dwa razy.",
    },
  },
} satisfies SessionMessages;
