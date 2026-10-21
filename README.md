# PassPal

A study app for Nigerian university students, built as an installable website (a PWA): quizzes from your own notes, essay marking, Kiki the parrot study buddy, a private library that works offline, a School library run by class reps, study buddies and tutors.

## Where things stand (21 Oct 2026)

- **Live:** https://passpal-app.vercel.app (Vercel project `passpal-v2`; passpal-v2.vercel.app redirects there). The old v1 is still at passpal-amber.vercel.app.
- **Sign-in options:** Google, passkeys (fingerprint/face, only on passpal-app.vercel.app), email link, and the 8-digit email code. "Keep me signed in on this device" is on by default (off = signed out after 2 hours without use); students manage passkeys and "sign out of all devices" under Profile → Settings → Sign-in & security.
- **Leaderboards and challenges:** weekly XP boards (class, course, buddies, everyone) reset each Monday; buddies can challenge each other to live or take-turns quizzes (12 hours to play). Database updates 001 to 012 and 014 are applied; 007 and 008 are "fair play" (only the server can give XP or move streaks, so nobody can cheat their way up a board), 009 is notifications, 010 the school list, 011 My library, 012 the School library and class reps, 014 fixes from the review. **013 runs on the day the new library goes live** (it stops students posting to the shared library directly).
- **Every screen size:** phones have the tab bar at the bottom; tablets get a slim icon bar on the left and laptops/desktops a full sidebar, with the app centred beside it.
- **Notifications:** turn on under Profile → Settings → Notifications (then "Send me a test notification"). Live challenges ring like a call with Accept/Decline; also take-turns challenges, results, "your buddy is online" (not between 10 pm and 7 am) and a 7 pm streak reminder on days you haven't studied. On iPhone they only work in the installed app.
- **Welcome and sign-in:** four slides above the two buttons (3 seconds each; hold to pause, swipe, tap a bar). The sign-in page says "Welcome back, <name>" on a phone used before.
- **Schools:** one searchable list of about 590 Nigerian universities, polytechnics and colleges (type ATBU, UNILAG, GSU, a full name or a town). Students who can't find theirs add it; you approve it on the admin screen.
- **My library:** private. Keeps the original PDF or photo (up to 15 MB; identical files are stored once), reads typed PDFs on the phone, saves your own items for offline use automatically, and lets you share an item with chosen buddies.
- **School library and class reps:** official handouts and past questions per class, added only by class reps (one rep and up to two assistants per class, approved by you from their proof, for one session) and admins. Reps can hide anything in their class at once; lecturers email you to take something down. Once approved, a rep's Profile → Settings → Class rep becomes their own dashboard.
- **Admin screen:** Profile, Settings, Admin (only you see it): class rep applications, hidden items, school and department requests, tutors to verify.
- **Install as an app:** on Android, Chrome's **Install** (or the "Get the PassPal app" tip on Home) gives a full-screen app with its own clean icon. "Create shortcut" always shows a Chrome badge and the browser bar, so use Install. iPhones: Safari → Share → Add to Home Screen.
- **Server keys (Vercel, production):** `SUPABASE_SERVICE_ROLE_KEY` (secret: gives XP and sends notifications), `VAPID_PRIVATE_KEY` + `NEXT_PUBLIC_VAPID_PUBLIC_KEY` (notifications) and `CRON_SECRET` (the daily reminder job). Without them the app still works, but no XP/streaks or notifications.
- **Google sign-in** turns on by itself once the Google client ID/secret are saved in Supabase (Authentication → Sign In / Providers → Google). The Google redirect URI is `https://xaktmsusidtwvlydnjmb.supabase.co/auth/v1/callback`.
- **Done:** migration 004 is applied (including a security fix to `public_profiles`); Supabase now trusts the new address and localhost; login emails include the 8-digit code; Resend SMTP was already set up.
- **To do:** add the Anthropic API key in Vercel (Settings → Environment Variables → `ANTHROPIC_API_KEY`), then redeploy. When happy, point students to the new address (or move the old domain to `passpal-v2`).
- **Test accounts** (for checking screens): `passpal.tester@example.com` and `passpal.tester2@example.com`, hidden from leaderboards. Delete them under Supabase → Authentication → Users when no longer needed.

The checklist below is for setting up from scratch (for example, a brand new Supabase project).

## Going live: the checklist

Do these in order. Each step says where to click.

### 1. Supabase (the database and logins)

1. Open your PassPal project at supabase.com. If it says **Paused**, click **Restore**.
2. **SQL Editor → New query**: for a brand new project, run each file in `supabase/migrations/` in order (001 to 013), clicking **Run** after pasting each one, then `supabase/seed/schools.sql` (the school list). (On the current database 001 to 012 are done; 013 waits for the go-live day.)
3. **Authentication → URL Configuration**:
   - Site URL: your live address (for example `https://passpal.vercel.app`). Use `http://localhost:3000` while testing on your computer.
   - Redirect URLs: add `http://localhost:3000/**` and `https://YOUR-LIVE-ADDRESS/**`.
4. **Authentication → Emails → Templates**: in both **Magic Link** and **Confirm signup**, add this line so students also get a sign-in code (needed for the installed app on iPhones):
   `Your PassPal code is {{ .Token }}`
5. Supabase's built-in email sender only sends about 2 emails an hour. Before real students join, set up free custom SMTP (Resend is a good choice) under **Project Settings → Authentication → SMTP**.

### 2. Anthropic (Kiki's brain)

1. At console.anthropic.com, buy about **$5** of credit and turn **auto-reload off**. Your Claude Pro subscription does not cover this; it is separate.
2. **API Keys → Create key**. Copy it. It starts with `sk-ant-`. Never share it or put it in GitHub.

PassPal uses **Claude Haiku 5.5**, the cheapest current model. With $5 you get thousands of quizzes, chats and markings.

### 3. Run it on your computer (optional)

```
npm install
copy .env.example .env.local      (then fill in the three values)
npm run dev
```

Open http://localhost:3000.

### 4. Put it online with Vercel (free)

1. Push this folder to a private GitHub repository.
2. At vercel.com: **Add New → Project** → import the repository.
3. Under **Environment Variables**, add `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` and `ANTHROPIC_API_KEY`.
4. Click **Deploy**. The function region is already set to London (next to the database) in `vercel.json`.
5. Put the Vercel address into Supabase's Site URL and Redirect URLs (step 1.3).

`vercel.json` also pings the database every 3 days, so the free Supabase project doesn't pause.

### 5. Install it on a phone

Open the live address in Chrome (Android) or Safari (iPhone) → **Add to Home screen**.

## Admin jobs

- **Verify a tutor, approve a class rep, approve a school or department request, restore a hidden item**: Profile → Settings → Admin.
- **Update the school list**: `node scripts/make-schools.mjs`, then run `supabase/seed/schools.sql` in the SQL Editor.
- **Redraw Kiki or the icons**: `npm run kiki`, then `npm run icons`.
