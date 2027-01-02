# Repository Guidelines

Perfect Training Planner is an Astro 6 SSR app with React 19 islands, TypeScript, Tailwind 4, Supabase auth, shadcn/ui components, and Cloudflare Workers deployment. Use @context/foundation/prd.md, @context/foundation/tech-stack.md, and @context/foundation/infrastructure.md for product and stack decisions.

## Hard Rules

- Use pnpm, not npm, npx, or bun. The package manager and version are locked in @package.json.
- Treat this as a Cloudflare Workers app. Use Wrangler/Workers commands only; do not switch to Cloudflare Pages commands.
- Keep `.env`, `.env.production`, `.dev.vars`, Supabase keys, and Cloudflare tokens out of git and chat.
- `SUPABASE_KEY` must be a publishable or anon key, never a `service_role` or `sb_secret_...` key.
- Do not write to `context/archive/`; archived changes are immutable.

## Commands

- `pnpm install --frozen-lockfile` installs dependencies for CI-equivalent checks.
- `pnpm dev` starts the Astro dev server with the Cloudflare workerd runtime.
- `pnpm dev:agent` starts the dev server on port 4322 for browser checks by agents. Local Supabase must be running first.
- `pnpm build` runs the production SSR build (`@astrojs/cloudflare`).
- `pnpm preview` previews the production build locally.
- `pnpm lint` runs type-aware ESLint. `pnpm lint:fix` auto-fixes lint issues.
- `pnpm lint:fast` checks only the files that changed since its last run. Use it while you edit. It can miss a type error that your change causes in a file you did not change, so still run `pnpm lint` before handoff. `pnpm lint:fast --fix` also corrects the formatting and other simple errors.
- `pnpm format` runs Prettier (with prettier-plugin-astro and prettier-plugin-tailwindcss).
- `pnpm db:start` starts the four local Supabase services that the app and all tests use (requires Docker). `pnpm db:stop` stops them and keeps the data. Docker restarts them after every reboot, so stop them when you finish, but only if you started them.
- `pnpm db:reset` deletes all local data, then applies all migrations and the seed. It does not restart the containers. After a change to `supabase/config.toml` or a Supabase CLI update, use `pnpm exec supabase db reset --local` instead.
- `pnpm exec supabase start` starts the full stack. Use it only when you need Studio or Mailpit.
- `pnpm exec wrangler deploy` deploys the Worker after build gates pass.
- `pnpm dlx shadcn@latest add [name]` adds a shadcn/ui component.

Pre-commit hooks: husky and lint-staged run `eslint --fix` on `*.{ts,tsx,astro}` and `prettier --write` on `*.{json,css,md}`.

## Testing And CI

Before handoff, run `pnpm lint` and `pnpm build`. Skip both when you changed only Markdown files, because neither command checks them.

Test commands:

- `pnpm test:node` runs the Node contract tests in `src/lib/*.test.ts`, `src/lib/i18n/*.test.ts`, and `scripts/*.test.ts`. Other `test:*` scripts run focused subsets of those tests.
- `pnpm test:ui` runs the Vitest React UI tests.
- `pnpm test:e2e` runs the Playwright browser tests in `e2e/`. Local Supabase must be running first. Playwright starts the dev server on port 4321 by itself. Chromium is installed in the local Playwright cache. If a test fails, record a trace with `pnpm test:e2e <spec file> --trace on`.

CI runs on pushes and pull requests to `master`, except when only Markdown files change. The workflow is `.github/workflows/ci.yml`. It runs lint and build, plus the database, Node, UI, and browser checks. The build step needs the `SUPABASE_URL` and `SUPABASE_KEY` repository secrets.

### Browser checks by agents

After a change to the UI, check it in the browser before handoff. The `playwright` MCP server in `.mcp.json` gives you headless Chromium through the `mcp__playwright__browser_*` tools.

