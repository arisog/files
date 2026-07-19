# SJNS Task Manager — connected to Supabase

This is the real, database-backed version of the app. It's already pointed at
your Supabase project (URL + public anon key are in `.env.example`) and uses
proper email/password sign-in instead of the demo role-switcher.

## Run it locally

```
cd sjns-app
npm install
cp .env.example .env
npm run dev
```

Open the URL it prints (usually `http://localhost:5173`).

> **If you're updating from an earlier copy of this project:** Tailwind CSS
> wasn't wired in originally, which is why layout/spacing looked broken when
> run outside the chat preview. Re-run `npm install` after replacing your
> files with this version (it adds `tailwindcss`, `postcss`, and
> `autoprefixer`) and restart the dev server. If it still looks unstyled,
> delete `node_modules` and `package-lock.json` and reinstall clean.


## First-time setup

1. Make sure you've already run `sjns_supabase_schema.sql` in your Supabase
   project's SQL Editor (from earlier).
2. On the app's sign-up screen, create your own account. It defaults to
   **Staff**.
3. In the Supabase dashboard → Table Editor → `profiles`, find your row and
   change `role` to `Admin`.
4. Refresh the app — you'll now see the full Admin view (Clients, Tasks,
   Timesheets, Team).
5. Invite your team by sharing the app URL — they sign up the same way, and
   you promote them to Admin if needed from the same table.

## What's real now

- Clients, Tasks, Time logs, and Team all read from and write to your actual
  Supabase database — anyone who signs in sees the same live data.
- Auth is real (Supabase email/password), with row-level security enforcing
  that Staff only see their own tasks, at the database level, not just in
  the UI.
- Clock in/out and Timesheets are backed by the `time_logs` table.

## Still to build

- **Document storage**: file *names* are recorded in the `documents` table,
  but the files themselves aren't uploaded anywhere yet. Next step is a
  Supabase Storage bucket wired into the upload button.
- **Daily digest email**: needs a scheduled job (e.g. a free GitHub Actions
  cron) that queries incomplete tasks and emails each assignee + Admin
  through your Hostinger SMTP.
- **Hostinger calendar sync**: covered earlier — most realistic no-code path
  is generating a `.ics` file attached to the assignment email.

## Deploying so your team can use it from a real URL

Once you're happy running it locally, push this folder to a free GitHub repo
and connect it to **Vercel** or **Netlify** (both free tiers). Add the same
two environment variables (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`) in
their dashboard, and it'll build and give you a live link — no server to
manage, no cost.
