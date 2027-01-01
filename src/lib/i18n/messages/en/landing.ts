export const landing = {
  description:
    "Generate balanced workouts with AI, build your own routines and keep your training history in one simple place.",
  screenshots: {
    history: "Workout history",
    builder: "Workout builder",
    dashboard: "Perfect Training Planner dashboard",
    builderInterface: "Workout builder interface",
    generatedDashboard: "Generated workout dashboard",
  },
  hero: {
    lead: "Train with",
    accent: "a plan.",
    secondLine: "Not a guess.",
    action: "Start planning",
  },
  stats: {
    exercises: "Exercises available",
    creation: "Workout creation",
    ai: "AI",
    manual: "Manual",
    history: "Training history",
    historyValue: "Always yours.",
  },
  builder: {
    eyebrow: "BUILD YOUR WORKOUT",
    headingStart: "Your workout.",
    headingEnd: "Your rules.",
    description:
      "Search exercises, filter by muscles and equipment, choose the order and create exactly the workout you want.",
    points: [
      "Filter exercises by muscles and equipment",
      "Create your own exercise order",
      "Adjust sets and repetitions before saving",
    ],
  },
  ai: {
    eyebrow: "AI WORKOUTS",
    headingStart: "Let AI do",
    headingEnd: "the planning.",
    description:
      "Generate a balanced full-body workout from the exercise catalog, then change anything you want before saving it.",
  },
  history: {
    eyebrow: "TRAINING HISTORY",
    headingStart: "Every workout.",
    headingEnd: "Kept in one place.",
    description:
      "Complete a workout and it automatically becomes part of your history. Find previous sessions by date, muscles or equipment.",
  },
  features: {
    headingStart: "Less setup.",
    headingEnd: "More training.",
    description: "Everything needed to go from an empty plan to a finished workout.",
    steps: [
      { title: "Generate", description: "Create a balanced workout automatically using AI." },
      { title: "Customize", description: "Change exercises, their order, sets and repetitions." },
      { title: "Complete", description: "Finish the session and keep it permanently in your history." },
    ],
  },
  final: {
    headingStart: "Your next workout",
    headingAccent: "starts here.",
    description: "Stop figuring out what to train next. Build it yourself or let AI create the starting point.",
    action: "Create your workout",
  },
};

export type LandingMessages = typeof landing;
