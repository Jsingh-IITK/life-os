# Deployment: dev and prod

There is one repo and there are two environments. Changes land on `dev` first and reach
`prod` only by merging `dev` into `main`.

| | Dev | Prod |
|---|---|---|
| Branch | `dev` | `main` |
| Supabase project | `Life-os` (testing data, QA user) | `life-os-prod` (real data only) |
| Web (Netlify) | branch deploy `dev--<site>.netlify.app` | production deploy `<site>.netlify.app` |
| Android app | "Life OS Dev", `com.jsingh.lifeos.dev`, EAS channel `dev` | "Life OS", `com.jsingh.lifeos`, EAS channel `production` |
| `APP_ENV` | `development` | `production` |

## Rules

- Local development, `pnpm smoke` and the Playwright MCP use **dev only**. `apps/mobile/.env`
  points at dev. Never point it at prod.
- **Schema changes go through migrations.** CI applies them to dev on a push to `dev` and to
  prod on a push to `main`. That happens only after lint, typecheck, unit tests, the web
  export and pgTAP all pass.
- **Prod gets no seed data and no QA user.**
- `AI_PROVIDER` stays `stub` in both environments until Gemini billing is confirmed.

## How a change ships

1. Work and commit on `dev`, then push. CI runs the checks and deploys the dev database and
   assistant, and Netlify builds the dev site.
2. Try the change on the dev site or the "Life OS Dev" app.
3. Merge `dev` into `main`. CI deploys the prod database and assistant, and Netlify builds
   the prod site.
4. **Android:**
   - A JS-only change: `eas update --channel production`.
   - A native change (new package or permission): `eas build -p android --profile production`,
     then install the new APK.

## One-time setup

### GitHub (Settings → Environments)

Create two environments, `dev` and `production`. Give each of them these secrets:

- `SUPABASE_ACCESS_TOKEN`: a personal access token from supabase.com/dashboard/account/tokens.
- `SUPABASE_PROJECT_REF`: the project's ref.
- `SUPABASE_DB_PASSWORD`: the database password of that project.

On `production`, add yourself as a required reviewer, so every prod deploy waits for your
approval. Until the secrets exist, the deploy steps are skipped rather than failing.

### Netlify

Site: `lifeos-jsingh` (prod `lifeos-jsingh.netlify.app`, dev `dev--lifeos-jsingh.netlify.app`).

1. Add the GitHub repo as a new site. Leave **base directory, build command and publish
   directory empty** in the UI. Netlify reads `netlify.toml` from the base directory, so a UI
   base of `apps/mobile` silently ignores the repo's config, including the font fix.
2. Under Site configuration → Build & deploy → Branches, enable branch deploys for `dev`.
3. Under Environment variables, set `EXPO_PUBLIC_SUPABASE_URL` and
   `EXPO_PUBLIC_SUPABASE_ANON_KEY` with different values per deploy context:
   - **Production:** the prod project.
   - **Branch deploys:** the dev project.

### Supabase (each project, under Authentication → URL configuration)

- Site URL: that environment's Netlify URL.
- Redirect URLs: that Netlify URL, plus `lifeos://` for prod or `lifeos-dev://` for dev.

### EAS (Android)

1. Run `eas login`, then `eas init` in `apps/mobile`. This links the project.
2. Set `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` per EAS environment
   with `eas env:create`:
   - `preview`: the dev project.
   - `production`: the prod project.
3. Build:
   - Dev APK: `eas build -p android --profile preview`.
   - Prod APK: `eas build -p android --profile production`.
4. Install each APK from its build link.
