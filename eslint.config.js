/* eslint-disable @typescript-eslint/no-deprecated -- tseslint.config() is the only way to use extends; core defineConfig has incompatible API */
import { includeIgnoreFile } from "@eslint/config-helpers";
import eslint from "@eslint/js";
import eslintPluginPrettier from "eslint-plugin-prettier/recommended";
import eslintPluginAstro from "eslint-plugin-astro";
import pluginReact from "eslint-plugin-react";
import eslintPluginReactHooks from "eslint-plugin-react-hooks";
import path from "node:path";
import tseslint from "typescript-eslint";

const gitignorePath = path.resolve(import.meta.dirname, ".gitignore");

const baseConfig = tseslint.config({
  files: ["**/*.{js,jsx,ts,tsx,mjs,cjs}"],
  extends: [eslint.configs.recommended, tseslint.configs.strictTypeChecked, tseslint.configs.stylisticTypeChecked],
  languageOptions: {
    parserOptions: {
      projectService: true,
      tsconfigRootDir: import.meta.dirname,
    },
  },
  rules: {
    "no-console": "warn",
    "no-unused-vars": "off",
    "@typescript-eslint/no-unused-vars": [
      "error",
      {
        argsIgnorePattern: "^_",
        varsIgnorePattern: "^_",
        caughtErrorsIgnorePattern: "^_",
        destructuredArrayIgnorePattern: "^_",
        ignoreRestSiblings: true,
      },
    ],
    "@typescript-eslint/restrict-template-expressions": ["error", { allowNumber: true }],
    "@typescript-eslint/no-misused-promises": ["error", { checksVoidReturn: { attributes: false } }],
  },
});

const reactConfig = tseslint.config({
  files: ["**/*.{js,jsx,ts,tsx}"],
  extends: [pluginReact.configs.flat.recommended],
  languageOptions: {
    ...pluginReact.configs.flat.recommended.languageOptions,
    globals: {
      window: true,
      document: true,
    },
  },
  plugins: {
    "react-hooks": eslintPluginReactHooks,
  },
  settings: { react: { version: "detect" } },
  rules: {
    ...eslintPluginReactHooks.configs.recommended.rules,
    "react/react-in-jsx-scope": "off",
  },
});

const astroConfig = tseslint.config({
  files: ["**/*.astro"],
  languageOptions: {
    parserOptions: {
      parser: tseslint.parser,
    },
  },
  rules: {
    "astro/no-set-html-directive": "error",
    "astro/no-unused-css-selector": "warn",
    "astro/prefer-class-list-directive": "warn",
  },
});

const generatedDatabaseTypesConfig = tseslint.config({
  files: ["src/types/database.types.ts"],
  rules: {
    "@typescript-eslint/consistent-indexed-object-style": "off",
    "@typescript-eslint/consistent-type-definitions": "off",
    "@typescript-eslint/no-redundant-type-constituents": "off",
  },
});

// Text for users belongs in src/lib/i18n/messages. Each translated screen adds its files here.
const translatedFiles = [
  "src/components/i18n.tsx",
  "src/components/account/AiKeyForm.tsx",
  "src/components/account/LanguageForm.astro",
  "src/components/auth/FormField.tsx",
  "src/components/auth/PasswordToggle.tsx",
  "src/components/auth/ServerError.tsx",
  "src/components/auth/SignInForm.tsx",
  "src/components/auth/SignUpForm.tsx",
  "src/components/auth/SubmitButton.tsx",
  "src/components/MobileNavigation.tsx",
  "src/components/SidebarNavigation.tsx",
  "src/components/StatusToast.tsx",
  "src/layouts/AuthenticatedLayout.astro",
  "src/layouts/AuthEntryLayout.astro",
  "src/layouts/Layout.astro",
  "src/pages/account.astro",
  "src/pages/auth/signin.astro",
  "src/pages/auth/signup.astro",
  "src/components/workouts/CustomExerciseDeleteDialog.tsx",
  "src/components/workouts/CustomExerciseDialog.tsx",
  "src/components/workouts/PlannedWorkoutEditor.tsx",
  "src/components/workouts/PlannedWorkoutSummary.tsx",
  "src/components/workouts/PlanReplacementDialog.tsx",
  "src/components/workouts/ReducedWorkoutConfirmationDialog.tsx",
  "src/components/workouts/WorkoutBuilder.tsx",
  "src/components/workouts/WorkoutCatalogueExerciseCard.tsx",
  "src/components/workouts/WorkoutCatalogueFilters.tsx",
  "src/components/workouts/WorkoutCataloguePanel.tsx",
  "src/components/workouts/WorkoutDraftEditor.tsx",
  "src/components/workouts/WorkoutDraftPanel.tsx",
  "src/pages/dashboard.astro",
  "src/pages/workouts/edit.astro",
  "src/pages/workouts/new.astro",
  "src/components/workouts/WorkoutHistory.tsx",
  "src/components/workouts/WorkoutHistoryEntry.tsx",
  "src/pages/history.astro",
  "src/components/Welcome.astro",
  "src/pages/index.astro",
  "src/pages/pl/index.astro",
];
const productNames = ["Perfect Training Planner", "PTP", "OpenRouter"];
const textAttribute = "JSXAttribute[name.name=/^(aria-label|title|placeholder|alt|label|pendingText|retryLabel)$/]";
const notProductName = `[value!=/^(${productNames.join("|")})$/]`;
const textInAttribute = "Put this text in src/lib/i18n/messages.";

const translatedTextConfig = tseslint.config({
  files: translatedFiles,
  plugins: { react: pluginReact },
  rules: {
    "react/jsx-no-literals": [
      "error",
      // "Polski" and "English" name each language in that language.
      {
        noStrings: true,
        ignoreProps: true,
        allowedStrings: [...productNames, "Polski", "English", ".", "(", ")", "×", "·", "+", "✓", "50+"],
      },
    ],
    "no-restricted-syntax": [
      "error",
      { selector: `${textAttribute} Literal[value=/[A-Za-z]{2}/]${notProductName}`, message: textInAttribute },
      { selector: `${textAttribute} TemplateElement[value.raw=/[A-Za-z]{2}/]`, message: textInAttribute },
    ],
  },
});

export default tseslint.config(
  includeIgnoreFile(gitignorePath),
  baseConfig,
  reactConfig,
  eslintPluginAstro.configs["flat/recommended"],
  ...eslintPluginAstro.configs["flat/jsx-a11y-recommended"],
  astroConfig,
  generatedDatabaseTypesConfig,
  translatedTextConfig,
  eslintPluginPrettier,
);
