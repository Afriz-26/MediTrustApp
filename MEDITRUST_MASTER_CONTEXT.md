# MEDITRUST MASTER CONTEXT

> Read this whole file first. It is the single source of truth for a fresh Claude chat or any VS Code agent (Cline, Gemini CLI, etc.).
> Last updated: 4 December 2026. Owner: Shaik Afriz (non-technical founder, student, Tirupati). Style: informal, direct, wants fast practical steps, step-by-step instructions, no jargon. Edit existing project files in place; do not make a new zip each time.

---

## 1. Project overview

**MediTrust** is a healthcare PWA for **patients, doctors and pharmacies** in India. Pilot: **Tirupati, Andhra Pradesh** (3 doctors + 1 pharmacy first). AI assistant gives educational information only: **no diagnosis, no prescriptions**.

| Item | Value |
|---|---|
| Live app | https://meditrustapp.skafriz26.workers.dev (Cloudflare Workers static assets) |
| Supabase project ref | `sdpudgatuhlripwubacb` (URL `https://sdpudgatuhlripwubacb.supabase.co`) |
| Admin account | `skafriz26@gmail.com` (role `admin`) |
| Business/support email | `medynexsolutions26@gmail.com` (shown on legal pages) |
| Project folder | `C:\Users\skafr\Downloads\meditrust_frontend_v1\meditrust_phase1_cleaned` |
| GitHub | private repo under account `Afriz-26` |
| Supabase plan | **Free** (no automatic backups). Upgrade to Pro: see section 6 |

**Tech stack:** React + Vite, Tailwind, shadcn/ui, framer-motion, react-router, lucide-react. Backend: Supabase (Auth, Postgres with RLS, Storage, Edge Functions). Hosting: Cloudflare Workers (`wrangler.jsonc`, SPA fallback). AI chat: Google Gemini through the `ai` Edge Function. Maps: OpenStreetMap (Nominatim / Photon / Overpass). Payments: Razorpay (Test Mode now).

**Legal operator (changed 4 Dec 2026):** MediTrust is operated by **Shaik Afriz as an individual (sole proprietorship), operating as MediTrust**. The Razorpay account is under his personal name. A company, *Medynex Solutions LLP*, exists (incorporated March 2026) but is **not used for the pilot** and must not appear on legal pages. Never store PAN/TAN/bank details in code or this file.

---

## 2. Code map (where things live)

- `src/api/client.js` chooses the real backend or mock. **`src/api/supabaseClient.js`** is the real data layer: entity adapters (Appointment, MedicinePreOrder, HealthLog, ...), auth (`signIn`, `deleteMyAccount`, `resetPassword`), integrations (`UploadPrivateFile`, `UploadRxPhoto`, `CreateRxPhotoUrl`, AI invoke).
- `src/App.jsx` routes + route guards + feature-flag gating. `src/pages.config.js` page list. `src/Layout.jsx` (shows `PlanBanner` on provider dashboards).
- `src/config/features.js` feature flags (`onlinePayments` = `VITE_ONLINE_PAYMENTS === 'true'`). `src/config/pricing.js` plan prices. `src/config/legal.js` operator details used by every legal page.
- Legal pages: `PrivacyPolicy`, `TermsConditions`, `RefundPolicy`, `ProviderTerms`, `MedicalDisclaimer`, `Contact` (all in `src/pages`, shell in `src/components/common/LegalLayout.jsx`).
- Patient: `PatientDashboard`, `FindDoctors`, `Pharmacies`, `OrderMedicines` (request + prescription photo + English/Telugu category browser, categories in `src/lib/medicineCategories.js`), `PatientReservations`, `HealthTracker`, `ChatAssistant`, `AccountSettings` (Sign out, Delete my account).
- Pharmacy: `PharmacyDashboard`, `PharmacyOrders` (3 big tabs: New requests / Pack & pickup / Completed; price quote forms; prescription photo viewer; pickup-code check box).
- Admin: `AdminDashboard` with tabs Overview, **Launch** (test-account switch, payments list), Demand, Patients, Doctors, Pharmacies, Providers, Requests, Directory, Bookings, Orders, Finance. Components in `src/components/admin/`.
- Payments client: `src/lib/payments.js` (opens Razorpay Checkout, then asks the server to verify).
- PWA: `public/manifest.json`, `public/sw.js`, icons built from `public/shield-icon.png` by `npm run icons` (`scripts/make-icons.mjs`). Install banner: `src/components/common/InstallPrompt.jsx`.
- Hosting config: `wrangler.jsonc` (`not_found_handling: single-page-application`), `public/_headers`. **Do NOT recreate `public/_redirects`** (it breaks Cloudflare Workers builds; an old copy sits in `scripts/_redirects.netlify-only.txt`). `netlify.toml` is a leftover.
- Database history: `supabase/migrations/*.sql` (every DB change must be saved here). Edge Functions: `supabase/functions/{ai,razorpay-create-order,razorpay-verify,razorpay-webhook}`.

