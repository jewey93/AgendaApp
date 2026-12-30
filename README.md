# Daily Agenda — Supabase + Vercel edition

This is your productivity dashboard wired up for real accounts and persistent
storage: React + Vite frontend, Supabase for authentication and the
database, deployable to Vercel. Total cost at personal-use scale: **$0/month**
on the free tiers of both services.

## 1. Create your Supabase project

1. Go to [supabase.com](https://supabase.com) and create a free account/project.
2. Once the project is ready, open **SQL Editor** in the left sidebar, paste
   in the contents of `supabase/schema.sql` from this folder, and run it.
   This creates the `app_storage` table and locks it down with Row Level
   Security so each user can only ever read or write their own rows.
3. Go to **Project Settings → API**. You'll need two values from this page:
   - **Project URL**
   - **anon / public** key (not the `service_role` key — never expose that
     one in a frontend app)
4. (Optional, for faster local testing) Go to **Authentication → Providers →
   Email** and turn off "Confirm email" so you can sign up and log in
   immediately without checking your inbox. Turn it back on before you
   share the app with anyone else.

## 2. Configure the app

```bash
cp .env.example .env
```

Open `.env` and paste in your Project URL and anon key from step 1.

## 3. Run it locally

```bash
npm install
npm run dev
```

Visit the URL Vite prints (usually `http://localhost:5173`). Sign up for an
account, log in, and your tasks/goals/fitness data will now persist to
Supabase instead of disappearing on refresh.

## 4. Deploy

1. Push this folder to a GitHub repository (already done — see
   [github.com/jewey93/AgendaApp](https://github.com/jewey93/AgendaApp)).
2. Go to [vercel.com](https://vercel.com), "Add New Project", and import
   that repo. Vercel auto-detects Vite; the build settings should read:
   - **Framework Preset:** Vite
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
   - **Install Command:** `npm install`
3. In the Vercel project's **Settings → Environment Variables**, add the
   same two values from your `.env` (for all environments — Production,
   Preview, and Development):
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
4. Deploy. Vercel gives you a `https://your-app.vercel.app` URL with SSL
   included automatically. You can attach a custom domain later under
   **Settings → Domains**.
5. Every future `git push` to `main` triggers a new production deploy
   automatically — no manual redeploy step needed.

## How data is stored

The app encrypts its state and saves it as one row per user in the
`app_storage` table, next to a second row holding that user's lock (see
"Security" below). Row Level Security enforces that a user can only
read or write rows where `user_id` matches their own authenticated session
— this is checked by Postgres itself, not just the app's code, so it holds
even if someone tampers with API requests directly.

If you later want real SQL queries over individual tasks (filtering,
reporting, joins), see the commented-out example schema at the bottom of
`supabase/schema.sql` for how to move to normalized tables. That's a bigger
step and intentionally left for later — the current approach covers
everything the app does today with much less migration risk.

## Security notes

- Passwords are hashed and managed entirely by Supabase Auth — this app
  never sees or stores raw passwords.
- The anon key is safe to expose in frontend code by design; it only grants
  the permissions your RLS policies allow.
- Never commit your `.env` file or the `service_role` key anywhere.

## Project structure

This project is organized into four layers — see **`ARCHITECTURE.md`** for
the full explanation, including how to redesign the UI later without
touching business logic or data:

```
src/domain/   business rules (task model, the rapid-capture parser)
src/data/     persistence (Supabase client, repository)
src/state/    the hook that wires domain + data together
src/ui/       everything you see (components, styling, the Capture screen)
```

## The Capture screen

The sidebar now opens on **Capture** by default — a full-page, ruled-paper
style textarea for writing your day out the way you would on paper. Each
line becomes a task. Optional shorthand (`9am`, `!high`, `@work`, `#tag`,
`~30m`) fills in structured fields, but plain sentences work fine too.
Press `Cmd/Ctrl + Enter` to capture everything on the page at once.

## Security

Agendas are end-to-end encrypted: everything is encrypted in the browser
with a passphrase only that person knows, before it's sent to Supabase.
Whoever runs the app, or gets hold of the database, sees only ciphertext.
They can still see account emails, when an agenda was last saved, and
roughly how big it is. Details are in `ARCHITECTURE.md` under "Security".

- The first time someone logs in, they choose a passphrase (separate from
  their login password) and save a recovery key.
- **Forgot the passphrase?** The recovery key opens the agenda and lets
  them choose a new one.
- **Lost both?** Nobody can open that agenda, including you. The only
  option is to erase it and start again.
- Both can be changed later from **Security** in the sidebar.

Agendas saved before this was added are encrypted the next time their
owner logs in and sets a passphrase. Until then they stay readable in the
database, and Supabase backups made before then keep a readable copy until
they expire.

## Also included

- **Journal** — a dedicated page for free-form, timestamped daily entries
  (separate from the single "daily notes" field on the Daily planner),
  with search across all past entries.
- **Calendar improvements** — drag any task onto a different day in the
  Weekly or Monthly view to reschedule it; add multi-day events that
  render as spanning bars on the Monthly grid.
- **Reminders** — a bell icon in the sidebar shows due-soon and overdue
  tasks at a glance, with an optional one-click opt-in to real browser
  notifications.

## Current status & what's next

**Working today:** auth + client-side E2E encryption, full task CRUD with
the rapid-capture parser, Today/Daily/Weekly/Monthly views with
drag-to-reschedule, journal search, goals with milestone tracking and
task-linking, fitness/water/weight logging, due-soon reminders with
optional push notifications, a persistent Pomodoro timer, real
consecutive-day streak tracking (computed from task history, not a
stub), recurring task generation (daily/weekly/biweekly/monthly/yearly,
generated client-side on load), a mobile top-bar for navigation below
760px, and an in-app forgot-password flow.

**Still open:**
- Touch-compatible drag-and-drop — Weekly/Monthly reschedule still uses
  native HTML5 drag events, which don't fire on touch screens. A
  library like `@dnd-kit/core` (touch-aware) is the likely fix.
- No automated tests yet. `src/domain/` is pure functions with zero
  dependencies — the highest-value starting point (Vitest works
  natively with this Vite setup).
- No offline/PWA support — every action needs a live Supabase
  connection.
- No strict Content Security Policy — `vercel.json` sets baseline
  security headers, but a real CSP needs the deployment's
  `VITE_SUPABASE_URL` hardcoded into the header rule, which a static
  `vercel.json` can't read from an env var at build time.
- `src/ui/AppShell.jsx` is a large single file (~1,000 lines) covering
  every view plus both modals. Functionally fine; splitting into
  `src/ui/views/*.jsx` would help navigation as the codebase grows —
  pure reorganization, no logic change.

## Costs at a glance

| Service | Free tier covers |
|---|---|
| Vercel | Hosting, SSL, CDN — generous free tier for personal projects |
| Supabase | 500MB database, 50k monthly active users, auth included |

You'd only start paying if this grows into a multi-user product with real
traffic — at which point both platforms scale with simple paid tiers rather
than requiring any infrastructure changes on your part.
