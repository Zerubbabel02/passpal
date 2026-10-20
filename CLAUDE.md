# PassPal: project guide

## The owner
A computer science student and beginner developer, often working from a phone, on free tiers with a very small budget.
- Explain plans in plain language, in small steps; define jargon once.
- Prefer the cheapest option that works. Ask before anything that costs money, deletes data or changes a live service.
- Test before saying something works.
- The owner has two other unrelated projects on the same Supabase account. Do not touch them.

## What it is
A PWA (installable website, not an app-store app) for Nigerian university students: CBT quizzes generated only from the student's notes, essay questions marked against a marking guide, Kiki chat (the parrot mascot), private handouts plus a shared past-questions library, study buddies (friends, streaks, cheers), a tutor marketplace (status only, no payments yet), and a game layer (streaks, XP, daily goal, badges).

Design source of truth: the "PassPal Redesign Blueprint v2" (26 pages). Chunky Duolingo-style UI: hard bottom borders instead of soft shadows, Fredoka headings, Nunito text, five tabs (Home, Library, Kiki, Tutors, Profile), light/dark/auto, five accents (green, ocean, sunset, grape, rose).

## Stack
Next.js 16 (App Router, Turbopack), React 19, TypeScript strict, Tailwind v4 plus hand-written classes in `src/app/globals.css`, Supabase (Postgres, email OTP auth, Storage bucket `avatars`, RLS everywhere), `@anthropic-ai/sdk` with zod structured outputs (server routes only), Vercel (region `lhr1`, next to Supabase `eu-west-2`).

Env vars: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (server only: XP and notifications), `ANTHROPIC_API_KEY`, optional `AI_MODEL` (default `claude-haiku-5-5`), optional `NEXT_PUBLIC_PASSKEY_HOST`, `NEXT_PUBLIC_VAPID_PUBLIC_KEY` + `VAPID_PRIVATE_KEY` (push), `CRON_SECRET` (daily reminder cron).