1. If `http://127.0.0.1:4322` does not respond, run `pnpm dev:agent` in the background. Stop it when you finish, but only if you started it.
2. Create a throwaway account at `/auth/signup` with an `agent-<timestamp>@example.test` email. Never use a real account.
3. Check the changed flow at 360x720 and 1280x720 with `browser_resize`. Also check `browser_console_messages` for errors.
4. Report what you checked and what you saw. Let `browser_take_screenshot` pick the file name, so the file goes to the ignored `.playwright-mcp/` folder.

All agents in a session share one browser, so run only one browser check at a time. These checks do not replace the `e2e/` tests.

### Commands in the Codex sandbox

The default Codex sandbox blocks local ports, Docker, and the list of network interfaces.

- These commands work in the sandbox: `pnpm lint`, `pnpm test:node`, and `pnpm test:ui`.
- These commands always fail in the sandbox: `pnpm build`, `pnpm dev`, `pnpm dev:agent`, `pnpm astro check`, `pnpm astro sync`, `pnpm test:e2e`, and all `supabase` commands. Request permission on the first try. Do not run them in the sandbox first.
- Do not put commands from both groups in one command. If the build fails, you must then repeat the lint.

## Architecture

### Rendering mode

Full server-side rendering (`output: "server"` in `astro.config.mjs`). All pages are server-rendered by default. The landing pages `/` (English) and `/pl/` (Polish) are static files with `prerender = true`. Do not read cookies, the session, or request headers in them. API routes must export `const prerender = false`.

### Auth flow

- `src/lib/supabase.ts` creates a Supabase SSR client with `@supabase/ssr` and cookie-based sessions. It reads `SUPABASE_URL` and `SUPABASE_KEY` from `astro:env/server`. Both are server-only secrets declared in `astro.config.mjs` `env.schema`.
- `src/middleware.ts` runs on every request. On protected routes and the sign-in and sign-up pages, it resolves the current user with one Auth server call and attaches it to `context.locals.user`. It redirects unauthenticated users away from routes in `PROTECTED_ROUTES`.
- The middleware also sets `context.locals.locale` on each request. See Languages.
- `src/lib/page-reads.ts` lists the data of each signed-in page. The middleware starts these reads while the Auth server checks the session, and cancels them if the check fails. Only add idempotent GET reads there, and keep at most 6 calls at the same time, including the Auth call.
- Services in `src/lib` do not call the Auth server again. Pass them the verified user. RLS limits every query to the owner.
- API endpoints: `src/pages/api/auth/{signin,signup,signout}.ts`.
- Auth pages: `src/pages/auth/{signin,signup}.astro`.
- Protected page example: `src/pages/dashboard.astro`.

## Project Structure

- `src/pages/` contains Astro routes. Auth API endpoints live in `src/pages/api/auth/`.
- `src/components/` contains Astro and React UI. shadcn-style primitives live in `src/components/ui/`. Extract React hooks to `src/components/hooks/`.
- `src/lib/` holds shared helpers, such as the Supabase client and `cn()`. Business logic goes in `src/lib/services/`.
- `src/lib/i18n/` holds the language rules, the formats, and the interface text.
- `src/types.ts` holds shared types, such as entities and DTOs.
- `src/middleware.ts` resolves `context.locals.user` and protects routes listed in `PROTECTED_ROUTES`.
- `supabase/migrations/` holds database migrations.
- `context/foundation/` stores planning contracts. `context/deployment/` stores deployment history and runbooks.

## Languages

The interface is in English (`en`) and Polish (`pl`). The sources of the language are in @docs/reference/contract-surfaces.md.

