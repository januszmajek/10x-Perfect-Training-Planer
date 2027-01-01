import type { AccountMessages } from "../en/account.ts";

export const account = {
  pageTitle: "Konto | Perfect Training Planner",
  heading: "Ustawienia konta",
  credentialsLoadFailed: "Nie udało się wczytać ustawień klucza. Odśwież stronę i spróbuj ponownie.",
  encryptionUnavailable:
    "Zapisywanie i zmiana klucza są chwilowo niedostępne, bo szyfrowanie po stronie serwera nie jest skonfigurowane. Zapisany klucz nadal możesz usunąć.",
  emailHeading: "Adres e-mail",
  emailUnavailable: "Adres e-mail niedostępny",
  language: {
    heading: "Język",
    description: "Wybierz język aplikacji. Będzie używany na każdym urządzeniu.",
    save: "Zapisz język",
  },
  signOut: {
    heading: "Wylogowanie",
    description: "Zakończ sesję w tej przeglądarce na tym urządzeniu.",
    button: "Wyloguj się",
  },
  aiKey: {
    provider: (provider: string) => `Dostawca: ${provider}`,
    configured: "Skonfigurowany",
    notConfigured: "Brak klucza",
    updated: (date: string) => `Zaktualizowano: ${date}`,
    removeSavedKey: "Usuń zapisany klucz OpenRouter",
    removeSavedKeyTitle: "Usuń zapisany klucz",
    keyLabel: "Klucz API OpenRouter",
    keyPlaceholder: "Wpisz swój klucz API OpenRouter",
    keyRequired: "Wpisz klucz API i spróbuj ponownie.",
    save: "Zapisz klucz",
    saving: "Zapisywanie…",
    confirmRemovalQuestion: "Usunąć zapisany klucz OpenRouter?",
    confirmRemoval: "Potwierdź usunięcie",
    removing: "Usuwanie…",
  },
} satisfies AccountMessages;