## Layout
- `src/proxy.ts`: session refresh plus login gate (Next 16 name for middleware; the function must be `proxy`). Uses `getClaims()`.
- `src/app/(app)/`: pages with the tab bar (home, kiki, library, tutors, me, buddies).
- `src/app/(full)/`: full-screen pages without the tab bar (library/new, library/item/[id], tutors/[id|apply|sessions], me/[edit|settings|appearance|courses|courses/[id]], practice/*).
- `src/app/api/`: chat, extract, generate-cbt, generate-essay, mark-essay, record-practice, keepalive.
- `src/lib/`: `ai.ts` (model, client, errors), `practice.ts` (streak/XP), `greetings.ts` (Kiki greeting engine), `courses.ts` (readiness), `badges.ts`, `me.ts` (`getMe()`), `live.ts` (Realtime), `passkey.ts`, `install.ts`, `supabase/*` (`admin.ts` = service-role client, server only).
- `src/components/`: Icon (line icons plus two-tone tab icons), Kiki, BottomNav, Sheet (PageHead, BottomSheet), FilePick, SourcePicker, Markdown, Ring, ThemeSync, Confetti, Skel, LiveInvites, OwnerGuard, InstallApp.
- `scripts/make-kiki.mjs` draws all Kiki SVGs; `scripts/make-icons.mjs` renders the PNG icons with sharp.
- `supabase/migrations/`: 001 to 009 are all applied to the live database. Each file is safe to re-run.

## Rules and decisions
- XP: quiz `score*4+10`; essay `10 + round(20*marks/max)`. A streak step is one local calendar day; the client sends `day` (YYYY-MM-DD).
- `record-practice` sets `cbt_attempts.completed_at` only while it is null, so XP can't be awarded twice.
- Objective options are stored as `{A,B,C,D}`; v1 rows may hold arrays, and `optionsOf()` handles both. Theory questions: `options` null, `correct_answer` "N marks", `explanation` = marking guide.
- Other people's names and avatars come from the `public_profiles` view, never from `profiles` (which holds emails).
- `avatar_url = "kiki"` means "use the Kiki avatar".
- Comfort options (reduce motion, larger text) live in localStorage only. Theme and accent are in the profile and mirrored to localStorage (`pp-theme`, `pp-accent`); the inline script in `layout.tsx` applies them before paint.
- Offline: `public/sw.js` serves pages from the network only (signed-in pages are never cached, so a shared phone can't show the last student's pages) and falls back to `/offline`, which lists handouts saved in localStorage (`pp-saved`) only while an `sb-...-auth-token` cookie exists; otherwise it wipes them. Its install step saves each offline file separately and never fails, so the app always stays installable.
- Installing: the manifest asks for `display_override: ["fullscreen", "standalone"]` (no browser bar; Android also hides the clock bar) and keeps `id` = `/home` so existing installs aren't duplicated. `layout.tsx` catches Chrome's `beforeinstallprompt` early into `window.__ppBip`; `InstallApp.tsx` shows it as a Home tip, a welcome-screen link and a Settings row, and shows Share > Add to Home Screen steps on iPhones. "Create shortcut" in Chrome's menu always gives the badged icon and browser bar; only "Install" gives the real app.
- AI calls: Haiku 5.5 with `effort` low (medium for marking). Haiku 4.5 rejects `effort`, so `effort()` omits it for that model. Keep `parseJson()` as the fallback after structured outputs.

## Sign-in
- Methods: Google OAuth (PKCE), Supabase native passkeys (`signInWithPasskey`, `registerPasskey`, `auth.passkey.*`, plus conditional-UI autofill on the email box), email magic link, 8-digit email OTP. The login page reads `/auth/v1/settings` to show Google/passkey buttons only when enabled.
- Passkeys are bound to RP id `passpal-app.vercel.app` (Supabase `webauthn_rp_id`), so they only work on that host (`NEXT_PUBLIC_PASSKEY_HOST`). Moving to a custom domain later needs related-origin requests or re-registration.
- "Keep me signed in": @supabase/ssr forces 400-day cookies, so `src/lib/remember.ts` gives auth cookies a rolling 2-hour lifetime when the `pp-remember=0` cookie is set (session-only cookies survive on phones). Applied in the browser client, the server client (incl. `/auth/callback`) and `proxy.ts`; the proxy re-sends pp-remember as an HTTP cookie (Safari caps script cookies at 7 days). `OwnerGuard` wipes local data when a different user signs in on the device.
- PKCE: `appendPkceFlowIdToRedirects` is on; `/auth/callback` passes `sb_flow_id` to exchangeCodeForSession. Expired email links arrive as ?error=...&error_code=otp_expired.
- Settings "Sign out" is `scope: "local"`; "Sign out of all devices" (global) is on `/me/security`.
- Migration 005: `handle_new_user` copies Google `full_name`/`avatar_url` into profiles and retries with a longer username on a clash.

## Leaderboards and challenges (migrations 006, 007 and 008)
- XP only goes in through `grant_xp(user, key, xp, course, kind)`, which only the service role (and the database's own functions) may call. It takes a per-student advisory lock, caps at 150 per activity and 800 per day (Nigeria time), adds to `profiles.xp` in the same step, and counts each `key` once (`xp_claims`: `quiz:<attempt>`, `essay:<submission>`, `chat:<day>`, `challenge:<id>`, `challenge_win:<id>`; `xp_claims.xp` = what was actually paid). `/api/record-practice` re-scores the quiz from the saved answers.
- Progress is server-only (008): students may update just their profile details and settings (column grants: names, username, school, department, level, daily goal, photo, theme, accent, Kiki settings, reminder, leaderboard toggle). `xp`, streak fields, `practice_days` and `buddy_events` are written only by `recordPractice(userId, { key, ... })`, which uses `adminClient()` for everything. A new profile setting needs adding to that grant list.
- Weekly boards read `xp_log` from Monday 00:00 Africa/Lagos via the `leaderboard(scope, course)` RPC (class = same department + level, course = XP earned in that course, buddies, all). Students can hide themselves (`profiles.show_on_leaderboard`).
- Streak counts a finished quiz, a marked essay, a finished challenge, or 3 answered Kiki questions in a day (/api/chat, once a day).
- Buddies: a request can only be inserted as `pending` with just requester + addressee (column grants), and only the addressee can change it, only to `accepted`.
- Challenges: the three challenge tables have no student access at all; everything goes through security-definer RPCs, so right answers and the rival's score stay hidden. Questions only come back after `challenge_start` (which starts that player's clock); `challenge_answer` times answers on the server (the `p_ms` argument is ignored); tie-break = less time from start to finish. Objective or fill-in-the-gap (fuzzy match, one typo allowed on 6+ letters). 12-hour window. Winner +20 via `grant_xp`, only if the loser answered at least half, and at most 3 bonuses actually paid per pair per day (counted from `xp_claims` under a per-pair lock); `challenge_get` returns `bonus`, `earned` and `course_id` so the screen only claims XP that was paid. The opponent can decline only before starting; if a challenge is declined or expires mid-game, `challenge_finish` still records the turn played (no winner).
- Live play uses private Realtime channels: `user:<id>` (presence = online dot, and live invites) and `challenge:<id>` (presence carries each player's screen, then start signal, progress, done). `_rt_allowed(topic)` limits them to the student and their buddies / the two players, and only the owner may track presence on `user:<id>`. Invites are re-checked with `challenge_get` before showing. The start signal is relative ("in 3.5 s") and only joins a player waiting in the lobby. `src/lib/live.ts`: supabase.channel() returns an existing channel for the same topic, so remove a leftover one before re-creating it, and never re-subscribe an open one.
- Testing tip: Chrome's storage (CacheStorage) fails in profiles under very long Windows paths, so test browsers use a short profile folder.
- Passkey sign-in/registration use the two-step API in `src/lib/passkey.ts`, remembering this device's credential id so phones can skip the account chooser.
- Shell tip: don't pass text containing backticks through `node -e "..."` in Git Bash (they run as commands); use the file editor.

## Screen sizes (phones, tablets, laptops, desktops)
- Phones (under 768px): one column and the bottom tab bar (`BottomNav`). Tablets (768px+): a 92px icon rail on the left; laptops/desktops (1024px+): a 244px sidebar with labels plus Study buddies, Leaderboard, Settings, Install and the student (`SideNav`). Both layouts in `(app)` and `(full)` render `SideNav` and wrap pages in `.withnav`; the five places live in `src/components/nav.ts`.
- Page widths: `.pg` (tab pages) up to 1080px, `.pgf` (full pages) up to 760px, both centred in the space beside the sidebar; override per page with `style={{ ["--pgw" as string]: "820px" }}`. Banner pages use `.mepage`/`.hpage` with `.mehead`. Signed-out pages use `.slim` (480px) or `.narrow`.
- Use `var(--padx)` for side padding, `.bleed` for edge-to-edge scrolling strips (not `margin: 0 -20px`), `.dock` + `--dockw` for bars fixed to the bottom of the content column (not `left: 50%` + `maxWidth: 480`), and `var(--above-tabs)` to sit above the phone tab bar. Lists become grids on wide screens (`grid md:grid-cols-2 xl:grid-cols-3`). Bottom sheets turn into centred dialogs at 768px+.
- Test at several sizes with the scratchpad driver: `VW=1440 VH=900 node flow.mjs t23-sizes.mjs cookies.json` (default is a 390px phone).

## Notifications (migration 009)
- Web push with VAPID keys (`NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`) and the `web-push` package; `src/lib/push.ts` (server only: `pushTo`, `allowing`, `broadcast`). Each device's subscription is in `push_subscriptions` (service role only), saved by `/api/push/subscribe` for whoever is signed in on that device; sign-out removes it, "sign out of all devices" removes all.
- Sent: live invite (urgent, stays on screen, Accept/Decline, 2-minute TTL) and take-turns invite from `/api/challenge/create`; result from `/api/challenge/finish`; "buddy is online" from `/api/presence` (called by `LiveInvites` at most every 10 minutes; 6-hour throttle per buddy in `notify_sent`; quiet 22:00-07:00 Lagos; respects `share_online` and `notify_buddies`); daily streak reminder from `/api/cron/reminders` (Vercel cron 18:00 UTC, `Bearer CRON_SECRET`, only students with `reminder_on` who studied in the last 2 weeks but not today, once a day). Settings: `notify_challenges`, `notify_buddies`, `reminder_on`, `share_online`.
- `public/sw.js`: if PassPal is focused, the push is posted to the page (incoming-call overlay for live invites, drop-down banner otherwise) instead of a system notification. "Decline" on a notification calls `/api/challenge/decline`, which also broadcasts `declined` to the challenge's live channel. iPhones only get push in the installed app (iOS 16.4+) and show no action buttons.
- Headless Chrome can subscribe (after `Browser.grantPermissions`, keeping that CDP connection open) and the server can send, but it can't display system notifications; check those on a real phone with Settings > Send me a test notification.

## Lessons already learned
- Route `params` are Promises: use `use(params)` in client pages. Read the query string in an effect, not with `useSearchParams`.
- Fonts load with a `<link>` tag (next/font/google fails offline).
- Free Supabase projects pause after about a week idle (the cron in `vercel.json` pings `/api/keepalive`).
- Magic links redirect to localhost until Supabase Site URL and Redirect URLs are set. The installed iPhone app needs the emailed code (8 digits here; the email templates include `{{ .Token }}`).
- Vercel request bodies max out around 4.5 MB: uploads are capped at 4 MB and photos are shrunk in the browser.
- Page files may only export the page (plus Next's special exports). Shared constants go in `src/lib`.
- In Git Bash, prefix commands that pass URL paths like `/login` with `MSYS_NO_PATHCONV=1`.

## Not built yet
Payments/escrow (Paystack or Flutterwave), buddy-request and tutor-session notifications, moderation/report buttons, an admin screen for verifying tutors, tutor ratings, block/ghost mode for buddies, account deletion.
