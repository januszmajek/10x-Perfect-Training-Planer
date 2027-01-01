export const common = {
  cancel: "Cancel",
  muscles: {
    chest: "Chest",
    lats: "Lats",
    upper_back: "Upper Back",
    lower_back: "Lower Back",
    front_delts: "Front Delts",
    side_delts: "Side Delts",
    rear_delts: "Rear Delts",
    biceps: "Biceps",
    triceps: "Triceps",
    forearms: "Forearms",
    quads: "Quads",
    hamstrings: "Hamstrings",
    glutes: "Glutes",
    calves: "Calves",
    adductors: "Adductors",
    core: "Core",
  },
  muscleCategories: {
    upper_body: "Upper Body",
    lower_body: "Lower Body",
    core: "Core",
  },
  muscleRoles: {
    primary: "primary",
    secondary: "secondary",
  },
  equipment: {
    barbell: "Barbell",
    dumbbell: "Dumbbell",
    cable: "Cable",
    machine: "Machine",
    bodyweight: "Bodyweight",
    kettlebell: "Kettlebell",
    resistance_band: "Resistance Band",
  },
  configWarning: {
    attention: "Warning:",
    supabase: {
      message: "Supabase is not configured, so authentication features are turned off.",
      docsLabel: "See the setup instructions",
    },
  },
};

export type CommonMessages = typeof common;