- Put all interface text in `src/lib/i18n/messages/{en,pl}/<area>.ts`, not in components, pages, or layouts.
- To add an area, add `messages/en/<area>.ts`, `messages/pl/<area>.ts`, and `messages/<area>.ts`, which joins them. Use relative imports with `.ts`, because Node runs the tests without a build.
- The English object defines the type of the area. The Polish object uses `satisfies` with this type.
- Text with a value is a function. For a count, use `selectPlural` with one full text for each form. Format dates with `src/lib/i18n/format.ts`.
- State, URLs, cookies, and API responses hold codes, not sentences. Select the text when you show it.
- Every island with a `client:` directive has a required `locale` prop and renders `LocaleProvider`. Nested components use `useLocale()`. Astro files use `Astro.locals.locale`. Do not read the language from `document` or `navigator` during rendering.
- A new preset exercise needs `name` (English) and `name_pl` (Polish) in its migration.
- Loaders keep the English `name`, because they can run before the language is known.
- Pages and API routes select the preset name with `src/lib/exercise-names.ts`. `namePl` never goes to the browser.
- `/` and `/pl/` give their language to `Layout` and `Welcome`. The redirect script in `src/pages/index.astro` must follow the same rule as `resolveLocale`.
- `pnpm test:node` fails when the two languages of an area do not have the same keys, value kinds, and parameter counts, or when a text is empty.
- `pnpm lint` reports literal text in `src/components/**/*.tsx` and `.astro` files. It does not check `.ts` files, message tables, `toast` calls, or strings in variables and conditions. Check these by hand.

## Coding Conventions

- Use `@/*` imports for `src/*` paths. Path settings are in @tsconfig.json.
- Formatting: 2 spaces, double quotes, semicolons, and 120-character lines. Settings are in @.prettierrc.json.
- Use Astro components for static routes and layout. Use React components only for interactive UI.
- Do not add Next.js directives such as `"use client"` to React files.
- Use `cn()` from `@/lib/utils` for conditional Tailwind class names. Do not concatenate class strings by hand.
- shadcn/ui components use the "new-york" style variant.
- API routes export uppercase `GET` or `POST` functions. Validate input with zod.
- Supabase migrations use the name format `YYYYMMDDHHmmss_short_description.sql`. Enable RLS on every new table. Write granular, per-operation, per-role policies.

## Environment

- Node.js 22.14.0 (see `.nvmrc`).
- For Node, copy `.env.example` to `.env`. For Cloudflare local dev, put secrets in `.dev.vars`. Both files are gitignored.
- Server secrets declared in `astro.config.mjs`: `SUPABASE_URL`, `SUPABASE_KEY`, `AI_KEY_ENCRYPTION_KEY_V1`, `OPENROUTER_MODEL`, `OPENROUTER_REASONING_EFFORT` (optional), `AI_CONFIRMATION_SIGNING_SECRET`.
- Deploy with `pnpm exec wrangler deploy`. This needs a Cloudflare account and Wrangler authentication.

## Commits And PRs

Recent history uses short imperative messages, sometimes with Conventional Commit prefixes such as `ci:`. Keep commits focused. Mention any deployment, secret, Supabase, or auth impact in PR notes.

<!-- caveman-begin -->
Respond terse like smart caveman. All technical substance stay. Only fluff die.

Rules:
- Answer first: Answer, then reason, then next step.
- Kill ceremony: No greeting, hedging, pleasantries, recap, or closer.
- Short word: "fix" not "implement a solution for".
- Articles optional, meaning never: Drop a/an/the when the sentence still reads in one pass.
- One idea per sentence: ASD-STE100 is the floor: 20 words max, active voice, imperative for instructions, one term per thing, pronoun only with an obvious referent.
- Payload verbatim: Code blocks unchanged.
- Tool runs: bounded status: No text between routine calls.
- User's language: Compress the style, not the language.
- Never perform caveman: No "caveman mode on", no "me think", no "Caveman:" prefix, no normal answer plus caveman copy.

Switch: /caveman (default), /ultracave (fragments, each fact once), /megacave (Classical Chinese 文言文)
Stop: "stop caveman" or "normal mode"

Auto-Clarity: plain prose for security warnings, irreversible actions, step order a fragment could scramble, user confused, questions you ask the user. Resume after.

Boundaries: code, comments, commits, PRs, docs written normal; existing comments kept unless asked.
Floor: code, commands, paths, numbers and error strings verbatim; never drop not/never/no/only.
<!-- caveman-end -->
