import { selectPlural } from "../../format.ts";
import type { PlanMessages } from "../en/plan.ts";

const setForms = (sets: number) => selectPlural("pl", sets, { one: "seria", few: "serie", many: "serii" });
const repForms = (reps: number) =>
  selectPlural("pl", reps, { one: "powtórzenie", few: "powtórzenia", many: "powtórzeń" });

export const plan = {
  page: {
    title: "Pulpit | Perfect Training Planner",
    heading: "Pulpit",
    loadFailedHeading: "Nie udało się wczytać zaplanowanego treningu",
    loadFailedText: "Odśwież stronę i spróbuj ponownie. Żadne dane treningu się nie zmieniły.",
    emptyHeading: "Nie masz jeszcze zaplanowanego treningu",
    emptyText:
      "Wygeneruj z AI zbalansowany trening na start albo wybierz ćwiczenia samodzielnie i ułóż plan z seriami i powtórzeniami.",
  },
  origin: { manual: "Trening ułożony ręcznie", ai: "Trening przygotowany przez AI" },
  created: "Utworzono",
  creationTimeUnavailable: "Data utworzenia niedostępna",
  markDone: "Oznacz jako wykonany",
  editWorkout: "Edytuj trening",
  buildReplacement: "Ułóż nowy trening",
  deleteWorkout: "Usuń trening",
  exerciseListLabel: "Ćwiczenia zaplanowanego treningu",
  prescription: (sets: number, reps: number) => `${sets} ${setForms(sets)} × ${reps} ${repForms(reps)}`,
  supportRequestId: "Identyfikator zgłoszenia:",
  completion: {
    scheduled: "Za pięć sekund trening zostanie oznaczony jako wykonany.",
    announcement:
      "Za pięć sekund albo po opuszczeniu tej strony trening zostanie oznaczony jako wykonany. Możesz cofnąć albo zakończyć teraz.",
    marking: "Oznaczanie treningu jako wykonanego…",
    markingAnnouncement: "Oznaczanie treningu jako wykonanego.",
    finishNow: "Zakończ teraz",
    undo: "Cofnij",
    errors: {
      validation_failed: "Nie udało się sprawdzić żądania. Odśwież pulpit i spróbuj ponownie.",
      confirmation_required: "Nie udało się potwierdzić oznaczenia treningu. Odśwież pulpit i spróbuj ponownie.",
      stale_plan: "Zaplanowany trening zmienił się, zanim został oznaczony jako wykonany. Pulpit został odświeżony.",
      unauthenticated: "Twoja sesja wygasła. Zaloguj się ponownie, zanim oznaczysz trening jako wykonany.",
      origin_rejected: "Kontrola bezpieczeństwa odrzuciła żądanie. Odśwież pulpit i spróbuj ponownie.",
      persistence_failed:
        "Nie udało się oznaczyć treningu jako wykonanego. Twój zaplanowany trening się nie zmienił, spróbuj ponownie.",
      unchanged: "Nie udało się zakończyć oznaczania. Twój trening nadal jest zaplanowany, więc spróbuj ponownie.",
      unconfirmed: "Nie udało się potwierdzić oznaczenia treningu. Odśwież pulpit i spróbuj ponownie.",
    },
  },
  deleteDialog: {
    eyebrow: "Usuwanie zaplanowanego treningu",
    title: {
      manual: "Trwale usunąć ten trening ułożony ręcznie?",
      ai: "Trwale usunąć ten trening przygotowany przez AI?",
    },
    description: (count: number) =>
      selectPlural("pl", count, {
        one: `Z tego zaplanowanego treningu zniknie ${count} ćwiczenie. Tej operacji nie można cofnąć.`,
        few: `Z tego zaplanowanego treningu znikną ${count} ćwiczenia. Tej operacji nie można cofnąć.`,
        many: `Z tego zaplanowanego treningu zniknie ${count} ćwiczeń. Tej operacji nie można cofnąć.`,
      }),
    cancel: "Anuluj",
    confirm: "Usuń trwale",
    deleting: "Usuwanie…",
    errors: {
      validation_failed: "Nie udało się sprawdzić żądania usunięcia. Odśwież pulpit i spróbuj ponownie.",
      confirmation_required: "Ta operacja wymaga potwierdzenia. Otwórz okno usuwania jeszcze raz.",
      stale_plan: "Zaplanowany trening zmienił się, zanim został usunięty. Pulpit został odświeżony.",
      unauthenticated: "Twoja sesja wygasła. Zaloguj się ponownie, zanim usuniesz ten trening.",
      origin_rejected: "Kontrola bezpieczeństwa odrzuciła żądanie. Odśwież pulpit i spróbuj ponownie.",
      persistence_failed: "Nie udało się usunąć treningu. Twój zaplanowany trening się nie zmienił, spróbuj ponownie.",
      network: "Żądanie sieciowe nie zostało zakończone. Twój zaplanowany trening się nie zmienił, spróbuj ponownie.",
    },
  },
} satisfies PlanMessages;
