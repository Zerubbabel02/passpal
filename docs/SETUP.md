# PassPal: setup and running notes

For whoever runs or develops PassPal. (The project overview is in the [README](../README.md); detailed technical notes are in [CLAUDE.md](../CLAUDE.md).)

## Where things stand

- **Live:** https://passpal.ng (Vercel project `passpal-v2`; www.passpal.ng and passpal-v2.vercel.app redirect there; the older https://passpal-app.vercel.app still works). The old v1 is offline and archived in a private repository.
- **Database:** every file in `supabase/migrations/` (001 to 016) is applied, plus `supabase/seed/schools.sql`. Each file is safe to re-run.
- **Sign-in:** Google, passkeys (fingerprint/face, only on passpal.ng), email link, and an 8-digit email code. "Keep me signed in on this device" is on by default (off = signed out after 2 hours without use).
- **Notifications:** students turn them on under Profile → Settings → Notifications. On iPhone they only work in the installed app.
- **Admin screen:** Profile → Settings → Admin (admins only): class rep applications, hidden items, school and department requests, tutors to verify.
- **Install as an app:** Android: Chrome's **Install** (not "Create shortcut"). iPhone: Safari → Share → Add to Home Screen.

## Server settings (Vercel → Environment Variables)

Names only; the values live in Vercel and in your own `.env.local` (never in GitHub). See `.env.example`.

- `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`: the database (public by design).
- `SUPABASE_SERVICE_ROLE_KEY` (secret): gives XP, sends notifications, cleans up storage.
- `ANTHROPIC_API_KEY` (secret): Kiki. Optional `AI_MODEL` (default `claude-haiku-5-5`).
- `NEXT_PUBLIC_VAPID_PUBLIC_KEY` + `VAPID_PRIVATE_KEY` (secret): phone notifications.
- `CRON_SECRET` (secret): lets only Vercel's daily job send streak reminders.

Without the secret ones the app still opens, but there's no XP, notifications or AI.

## Setting up from scratch

### 1. Supabase (the database and logins)

1. Open the project at supabase.com. If it says **Paused**, click **Restore**.
2. **SQL Editor → New query**: run each file in `supabase/migrations/` in order (001 to 016), then `supabase/seed/schools.sql` (the school list).
3. **Authentication → URL Configuration**: Site URL = the live address; Redirect URLs = `http://localhost:3000/**` and `https://YOUR-LIVE-ADDRESS/**` (and `https://passpal-v2-*-zerubbabel1.vercel.app/**` for preview links).
4. **Authentication → Emails → Templates**: in **Magic Link** and **Confirm signup**, add `Your PassPal code is {{ .Token }}` (needed for the installed app on iPhones).
5. Use custom SMTP (for example Resend) under **Project Settings → Authentication → SMTP**: the built-in sender only sends a few emails an hour.
6. **Google sign-in:** add the Google client ID and secret under Authentication → Sign In / Providers → Google; the redirect URI to give Google is `https://<project-ref>.supabase.co/auth/v1/callback`.

### 2. Anthropic (Kiki's brain)

At console.anthropic.com: buy a little credit (turn auto-reload off), then **API Keys → Create key**. It starts with `sk-ant-`. Never share it or put it in GitHub. PassPal uses Claude Haiku 5.5, the cheapest current model; Settings → Billing shows the balance.

### 3. Run it on your computer

```
npm install
copy .env.example .env.local      (then fill in the values)
npm run dev
```

Open http://localhost:3000.

### 4. Put it online with Vercel

Deploy with `npx vercel deploy --prod` (or import the repository at vercel.com), add the environment variables above, and put the address into Supabase's Site URL and Redirect URLs. `vercel.json` sets the London region (next to the database) and the daily jobs: a database keep-alive and the streak reminders (which also clean up old files).

## Admin jobs

- **Verify a tutor, approve a class rep, approve a school or department, restore a hidden item:** Profile → Settings → Admin.
- **Update the school list:** `node scripts/make-schools.mjs`, then run `supabase/seed/schools.sql` in the SQL Editor.
- **Redraw Kiki or the icons:** `npm run kiki`, then `npm run icons` (`node scripts/preview-kiki.mjs` draws all of Kiki's moods side by side for checking).