### Database facts
- RLS is on for every table. Roles: `patient`, `doctor`, `pharmacy`, `admin`. Sign-up can only create patient/doctor/pharmacy. New providers start `pending` and **cannot self-approve**; users cannot change their own role.
- Key tables: `profiles` (has `is_test`), `doctors`, `pharmacies`, `appointments`, `prescriptions`, `reservations` + `reservation_items`, `health_records`, `chat_sessions/messages`, `notifications`, `subscriptions`, `subscription_requests`, `payments`, `onboarding_leads`, `lead_requesters`, `medicines` (51 rows), `app_settings`, `ai_usage`.
- Views: `doctors_public`, `pharmacies_public` (only live providers), `v_reservations`, `v_appointments`.
- Key functions: `reserve_medicines`, `quote_reservation`, `respond_to_quote`, `update_reservation_status`, `delete_my_account`, `my_plan_status`, `provider_is_live`, `hide_test_accounts`, `admin_set_hide_test`, `admin_test_summary`, `finalize_subscription_payment` (service-role only), `grant_free_trial_on_approval` (trigger: **14-day trial** for every newly approved provider), `activate_subscription` (admin, manual).
- Reservation status flow: `pending` -> `quoted` -> `accepted` -> `preparing` -> `ready` -> `completed` (`rejected` / `cancelled` possible).
- Storage (both private, 10 MB, PDF + images only): `health-records` (owner only), `rx-photos` (patient + the one pharmacy the request points to).
- Placeholder user for deleted accounts: id `00000000-0000-4000-8000-00000000dead` (`deleted-user@meditrust.invalid`, cannot sign in). **Never delete it.**

---

## 3. Completed features `[x]`

