import type { NotificationsMessages } from "../en/notifications.ts";

export const notifications = {
  region: "Powiadomienia",
  close: "Zamknij powiadomienie",
  toasts: {
    "account-created": { title: "Konto utworzone", message: "Twoje konto zostało utworzone." },
    "workout-saved": { title: "Trening zapisany", message: "Twój ręcznie ułożony trening został zapisany." },
    "ai-workout-saved": {
      title: "Trening AI zapisany",
      message: "Twój trening przygotowany przez AI został zapisany.",
    },
    "workout-updated": { title: "Trening zaktualizowany", message: "Twój zaplanowany trening został zaktualizowany." },
    "workout-deleted": { title: "Trening usunięty", message: "Twój zaplanowany trening został usunięty." },
    "workout-completed": {
      title: "Trening wykonany",
      message: "Twój trening został oznaczony jako wykonany i trafił do historii.",
    },
    "workout-changed": { title: "Trening się zmienił", message: "Twój zaplanowany trening zmienił się gdzie indziej." },
    saved: { title: "Klucz API zapisany", message: "Twój klucz OpenRouter został zapisany." },
    removed: { title: "Klucz API usunięty", message: "Twój klucz OpenRouter został usunięty." },
    invalid: { title: "Nieprawidłowy klucz API", message: "Wpisz klucz API i spróbuj ponownie." },
    rejected: {
      title: "Klucz API odrzucony",
      message: "Nie udało się zweryfikować klucza. Sprawdź go i spróbuj ponownie.",
    },
    retry: {
      title: "Weryfikacja niedostępna",
      message: "Weryfikacja klucza jest chwilowo niedostępna. Twój obecny klucz się nie zmienił.",
    },
    unavailable: {
      title: "Szyfrowanie niedostępne",
      message: "Szyfrowanie klucza jest niedostępne. Twój obecny klucz się nie zmienił.",
    },
    error: { title: "Nie zaktualizowano konta", message: "Nie udało się zaktualizować konta. Spróbuj ponownie." },
    "language-saved": { title: "Język zapisany", message: "Twój wybór języka został zapisany." },
    "language-failed": { title: "Nie zapisano języka", message: "Nie udało się zapisać języka. Spróbuj ponownie." },
  },
  completion: {
    marking: "Oznaczanie treningu jako wykonanego…",
    unconfirmed:
      "Nie udało się sprawdzić, czy trening został oznaczony jako wykonany. Odśwież stronę, aby sprawdzić ponownie.",
    unchanged:
      "Twój trening nie został oznaczony jako wykonany. Nadal jest zaplanowany, więc możesz spróbować ponownie na pulpicie.",
  },
} satisfies NotificationsMessages;
