import type { CommonMessages } from "../en/common.ts";

export const common = {
  cancel: "Anuluj",
  muscles: {
    chest: "Klatka piersiowa",
    lats: "Najszersze grzbietu",
    upper_back: "Górna część pleców",
    lower_back: "Dolna część pleców",
    front_delts: "Barki – przód",
    side_delts: "Barki – bok",
    rear_delts: "Barki – tył",
    biceps: "Biceps",
    triceps: "Triceps",
    forearms: "Przedramiona",
    quads: "Czworogłowe uda",
    hamstrings: "Dwugłowe uda",
    glutes: "Pośladki",
    calves: "Łydki",
    adductors: "Przywodziciele",
    core: "Brzuch i tułów",
  },
  muscleCategories: {
    upper_body: "Górna część ciała",
    lower_body: "Dolna część ciała",
    core: "Brzuch i tułów",
  },
  muscleRoles: {
    primary: "główny",
    secondary: "pomocniczy",
  },
  equipment: {
    barbell: "Sztanga",
    dumbbell: "Hantle",
    cable: "Wyciąg",
    machine: "Maszyna",
    bodyweight: "Masa ciała",
    kettlebell: "Kettlebell",
    resistance_band: "Guma oporowa",
  },
  configWarning: {
    attention: "Uwaga:",
    supabase: {
      message: "Supabase nie jest skonfigurowany — funkcje uwierzytelniania są wyłączone.",
      docsLabel: "Zobacz instrukcję konfiguracji",
    },
  },
} satisfies CommonMessages;