- [x] Shield PWA icons (generated from `public/shield-icon.png`), install banner (Android button + iPhone instructions)
- [x] Single-finger scrolling fixed (removed `overflow-x: hidden` on html/body)
- [x] Chat Assistant header fixed on mobile
- [x] Microphone permission help for Android Chrome (Chrome > Settings > Site settings > Microphone)
- [x] Sign-in role check (a Patient cannot enter the Doctor/Pharmacy portal), password reset page `/ResetPassword`, show-password eye
- [x] Account page with Sign out for every role (bottom nav "Account"); admin link to Admin dashboard. **No "view as"/role-switcher on purpose** (would expose real patients' private data)
- [x] Pharmacy **quote flow**: patient requests (no prices) -> pharmacy marks each medicine available/not + sets price -> patient accepts/declines -> ready -> **patient pays at the pharmacy**. Green "Prices sent" confirmation. Money shown to 2 decimals
- [x] 3-tab simple pharmacy dashboard (New requests, Pack & pickup, Completed)
- [x] **Reservation Receipt + pickup code (5 Dec 2026)**: when the patient accepts prices, the order gets a code like `MT-4829` (unique among that pharmacy's open orders). Patient sees a receipt (code, pharmacy name/address/phone, items, total, "carry the original paper prescription", "you have not paid yet, pay at the counter by UPI/cash") at the top of My medicine requests. Pharmacy sees the code + amount to collect on the order card, a code-check box, and a confirm before "Mark as picked up". No money moves through the app
- [x] **Search order (5 Dec 2026)**: typing a name searches MediTrust's onboarded doctors/pharmacies first (word by word, "Dr" ignored, speciality words only match whole words), then the admin Directory; the public OpenStreetMap map only starts automatically when no partner matches, and hides places that are already partners. Map results are saved on the phone and shown instantly on repeat visits (refreshed quietly)
- [x] **Account deletion** (patients self-service, tested). Providers delete by email request (manual)
- [x] **Prescription photo upload** to the chosen pharmacy. **STRICTLY NO AI / NO OCR**: the pharmacist reads it and types medicines + prices. "Bring the original paper prescription" reminders shown
- [x] English + Telugu **medicine category browser** (names the type of medicine; not advice on what to take). Telugu wording still needs a native-speaker check
- [x] Health records upload (private storage, 10 MB, PDF/images)
- [x] Admin **Launch** tab: reversible `is_test` switch hides all test accounts from real users; payments list
- [x] Admin Patients/Doctors/Pharmacies views, **Demand** tab (city filter, ranking, CSV export with masked patient details)
- [x] Legal pages + PDFs + internal Data Protection Operations Manual. Operator = Shaik Afriz (operating as MediTrust)
- [x] `subscription_requests` RLS fixed: removed two over-permissive hand-made policies (they let any signed-in user read all requests); only doctors/pharmacies can create a pending request for themselves; provider sees own, admin sees all
- [x] **Razorpay Test Mode subscription + webhook code** written and deployed (3 Edge Functions, `payments` table, `finalize_subscription_payment`, trial banner). Server decides the price; server verifies Razorpay's signature AND asks Razorpay to confirm amount/order before activating

---

## 4. Remaining tasks `[ ]`

Do these roughly in order.

- [x] **Razorpay test payment verified (5 Dec 2026)**: Rs 999 Basic paid as test pharmacy; `payments` row `paid`, request `active`, subscription created. Webhook still to set up (next item)
- [ ] ~~Fix and verify the Razorpay test payment.~~ Done. Still to test: failed payment (`failure@razorpay`) changes nothing, and closing the app right after paying still activates via webhook
- [ ] If auth still fails: read the function log line `Razorpay order error ... key_id mode=... id_length=... secret_length=...`. Expected: `mode=test`, id length about 23, secret length about 24. Regenerate the Test keys (the secret is shown only once) and set the secrets again with no spaces
- [ ] Set up the Razorpay webhook in the dashboard (event `payment.captured`) pointing to `https://sdpudgatuhlripwubacb.supabase.co/functions/v1/razorpay-webhook`, with the same text as `RAZORPAY_WEBHOOK_SECRET`
- [ ] Two-step verification on business Gmail, Supabase, Cloudflare, GitHub
- [x] **Two-patient privacy test (5 Dec 2026, Claude)**: RLS audit of every table, view, storage policy and exposed function; live test with the real patient plus a temporary second patient (rolled back, no residue): each saw 0 rows of the other's appointments, orders, prescriptions, records, chats, notifications, payments, profiles and files; anonymous visitors see 0 rows. Re-run this after any RLS change
- [x] Telugu category labels read (9 labels, no spelling errors found, 5 Dec 2026). A native Telugu speaker should still read `src/lib/medicineCategories.js` once (2 minutes) for tone
- [ ] Lawyer review of legal pages **and answers on**: operating personally vs through the LLP (personal liability for a health platform), GST/invoices on plan fees, any commission on doctor visits (medical fee-splitting rules), e-pharmacy rules if medicines are ever paid for in-app
- [ ] **Hide test accounts**: Admin > Launch > "Hide test accounts" (reversible, nothing deleted). **Do this before the first real doctor/patient joins**
- [ ] **Run the 14-day free Tirupati pilot**: onboard 3 doctors + 1 pharmacy in person, approve them from Admin on the phone, watch daily, monthly clean-up from the operations manual
- [ ] **Upgrade Supabase to Pro** (backups, no pausing) **before live Razorpay keys**, and anyway once the pilot grows beyond the first test group. (Claude must remind the owner of this)
- [ ] Switch to **live Razorpay keys** (replace the 3 Supabase secrets, create the live-mode webhook, redeploy), then run the **Rs 1 live check**. HOW (built 5 Dec 2026; the public price 999 is never edited): set two extra Supabase secrets `LIVE_CHECK_USER_ID` = id of test doctor `skafriz26+doctor2@gmail.com` (`d2d40d32-9fda-424c-8927-4fc536b8a198`) and `LIVE_CHECK_RUPEES` = 1, redeploy `razorpay-create-order`, pay Rs 1 as that test doctor, confirm the payment is `paid` + `livemode` true + webhook delivered, then DELETE both extra secrets (`supabase secrets unset LIVE_CHECK_USER_ID LIVE_CHECK_RUPEES`) and redeploy. The override only works for an account flagged `is_test` and only for Rs 1 to 10
- [ ] **Order/booking commissions later** (NOT built): needs the lawyer's answers above. The `payments` table already allows kinds `booking_fee` and `order_fee`; the server must compute the amount; "Pay at clinic/shop" stays an option
- [ ] Backlog: email alerts to the admin for new provider sign-ups; server-side saved OpenStreetMap data per city (map speed in small towns); scripted deletion for doctor/pharmacy accounts; consent timestamp at sign-up; AI chat banner warning not to type identifying details; prescription-photo cleanup policy; optional alerts by SMS/WhatsApp (needs registrations + opt-in)

---

## 5. How to deploy and common commands

```
npm install
npm run icons          # rebuild app icons from public/shield-icon.png (needs sharp)
npm run dev            # local app at http://localhost:5173
npm run build          # must pass before pushing
git add . && git commit -m "message" && git push     # Cloudflare redeploys from GitHub
```

Edge Functions (Supabase CLI, run from the project root):
```
supabase functions deploy razorpay-create-order razorpay-verify razorpay-webhook
supabase secrets set RAZORPAY_KEY_ID=rzp_test_xxx RAZORPAY_KEY_SECRET=xxx RAZORPAY_WEBHOOK_SECRET=xxx
```
Paste secrets with **no spaces, quotes or line breaks**. Secrets live only in Supabase (Edge Functions > Secrets). Cloudflare/`.env` only needs `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` and, when testing payments, `VITE_ONLINE_PAYMENTS=true`. `VITE_RAZORPAY_KEY_ID` is **not used** (the server returns the public key id).

Supabase Auth settings (dashboard): Site URL = live URL; Redirect URLs include `https://meditrustapp.skafriz26.workers.dev/**`.

Plan price: Basic Rs 999/month (yearly = 20% off). The price list exists in **two places that must match**: `src/config/pricing.js` (display) and `supabase/functions/razorpay-create-order/index.ts` (the real charge).

---

## 6. Rules that must never be broken

1. **Prescription photos are never read by AI or OCR.** Only the patient and that one pharmacy can open them.
2. **No secrets** (Razorpay secret, service-role key, Gemini key, PAN/bank details, passwords) in code, the repo, `.env` committed files, or chat messages.
3. Patients are **not charged by MediTrust** during the pilot; they pay the clinic/pharmacy directly. Providers pay plan fees via Razorpay after the 14-day trial.
4. No "view as user"/impersonation for the admin.
5. The app gives **educational information, not diagnosis or prescriptions**. Category browser must never say "take X for Y".
6. Every database change is also saved as a file in `supabase/migrations/`. Run security checks after DB changes.
7. Legal pages must describe what the app **really does today**. When behaviour changes, update the pages and regenerate the PDF.
8. Do not delete the placeholder "Deleted user". Do not recreate `public/_redirects`.
9. The owner must be reminded to **upgrade Supabase to Pro** before live payments / when the pilot scales.

---

## 7. Agent split rule (IMPORTANT)

If the owner uses a VS Code agent (Cline, Gemini CLI, etc.) while Claude's limit is cooling down:

- The VS Code agent may **only edit local project code** (files in this folder) and must **mark `[x]` / add notes in this file** when it finishes a task.
- The VS Code agent must **NOT**: run SQL on Supabase, change RLS/policies, deploy Edge Functions, change Supabase secrets, change Auth settings, touch Cloudflare/Razorpay dashboards, or apply migrations. If a task needs any of that, **write it under "Needs Claude" below** and stop.
- It may *draft* a migration `.sql` file in `supabase/migrations/`, but must label the top of the file `-- NOT APPLIED YET` and list it under "Needs Claude".
- Claude, in a fresh chat, applies/verifies live Supabase changes and deployments, then removes the label.

### Needs Claude (live changes waiting)
- Redeploy `razorpay-create-order` (adds `livemode` flag + double-payment guard): `supabase functions deploy razorpay-create-order`. The DB migration `20261205000000_payment_sync_livemode_plan_details.sql` is already applied.

### Agent handoff log (append one line per change: date, who, what)
- 2026-12-05 Claude: payment sync fix. Cause: the `Payment` entity did not exist in `supabaseClient.js` (empty list => Rs 0, "No payments yet"). Added it; revenue now counts only LIVE-key payments (`payments.livemode`), test money shown separately with TEST badges (Finance, Launch). Subscription status stays `active` (= paid; DB allows only pending/active/cancelled). "Choose Plan" now reuses the open pending request; finalize cancels leftovers. New RPC `my_plan_details`; Select a Plan screen shows green banner + "Active Plan" badge (renewal opens at 5 days left). Admin approve text fixed to 14 days. The admin banner "2 waiting: 2 requests" is patient provider-requests (onboarding_leads), unrelated to payments.
- 2026-12-15 Claude (9): speed, stale-app and prescription fixes; push keys saved. (1) VAPID public key saved in `app_settings` (key `vapid_public_key`); the 3 secrets proved set (function no longer says "not configured"). Push is now live end to end once the app is rebuilt: test with Account > Alerts on this phone > Send a test alert. (2) ROOT CAUSE of slow opens: the whole app was ONE 2.08 MB JavaScript file (dist showed it) downloaded network-first on every open. Now: every page except Welcome and SignIn is `React.lazy` (`pages.config.js`, `App.jsx`); `sw.js` saves fingerprinted `/assets/*` files on the phone and opens them from there, opens a saved start page if the network takes more than 3.5 s, and always has a built-in offline page (the old worker could return nothing, which Chrome shows as "This site can't be reached / ERR_FAILED"); its cache name changes every build; `index.html` shows a white "MediTrust" spinner instantly. (3) Old copies in "recent apps": `vite.config.js` writes `dist/version.json` per build, new `UpdateChecker` (mounted in `App.jsx`) compares it on every return to the app: away more than 10 minutes = quiet reload, otherwise an "Update" bar; a screen file missing after a deploy triggers a reload. Pages that were already open before this deploy do not have this checker, so they need one manual reload. (4) `prescriptionDownload.js`: opens as a real page (Blob address) not about:blank, phone layout (medicine cards instead of a 5-column table), no auto print on touch phones. (5) Legal: Terms 6A (alerts are best effort) and Privacy (what is saved on the phone), date 14 December 2026. NOT solved by code: some Indian networks have had trouble reaching `*.workers.dev` addresses; a custom domain on the Cloudflare Worker is the lasting fix (also needed for email sending and Razorpay).
- 2026-12-14 Claude (8): FREE PHONE PUSH ALERTS built (done, waiting for the owner's 3 steps below). DB (applied, `20261212000000_push_notifications.sql` + `push_worthy_search_path`): `push_subscriptions` (RLS: own rows readable; writes only via `save_push_subscription` / `remove_push_subscription`), `notifications.push_sent_at`, `push_worthy(title)` allow-list, trigger `notifications_push` -> pg_net -> Edge Function `send-push` (deployed by Claude with verify_jwt=false; GET on it runs a self-test: passed, aes128gcm + VAPID header OK), `claim_push` (alert sent once per notification), `get_vapid_public_key()`, `send_test_alert()` (30 s limit). Alert text is fixed and generic (no names/medicines). App: `public/sw.js` (push + click handlers, cache v5), `src/lib/push.js`, `src/components/common/PushAlerts.jsx` (`PushToggle` in Account, `PushPrompt` on the three dashboards, 7-day dismiss), sign-out removes this phone from alerts, Privacy page + legal date (12 Dec 2026) updated, bottom bar labels shortened (Rx, Pharmacy). Which events alert: doctor: new appointment request, trial/plan ending, verified; pharmacy: new medicine request, prices accepted, trial/plan ending, verified; patient: appointment confirmed/declined/cancelled, prices ready, ready for pickup, medicines not available, prescription ready. OWNER STEPS (alerts stay silent until done): (1) `npx web-push generate-vapid-keys`; (2) `supabase secrets set VAPID_PUBLIC_KEY=... VAPID_PRIVATE_KEY=... VAPID_SUBJECT=mailto:medynexsolutions26@gmail.com` (never paste the PRIVATE key in chat); (3) give Claude the PUBLIC key to save with `insert into app_settings (key, value) values ('vapid_public_key', to_jsonb('<public key>'::text)) on conflict (key) do update set value = excluded.value;` (until then the switch is hidden). Then build, push, Account > Alerts on this phone > Send a test alert. If the VAPID keys are ever replaced, everyone must switch alerts off and on again.
- 2026-12-12 Claude (7): dark-mode ROOT CAUSE + 3 fixes. (1) `App.jsx` used `next-themes` with `defaultTheme="system" enableSystem`, so a phone in dark mode got the `dark` class and `color-scheme: dark` on the page: black background, dark bottom nav, dark UA text boxes (my Dec 5 fix made it worse by forcing dark text into them). Now `forcedTheme="light" enableSystem={false} enableColorScheme={false}`; `index.css` has `color-scheme: only light` and text boxes get a zero-weight `:where()` white background; `Logo` has `onColor` (white title on the coloured dashboard header); `manifest.json` background_color is white. (2) Mic: `useSpeechRecognition` already re-asked on every tap (phones only show their question while the state is "ask"; after Block it can never be re-asked by an app); now it exposes `micBlocked` and Chat shows a step-by-step card with "I allowed it, try again" / "Type instead"; clears itself when the permission turns to granted. (3) Recents: new `ResumeLastPage` (remembers the last screen per role for 3 hours, restores it when the app is opened at `/`, forgets it on sign-out). Not built: push/email/WhatsApp alerts when the app is closed (plan in chat: Web Push first for providers, then email; WhatsApp stays click-to-chat for now).
- 2026-12-05 Claude (6): 4 UI fixes from a real tester. (1) Dark mode: `index.html` has `color-scheme: only light`, `index.css` forces dark text on inputs/textareas/selects, shadcn `Input`/`Textarea` are now `bg-white text-gray-900`, chat box has explicit white/dark classes (the app is light-only on purpose). (2) Avatar initials: new `src/lib/initials.js` (`getInitials`), used on Patient, Doctor and Pharmacy dashboards (it used `user.name`, which does not exist, so it always showed U). (3) Sign-in: Welcome has two buttons (Create New Account / Already have an account? Sign In); SignIn has two big tabs and the role picker in BOTH modes; `?mode=signup` supported. Google button (`db.auth.googleEnabled()` reads Supabase's public auth settings, so the button only appears once Google is switched on; patients only, because Google sign-up always makes a patient). Google needs setup by the owner: Google Cloud OAuth client + Supabase Authentication > Sign In / Providers > Google. (4) Tinglish: chat language list has Tinglish (assistant-only style stored in localStorage `meditrust_chat_tinglish`, does not change app language; mic and voice use te-IN); style guide in `chatPipeline.js` (`TINGLISH_STYLE`); non-English replies now get a bigger token limit (512/1024) so Telugu is not cut off. No database or edge-function changes.
- 2026-12-05 Claude (5): pre-launch audit. Privacy/RLS audit passed (see section 4). Findings to keep in mind: (1) a pharmacy can read a patient's prescription photo for as long as the order is not `cancelled`, including after pickup (photo clean-up policy still in backlog); (2) any pharmacy can add medicines to the shared list, so typos appear for everyone (test pharmacy added `Iburophen`; left untouched because it is in that pharmacy's inventory); (3) `Salbutamol Inhaler` and `Montelukast` sit under "Cold, cough & allergy" (they are asthma medicines; consider renaming the category to include breathing). `razorpay-create-order` has the inert LIVE_CHECK override (section 4); redeploy it with the other functions.
- 2026-12-05 Claude (4): bug fixes after phone test. (a) Notifications: `Notifications.jsx` used wording guesses that sent a pharmacy tapping "New medicine request" to the PATIENT page, which the route guard bounced to Home. New `src/lib/notificationRoutes.js` picks the screen by role (saved link first, then type/wording); used by Notifications page and the banner; back arrow goes to the person's own home. (b) Patient receipt: DB had the codes (MT-2055, MT-4045) and the code path reads them, so the likely cause was an older build on the phone. Receipt now sits at the top of the order card, hides the duplicate medicine list, and shows "Getting your pickup code" + one automatic re-check if a code is ever missing. Account page shows "App version: <build time>"; `sw.js` cache bumped to v4. (c) Terms section 5 and Privacy sections 1, 4, 6 now describe the pickup code; `legal.js` lastUpdated = 5 December 2026. Legal PDFs kept outside the project must be regenerated.
- 2026-12-05 Claude (3): reservation receipt flow. Migration `20261205020000_reservation_pickup_code_receipt.sql` (applied): `reservations.pickup_code` + `accepted_at`, `gen_pickup_code`, `respond_to_quote` now makes the code, `v_reservations` has 3 new columns (pickup_code, accepted_at, pharmacy_phone). New `src/components/common/ReservationReceipt.jsx`; `PatientReservations` shows open orders first; `PharmacyOrders` tabs are now New requests / Pack & pickup (accepted, preparing, ready) / Completed. Search: new `src/lib/providerSearch.js` used by FindDoctors, Pharmacies, ProviderMap, DirectoryListings; `osm.js` serves a saved list instantly then refreshes it. Not built: server-side saved OpenStreetMap data per city (still in backlog).
- 2026-12-05 Claude (2): webhook proven in logs (both test payments were activated by the webhook; the doctor's payment had no verify call). Fixed `payments.js`: a failed attempt no longer ends the checkout (Razorpay lets people retry in the same window); after a closed window the plan screen re-checks for 40s. iPhone install banner now says "open in Safari" + Copy link. Free trial spots: first 5 doctors + 3 pharmacies (real accounts only; `app_settings` trial_cap_doctors / trial_cap_pharmacies); later approved providers get a "choose a plan" notification and stay hidden until they pay. Daily pg_cron job `plan-reminders` sends in-app reminders (3 days before the end, and after it ends). Admin > Launch has a "Free trial spots" card with WhatsApp buttons. NOT built on purpose: in-app medicine payments and commission (needs lawyer + Razorpay Route; see section 6).
- 2026-12-04 Claude: operator changed to individual; LLP wording removed from legal pages/PDFs; Razorpay secret cleaning added to functions; subscription_requests policies fixed.

---

## 8. How to start the fresh Claude chat

Paste this as your first message, and attach nothing else (Claude should read this file with its file tools):

> "Read `MEDITRUST_MASTER_CONTEXT.md` in my MediTrust project folder first. Follow its rules. I am Shaik Afriz, a beginner: explain steps simply, push back honestly if an idea is risky, and keep answers short. My next task is: ..."

Claude also has access (in that chat) to Supabase and the project folder through its connectors; it should check the live database before assuming anything, and save any DB change into `supabase/migrations/`.

---

## 9. If Claude stops in the middle of a task (usage limit)

A stop can leave half-finished work. Protect yourself:

1. **Before every task:** `git add . && git commit -m "before: <task name>"`. Undo a bad half-done task with `git restore .` (and `git clean -fd` for new files). Nothing is lost.
2. **Never push half-finished work.** Cloudflare deploys whatever you push. Push only after `npm run build` passes and you tested the screen on your phone.
3. **Database changes are all-or-nothing** (each migration is one step), but the app code may not have caught up. If the last Claude message mentions a migration or a Supabase change that is not in the handoff log below, tell the next Claude chat first.
4. **Start of a big task:** Claude writes one line here: `IN PROGRESS <date>: <task>, files: ...`. When done it changes it to a normal handoff line. If you see an IN PROGRESS line with no finish line, the task is unfinished.
5. **Resume prompt for a new chat:** "Read MEDITRUST_MASTER_CONTEXT.md. Run `git status` and check the IN PROGRESS line. Finish that task, run the syntax check, and update the handoff log."
6. **While Claude is cooling down**, a VS Code agent may only edit local code (section 7). It must not touch Supabase, secrets, Auth settings or deployments.
7. **Safe order for any task that touches both code and database:** database change first (small, additive), then code, then build, then push. Never the other way round.

### IN PROGRESS
(none)
