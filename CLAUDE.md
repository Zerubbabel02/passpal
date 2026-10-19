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

Env vars: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `ANTHROPIC_API_KEY`, optional `AI_MODEL` (default `claude-haiku-5-5`).

## Layout
- `src/proxy.ts`: session refresh plus login gate (Next 16 name for middleware; the function must be `proxy`). Uses `getClaims()`.
- `src/app/(app)/`: pages with the tab bar (home, kiki, library, tutors, me, buddies).
- `src/app/(full)/`: full-screen pages without the tab bar (library/new, library/item/[id], tutors/[id|apply|sessions], me/[edit|settings|appearance|courses|courses/[id]], practice/*).
- `src/app/api/`: chat, extract, generate-cbt, generate-essay, mark-essay, record-practice, keepalive.
- `src/lib/`: `ai.ts` (model, client, errors), `practice.ts` (streak/XP), `greetings.ts` (Kiki greeting engine), `courses.ts` (readiness), `badges.ts`, `me.ts` (`getMe()`), `supabase/*`.
- `src/components/`: Icon (line icons plus two-tone tab icons), Kiki, BottomNav, Sheet (PageHead, BottomSheet), FilePick, SourcePicker, Markdown, Ring, ThemeSync, Confetti, Skel.
- `scripts/make-kiki.mjs` draws all Kiki SVGs; `scripts/make-icons.mjs` renders the PNG icons with sharp.
- `supabase/migrations/`: 001 to 003 are live already; 004 (exam dates, students can add courses, rebuilt `public_profiles`) must be run by the owner.

## Rules and decisions
- XP: quiz `score*4+10`; essay `10 + round(20*marks/max)`. A streak step is one local calendar day; the client sends `day` (YYYY-MM-DD).
- `record-practice` sets `cbt_attempts.completed_at` only while it is null, so XP can't be awarded twice.
- Objective options are stored as `{A,B,C,D}`; v1 rows may hold arrays, and `optionsOf()` handles both. Theory questions: `options` null, `correct_answer` "N marks", `explanation` = marking guide.
- Other people's names and avatars come from the `public_profiles` view, never from `profiles` (which holds emails).
- `avatar_url = "kiki"` means "use the Kiki avatar".
- Comfort options (reduce motion, larger text) live in localStorage only. Theme and accent are in the profile and mirrored to localStorage (`pp-theme`, `pp-accent`); the inline script in `layout.tsx` applies them before paint.
- Offline: `public/sw.js` serves pages network-first and falls back to `/offline`, which lists handouts saved in localStorage (`pp-saved`).
- AI calls: Haiku 5.5 with `effort` low (medium for marking). Haiku 4.5 rejects `effort`, so `effort()` omits it for that model. Keep `parseJson()` as the fallback after structured outputs.

## Sign-in
- Methods: Google OAuth (PKCE), Supabase native passkeys (`signInWithPasskey`, `registerPasskey`, `auth.passkey.*`, plus conditional-UI autofill on the email box), email magic link, 8-digit email OTP. The login page reads `/auth/v1/settings` to show Google/passkey buttons only when enabled.
- Passkeys are bound to RP id `passpal-app.vercel.app` (Supabase `webauthn_rp_id`), so they only work on that host (`NEXT_PUBLIC_PASSKEY_HOST`). Moving to a custom domain later needs related-origin requests or re-registration.
- "Keep me signed in": @supabase/ssr forces 400-day cookies, so `src/lib/remember.ts` gives auth cookies a rolling 2-hour lifetime when the `pp-remember=0` cookie is set (session-only cookies survive on phones). Applied in the browser client, the server client (incl. `/auth/callback`) and `proxy.ts`; the proxy re-sends pp-remember as an HTTP cookie (Safari caps script cookies at 7 days). `OwnerGuard` wipes local data when a different user signs in on the device.
- PKCE: `appendPkceFlowIdToRedirects` is on; `/auth/callback` passes `sb_flow_id` to exchangeCodeForSession. Expired email links arrive as ?error=...&error_code=otp_expired.
- Settings "Sign out" is `scope: "local"`; "Sign out of all devices" (global) is on `/me/security`.
- Migration 005: `handle_new_user` copies Google `full_name`/`avatar_url` into profiles and retries with a longer username on a clash.

## Lessons already learned
- Route `params` are Promises: use `use(params)` in client pages. Read the query string in an effect, not with `useSearchParams`.
- Fonts load with a `<link>` tag (next/font/google fails offline).
- Free Supabase projects pause after about a week idle (the cron in `vercel.json` pings `/api/keepalive`).
- Magic links redirect to localhost until Supabase Site URL and Redirect URLs are set. The installed iPhone app needs the emailed code (8 digits here; the email templates include `{{ .Token }}`).
- Vercel request bodies max out around 4.5 MB: uploads are capped at 4 MB and photos are shrunk in the browser.
- Page files may only export the page (plus Next's special exports). Shared constants go in `src/lib`.
- In Git Bash, prefix commands that pass URL paths like `/login` with `MSYS_NO_PATHCONV=1`.

## Not built yet
Payments/escrow (Paystack or Flutterwave), web push reminders, moderation/report buttons, an admin screen for verifying tutors, tutor ratings, block/ghost mode for buddies, account deletion.
