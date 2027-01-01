---
change_id: polish-english-interface
title: Use the interface in Polish or English with a saved account setting
status: new
created: 2027-01-01
updated: 2027-01-01
archived_at: null
---

## Notes

First change of the planned milestone M-03 (US-08, FR-023, FR-024, FR-025). Translate the interface text and add a language
setting that is saved to the account. Polish names for preset exercises belong to `polish-preset-exercise-names` (FR-026).

Facts from the code on 2027-01-01:

- The project has no i18n library and no table for general account settings.
- `src/pages/index.astro` is prerendered and is the same for every visitor. It cannot read the account setting or the
  browser language on the server. Its screenshots show the English interface.
- Muscle group names come from the database, but each one has a stable `code`. Equipment is an enum.
- Dates use the fixed locales `en` and `en-US` in three components. `src/layouts/Layout.astro` sets `lang="en"`.
- Some API routes and `src/lib` modules return English messages. Sign-up passes the Supabase Auth message to the page.
- The configuration warning in `src/lib/config-status.ts` and `src/layouts/Layout.astro` is already in Polish only.
- Many UI and browser tests find elements by their English text.

Questions for the plan:

- How does the static landing page get a Polish version and stay static?
- Where is the account setting stored, and how does each page get it without more than 6 calls at the same time?
