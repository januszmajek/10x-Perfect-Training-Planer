import { selectPlural } from "../../format.ts";
import type { WorkoutsMessages } from "../en/workouts.ts";

const generationFailed = "Nie udało się wygenerować treningu";
const exerciseRetry = "Nie udało się zapisać ćwiczenia. Twoje dane nadal tu są, spróbuj ponownie.";
const validationFailed =
  "Nie udało się sprawdzić treningu. Przejrzyj wszystkie serie i powtórzenia. Jeśli ćwiczenie zostało usunięte gdzie indziej, usuń je z tego treningu.";
const sessionExpired = "Twoja sesja wygasła. Zaloguj się ponownie, zanim zapiszesz ten szkic.";
const saveRejected = "Kontrola bezpieczeństwa odrzuciła zapis. Odśwież stronę i spróbuj ponownie.";

export const workouts = {
  builderPage: {
    title: "Kreator treningu | Perfect Training Planner",
    heading: "Następny trening",
    loadFailedHeading: "Nie udało się wczytać kreatora treningu",
    loadFailedText: "Twój zaplanowany trening się nie zmienił. Odśwież stronę albo wróć na pulpit.",
  },
  editorPage: {
    title: "Edycja treningu | Perfect Training Planner",
    heading: "Edytuj trening",
    loadFailedHeading: "Nie udało się wczytać zaplanowanego treningu",
    loadFailedText: "Żadne dane treningu się nie zmieniły. Wczytaj edytor ponownie albo wróć na pulpit.",
  },
  tryAgain: "Spróbuj ponownie",
  returnToDashboard: "Wróć na pulpit",
  saving: "Zapisywanie…",
  keepEditing: "Edytuj dalej",
  supportRequestId: "Identyfikator zgłoszenia:",
  ai: {
    heading: "Propozycja treningu od AI",
    description:
      "Wygeneruj zbalansowany trening całego ciała, a przed zapisaniem zmień dowolne ćwiczenie, serie i powtórzenia.",
    markAll: "Zaznacz wszystkie",
    unmarkAll: "Odznacz wszystkie",
    generate: "Wygeneruj trening",
    replaceSelected: (count: number) => (count === 0 ? "Wymień zaznaczone" : `Wymień zaznaczone (${count})`),
    generating: "Generowanie…",
    keyPrompt: <T>(accountLink: T) => ["Aby włączyć generowanie, dodaj klucz OpenRouter na stronie ", accountLink, "."],
    accountLink: "Konto",
    goToAccount: "Przejdź do konta",
    hints: {
      mark_to_replace: "Zaznacz ćwiczenia do wymiany albo użyj „Zaznacz wszystkie”, aby dostać nowy trening.",
      too_many_kept: "Przy wymianie zostaw najwyżej 6 ćwiczeń.",
      marked_exceeds_slots: (keptCount: number, markLimit: number) =>
        `Trening AI ma najwyżej 7 ćwiczeń. Zostawiasz ${keptCount}, więc zaznacz najwyżej ${markLimit}.`,
      invalid_kept_prescription: "Przed wymianą popraw wyróżnione serie i powtórzenia.",
    },
    errors: {
      validation_failed: "Nie udało się sprawdzić żądania propozycji. Odśwież stronę i spróbuj ponownie.",
      unauthenticated: "Twoja sesja wygasła. Zaloguj się ponownie, zanim wygenerujesz trening.",
      origin_rejected: "Kontrola bezpieczeństwa odrzuciła żądanie. Odśwież stronę i spróbuj ponownie.",
      persistence_failed: "Planowanie treningów jest chwilowo niedostępne. Twój szkic się nie zmienił.",
      confirmation_required: "Zastąpienie zaplanowanego treningu wymaga potwierdzenia.",
      stale_confirmation: "Potwierdzenie mniejszego treningu straciło ważność. Wygeneruj trening jeszcze raz.",
      insufficient_recovered_candidates:
        "Po uwzględnieniu regeneracji i Twoich preferencji pasuje mniej niż trzy ćwiczenia. Układaj dalej ręcznie.",
      replacement_not_feasible:
        "Żadne ćwiczenie nie pasuje jako zamiennik do tych, które zostawiasz. Ćwiczenia już wymienione w tym szkicu nie są proponowane ponownie. Twój szkic się nie zmienił. Zaznacz mniej ćwiczeń, użyj „Zaznacz wszystkie”, aby zacząć od nowego treningu (to czyści wcześniejsze wymiany), albo edytuj ręcznie.",
      stale_plan: "Twój zaplanowany trening zmienił się gdzie indziej. Odśwież go, zanim zapiszesz ten szkic.",
      history_aware_not_available:
        "Spersonalizowane propozycje AI pojawią się później. Ten zbalansowany trening na start jest dostępny tylko przed pierwszym wykonanym treningiem.",
      key_not_configured: "Dodaj klucz OpenRouter na stronie Konto, zanim wygenerujesz trening.",
      key_encryption_unavailable: "Konfiguracja klucza jest chwilowo niedostępna. Twój szkic się nie zmienił.",
      key_rejected: "Twój klucz OpenRouter został odrzucony. Usuń go na stronie Konto, dodaj nowy i spróbuj ponownie.",
      rate_limited: "Twój klucz OpenRouter osiągnął limit zapytań. Poczekaj chwilę i wygeneruj ponownie.",
      timeout: "Generowanie trwało zbyt długo. Twój szkic się nie zmienił, spróbuj ponownie, gdy zechcesz.",
      provider_unavailable: "Dostawca AI jest chwilowo niedostępny. Twój szkic się nie zmienił, spróbuj ponownie.",
      invalid_output:
        "Odpowiedź AI nie była poprawnym, zbalansowanym treningiem. Twój szkic się nie zmienił, spróbuj ponownie.",
      catalogue_context_too_large: "Nie udało się przygotować katalogu ćwiczeń do generowania.",
      model_not_configured: "Generowanie treningów przez AI jest chwilowo niedostępne. Twój szkic się nie zmienił.",
    },
    headlines: {
      validation_failed: generationFailed,
      unauthenticated: generationFailed,
      origin_rejected: generationFailed,
      persistence_failed: generationFailed,
      confirmation_required: generationFailed,
      stale_confirmation: generationFailed,
      insufficient_recovered_candidates: generationFailed,
      replacement_not_feasible: "Brak pasujących zamienników",
      stale_plan: generationFailed,
      history_aware_not_available: generationFailed,
      key_not_configured: "Sprawdź swój klucz OpenRouter",
      key_encryption_unavailable: generationFailed,
      key_rejected: "Sprawdź swój klucz OpenRouter",
      rate_limited: "Osiągnięto limit OpenRouter",
      timeout: "Generowanie trwało zbyt długo",
      provider_unavailable: "Dostawca AI jest niedostępny",
      invalid_output: "AI zwróciło niezbalansowany trening",
      catalogue_context_too_large: generationFailed,
      model_not_configured: generationFailed,
    },
  },
  builder: {
    saveWorkout: "Zapisz trening",
    saveErrors: {
      validation_failed: validationFailed,
      unauthenticated: sessionExpired,
      origin_rejected: saveRejected,
      persistence_failed:
        "Nie udało się zapisać treningu. Twój szkic i zaplanowany trening się nie zmieniły, spróbuj ponownie.",
      stale_plan:
        "Zaplanowany trening zmienił się przed zastąpieniem. Sprawdź jego najnowszą wersję i potwierdź jeszcze raz.",
      confirmation_required: "Masz już zaplanowany trening. Sprawdź go i potwierdź zastąpienie.",
      latestPlanMissing:
        "Ostatni zaplanowany trening już nie istnieje. Twój szkic został zachowany, zapisz go jeszcze raz.",
      latestPlanLoadFailed:
        "Zaplanowany trening się zmienił, ale nie udało się wczytać jego najnowszej wersji. Twój szkic nadal tu jest.",
      planChanged: "Zaplanowany trening zmienił się, zanim udało się go zapisać.",
      notSaved: "Nie udało się zapisać treningu. Twój szkic się nie zmienił.",
      network:
        "Żądanie sieciowe nie zostało zakończone. Twój szkic i zaplanowany trening się nie zmieniły, spróbuj ponownie.",
    },
    preferenceLoadFailed: "Nie udało się wczytać Twoich preferencji poleceń. Odśwież stronę i spróbuj ponownie.",
    preferenceSaveFailed: "Nie udało się zapisać Twojej preferencji. Ten szkic się nie zmienił, spróbuj ponownie.",
    listOnlyNotice: (maximum: number, name: string) =>
      `Twój trening ma już ${maximum} ćwiczeń, więc „${name}” trafiło tylko na listę ćwiczeń.`,
  },
  editor: {
    saveChanges: "Zapisz zmiany",
    reviewConflict: "Sprawdź konflikt",
    apiErrors: {
      validation_failed: validationFailed,
      confirmation_required: "Przed zapisaniem tego treningu potwierdź zastąpienie.",
      stale_plan:
        "Ten trening zmienił się gdzie indziej. Twój szkic został zachowany, więc możesz sprawdzić najnowszą wersję.",
      unauthenticated: sessionExpired,
      origin_rejected: saveRejected,
      persistence_failed: "Nie udało się zapisać treningu. Twój szkic się nie zmienił, spróbuj ponownie.",
    },
    localErrors: {
      latestLoadFailed:
        "Trening się zmienił, ale nie udało się wczytać jego najnowszej wersji. Twój szkic nadal tu jest, spróbuj ponownie.",
      invalidPrescriptions: "Przed zapisaniem popraw wyróżnione serie i powtórzenia. Twój szkic się nie zmienił.",
      network: "Żądanie sieciowe nie zostało zakończone. Twój szkic się nie zmienił, spróbuj ponownie.",
    },
    conflict: {
      eyebrow: "Trening zmieniony gdzie indziej",
      title: "Sprawdź zapisany trening, zanim go nadpiszesz",
      description:
        "Twój lokalny szkic został zachowany. Wczytaj ostatnio zapisany trening albo nadpisz pokazaną tu wersję.",
      localDraft: "Twój lokalny szkic",
      latestPlan: "Ostatnio zapisany trening",
      overwrite: "Nadpisz moimi zmianami",
      loadLatest: "Wczytaj najnowszy",
    },
    discard: {
      eyebrow: "Odrzucanie zmian",
      title: "Przerwać edycję tego treningu?",
      description: "Niezapisane zmiany przepadną i nie da się ich odzyskać.",
      confirm: "Odrzuć zmiany",
    },
  },
  replacementDialog: {
    eyebrow: "Potwierdzenie zastąpienia",
    title: "Zastąpić obecny zaplanowany trening?",
    description:
      "Ten szkic nie jest jeszcze zapisany. Zastąpi zaplanowany trening tylko wtedy, gdy ten nie zmienił się w międzyczasie.",
    confirm: "Zastąp zaplanowany trening",
    replacing: "Zastępowanie…",
  },
  reducedDialog: {
    title: "Wygenerować mniejszy trening?",
    full: (count: number) =>
      selectPlural("pl", count, {
        one: `Teraz tylko ${count} ćwiczenie pasuje do Twojej regeneracji. Możesz układać dalej ręcznie albo wygenerować trening z dokładnie taką liczbą ćwiczeń.`,
        few: `Teraz tylko ${count} ćwiczenia pasują do Twojej regeneracji. Możesz układać dalej ręcznie albo wygenerować trening z dokładnie taką liczbą ćwiczeń.`,
        many: `Teraz tylko ${count} ćwiczeń pasuje do Twojej regeneracji. Możesz układać dalej ręcznie albo wygenerować trening z dokładnie taką liczbą ćwiczeń.`,
      }),
    partial: (count: number) =>
      selectPlural("pl", count, {
        one: `Teraz pasuje tylko ${count} ćwiczenie, razem z tymi, które zostawiasz (wymienione już ćwiczenia nie są proponowane ponownie). Możesz układać dalej ręcznie albo wygenerować trening z dokładnie taką liczbą ćwiczeń.`,
        few: `Teraz pasują tylko ${count} ćwiczenia, razem z tymi, które zostawiasz (wymienione już ćwiczenia nie są proponowane ponownie). Możesz układać dalej ręcznie albo wygenerować trening z dokładnie taką liczbą ćwiczeń.`,
        many: `Teraz pasuje tylko ${count} ćwiczeń, razem z tymi, które zostawiasz (wymienione już ćwiczenia nie są proponowane ponownie). Możesz układać dalej ręcznie albo wygenerować trening z dokładnie taką liczbą ćwiczeń.`,
      }),
    keepPlanning: "Układaj dalej ręcznie",
    generate: "Wygeneruj mniejszy trening",
  },
  filters: {
    close: "Zamknij filtry",
    heading: "Filtry",
    reset: "Wyczyść filtry",
    searchLabel: "Szukaj po nazwie",
    searchPlaceholder: "np. przysiad",
    muscles: "Mięśnie",
    musclesSelected: (count: number) => (count === 0 ? "Mięśnie" : `Mięśnie (wybrane: ${count})`),
    equipment: "Sprzęt",
    equipmentSelected: (count: number) => (count === 0 ? "Sprzęt" : `Sprzęt (wybrane: ${count})`),
  },
  catalogue: {
    heading: "Znajdź ćwiczenia",
    openFilters: "Filtry",
    sort: {
      "not-sorted": "Sortowanie: domyślne",
      "ready-first": "Sortowanie: najpierw gotowe",
      "recovering-first": "Sortowanie: najpierw regeneracja",
    },
    sortHint: {
      "not-sorted": "Kolejność według regeneracji: bez sortowania. Naciśnij, aby pokazać najpierw gotowe do treningu.",
      "ready-first":
        "Kolejność według regeneracji: najpierw gotowe do treningu. Naciśnij, aby pokazać najpierw mięśnie w regeneracji.",
      "recovering-first":
        "Kolejność według regeneracji: najpierw mięśnie w regeneracji. Naciśnij, aby wyłączyć sortowanie.",
    },
    createExercise: "Utwórz ćwiczenie",
    shown: (shown: number, total: number) => `Pokazane ćwiczenia: ${shown} z ${total}`,
    listLabel: "Przefiltrowany katalog ćwiczeń",
    groups: { ready: "Gotowe do treningu", recovering: "Mięśnie w regeneracji" },
    noMatches: "Żadne ćwiczenie nie pasuje do filtrów",
    sameMuscles: "Te same mięśnie",
    otherMuscles: "Pozostałe ćwiczenia",
  },
  card: {
    recovering: "w regeneracji",
    custom: "Własne",
    muscleGroups: (name: string) => `Partie mięśniowe: ${name}`,
    remainingHours: (hours: number) => `${hours} h`,
    recoveryRemaining: (hours: number) =>
      selectPlural("pl", hours, {
        one: `Została ${hours} godzina regeneracji`,
        few: `Zostały ${hours} godziny regeneracji`,
        many: `Zostało ${hours} godzin regeneracji`,
      }),
    actions: {
      Add: (name: string) => `Dodaj ${name}`,
      Added: (name: string) => `Dodane: ${name}`,
      Replace: (name: string) => `Wymień na ${name}`,
      Current: (name: string) => `Obecne ćwiczenie: ${name}`,
    },
    preferenceGroup: (name: string) => `Preferencja poleceń: ${name}`,
    like: (name: string) => `Polub ${name}`,
    likeTitle: "Polub na potrzeby przyszłych propozycji AI",
    dontRecommend: (name: string) => `Nie polecaj ${name}`,
    dontRecommendTitle: "Nie polecaj w przyszłych propozycjach AI",
    edit: (name: string) => `Edytuj ${name}`,
    delete: (name: string) => `Usuń ${name}`,
  },
  draft: {
    addExercise: "Dodaj ćwiczenie",
    start: "Zacznij trening",
    showPlan: "Pokaż mój plan",
    inPlan: (count: number) =>
      selectPlural("pl", count, {
        one: `${count} ćwiczenie w planie`,
        few: `${count} ćwiczenia w planie`,
        many: `${count} ćwiczeń w planie`,
      }),
    chooseMyself: "Wybiorę ćwiczenia samodzielnie",
    heading: "Kolejność ćwiczeń",
    replacing: (name: string) => `Wymieniasz ${name}. Wybierz dostępne ćwiczenie z katalogu.`,
    replacingUnnamed: "Wymieniasz to ćwiczenie. Wybierz dostępne ćwiczenie z katalogu.",
    cancelReplace: "Anuluj wymianę",
    selected: (count: number, maximum: number) => `Wybrane ćwiczenia: ${count} z ${maximum}`,
    empty: "Twój szkic jest pusty",
    listLabel: "Ćwiczenia w szkicu treningu",
    unknownExercise: "Nieznane ćwiczenie",
    replaceWithAiFor: (name: string) => `Wymień z AI: ${name}`,
    replaceWithAi: "Wymień z AI",
    sets: "Serie",
    reps: "Powtórzenia",
    invalidPrescription: (maxSets: number, maxReps: number) =>
      `Wpisz liczby całkowite: serie 1–${maxSets}, powtórzenia 1–${maxReps}.`,
    moveExerciseUp: (name: string) => `Przesuń ${name} w górę`,
    moveUnknownUp: "Przesuń ćwiczenie w górę",
    moveUp: "Przesuń w górę",
    moveExerciseDown: (name: string) => `Przesuń ${name} w dół`,
    moveUnknownDown: "Przesuń ćwiczenie w dół",
    moveDown: "Przesuń w dół",
    replaceExercise: (name: string) => `Wymień ${name}`,
    replaceUnknown: "Wymień ćwiczenie",
    replace: "Wymień",
    cancelReplacement: "Anuluj wymianę",
    removeExercise: (name: string) => `Usuń z treningu: ${name}`,
    removeUnknown: "Usuń ćwiczenie z treningu",
    remove: "Usuń z treningu",
  },
  customExercise: {
    createTitle: "Utwórz ćwiczenie",
    editTitle: "Edytuj ćwiczenie",
    name: "Nazwa ćwiczenia",
    equipment: "Sprzęt",
    chooseEquipment: "Wybierz sprzęt",
    primaryMuscles: "Mięśnie główne",
    secondaryMuscles: "Mięśnie pomocnicze (opcjonalnie)",
    movement: "Ruch",
    movementHelp: "Pchanie: wyciskanie na ławce. Przyciąganie: wiosłowanie. Żadne: uginanie na biceps.",
    movements: { push: "Pchanie", pull: "Przyciąganie", neither: "Żadne" },
    save: "Zapisz ćwiczenie",
    errors: {
      validation_failed: "Nie udało się sprawdzić ćwiczenia. Sprawdź nazwę i partie mięśniowe i spróbuj ponownie.",
      confirmation_required: exerciseRetry,
      stale_plan: exerciseRetry,
      unauthenticated: "Twoja sesja wygasła. Zaloguj się ponownie, zanim zapiszesz ćwiczenie.",
      origin_rejected: "Kontrola bezpieczeństwa odrzuciła żądanie. Odśwież stronę i spróbuj ponownie.",
      persistence_failed: exerciseRetry,
      name_taken: "Ćwiczenie o tej nazwie już istnieje. Wybierz inną nazwę.",
      not_found: "To ćwiczenie już nie istnieje. Odśwież stronę, aby zaktualizować listę.",
      retry: exerciseRetry,
      maybeSaved:
        "Twoja wcześniejsza próba z tą nazwą mogła się zapisać. Wpisz ponownie poprzednie dane albo wybierz inną nazwę.",
    },
    problems: {
      name: (maximum: number) => `Wpisz nazwę od 1 do ${maximum} znaków, bez ukrytych znaków.`,
      equipment: "Wybierz sprzęt.",
      primary: "Wybierz co najmniej jedną główną partię mięśniową.",
      movement: "Wybierz ruch: pchanie, przyciąganie albo żadne.",
    },
  },
  deleteExercise: {
    title: (name: string) => `Usunąć „${name}”?`,
    description: "Nie dodasz go już do treningu. Zapisane treningi i historia je zachowają.",
    draftKept: "Zostaje w tym treningu, bo zawiera je zapisany plan. Jeśli je usuniesz, nie dodasz go ponownie.",
    draftRemoved: "Zniknie też z Twojego niezapisanego treningu.",
    confirm: "Usuń ćwiczenie",
    deleting: "Usuwanie…",
    errors: {
      retry: "Nie udało się usunąć ćwiczenia. Spróbuj ponownie.",
      unauthenticated: "Twoja sesja wygasła. Zaloguj się ponownie, zanim usuniesz ćwiczenie.",
      origin_rejected: "Kontrola bezpieczeństwa odrzuciła żądanie. Odśwież stronę i spróbuj ponownie.",
    },
  },
} satisfies WorkoutsMessages;
