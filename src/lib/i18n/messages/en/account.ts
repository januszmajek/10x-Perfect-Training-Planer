export const account = {
  pageTitle: "Account | Perfect Training Planner",
  heading: "Account Settings",
  credentialsLoadFailed: "Credential settings could not be loaded. Please refresh and try again.",
  encryptionUnavailable:
    "Saving or replacing a key is temporarily unavailable because server-side encryption is not configured. Removing an existing key remains available.",
  emailHeading: "Email address",
  emailUnavailable: "Email unavailable",
  language: {
    heading: "Language",
    description: "Choose the language of the app. It applies on every device.",
    save: "Save language",
  },
  signOut: {
    heading: "Sign out",
    description: "End this browser session on this device.",
    button: "Sign out",
  },
  aiKey: {
    provider: (provider: string) => `Provider: ${provider}`,
    configured: "Configured",
    notConfigured: "Not configured",
    updated: (date: string) => `Updated ${date}`,
    removeSavedKey: "Remove saved OpenRouter key",
    removeSavedKeyTitle: "Remove saved key",
    keyLabel: "OpenRouter API key",
    keyPlaceholder: "Enter your OpenRouter API key",
    keyRequired: "Enter an API key and try again.",
    save: "Save key",
    saving: "Saving…",
    confirmRemovalQuestion: "Remove the saved OpenRouter key?",
    confirmRemoval: "Confirm removal",
    removing: "Removing…",
  },
};

export type AccountMessages = typeof account;
