import type { LandingMessages } from "../en/landing.ts";

export const landing = {
  description: "Twórz zbilansowane treningi z AI, układaj własne i trzymaj całą historię w jednym miejscu.",
  screenshots: {
    history: "Historia treningów",
    builder: "Kreator treningu",
    dashboard: "Pulpit Perfect Training Planner",
    builderInterface: "Widok kreatora treningu",
    generatedDashboard: "Pulpit z wygenerowanym treningiem",
  },
  hero: {
    lead: "Trenuj z",
    accent: "planem.",
    secondLine: "Nie na oko.",
    action: "Zacznij planować",
  },
  stats: {
    exercises: "Dostępne ćwiczenia",
    creation: "Tworzenie treningu",
    ai: "AI",
    manual: "Ręcznie",
    history: "Historia treningów",
    historyValue: "Zawsze Twoja.",
  },
  builder: {
    eyebrow: "UŁÓŻ SWÓJ TRENING",
    headingStart: "Twój trening.",
    headingEnd: "Twoje zasady.",
    description:
      "Wyszukuj ćwiczenia, filtruj je po partiach mięśniowych i sprzęcie, ustaw kolejność i ułóż dokładnie taki trening, jaki chcesz.",
    points: [
      "Filtruj ćwiczenia po partiach mięśniowych i sprzęcie",
      "Ustaw własną kolejność ćwiczeń",
      "Dopasuj serie i powtórzenia przed zapisaniem",
    ],
  },
  ai: {
    eyebrow: "PROPOZYCJE AI",
    headingStart: "Niech AI",
    headingEnd: "zaplanuje za\u00a0Ciebie.",
    description:
      "Wygeneruj zbilansowany trening całego ciała z katalogu ćwiczeń, a przed zapisaniem zmień w nim, co tylko chcesz.",
  },
  history: {
    eyebrow: "HISTORIA TRENINGÓW",
    headingStart: "Każdy trening.",
    headingEnd: "Zawsze pod ręką.",
    description:
      "Wykonany trening sam trafia do historii. Dawne treningi znajdziesz po dacie, partiach mięśniowych i sprzęcie.",
  },
  features: {
    headingStart: "Mniej szykowania.",
    headingEnd: "Więcej trenowania.",
    description: "Wszystko, czego trzeba, żeby przejść od pustego planu do zrobionego treningu.",
    steps: [
      { title: "Wygeneruj", description: "AI od razu ułoży Ci zbilansowany trening." },
      { title: "Dopasuj", description: "Zmień ćwiczenia, ich kolejność, serie i powtórzenia." },
      { title: "Wykonaj", description: "Skończ trening i miej go w historii na stałe." },
    ],
  },
  final: {
    headingStart: "Kolejny trening",
    headingAccent: "zaczyna się tu.",
    description: "Koniec z główkowaniem, co dziś trenować. Ułóż trening samodzielnie albo zacznij od propozycji AI.",
    action: "Ułóż swój trening",
  },
} satisfies LandingMessages;
