# Record of Processing Activities — GDPR Article 30

**Controller:** Limecore Studio (sole trader), Helsinki, Finland
**Contact:** l1m3core@gmail.com
**Last reviewed:** 13 September 2026
**Covers:** Nexus Command Center, LimeLog, StudyDesk — one controller, one
account system, one database.

> **Internal document.** Article 30 requires this to exist and to be made
> available to the supervisory authority on request. It does not require
> publication, and the security section below is a reason not to publish it. The
> public-facing description of the same processing is
> [limecore.dev/privacy](https://limecore.dev/privacy).
>
> **Why it exists at all:** the under-250-employee exemption in Art. 30(5) falls
> away when processing is not occasional. Continuous background sync across
> three apps is not occasional, so the exemption does not apply.

---

## 1. Purposes of processing

| # | Purpose | Lawful basis |
|---|---|---|
| P1 | Provide the apps — store and sync a user's finances, training, coursework, tasks and habits across their devices | Art. 6(1)(b), performance of a contract |
| P2 | Authenticate users and keep sessions alive | Art. 6(1)(b) |
| P3 | Optional AI features — the study debrief, the workout debrief, and NCC's weekly summary | Art. 6(1)(a), consent, given by the Settings switch and withdrawn by turning it off |
| P4 | Sharing a budget category or task with another user, when the user initiates it | Art. 6(1)(b) |
| P5 | Security and abuse prevention — share-invite rate limiting, change auditing on two NCC tables | Art. 6(1)(f), legitimate interest |

No processing for advertising, profiling, automated decision-making, or
analytics. **No analytics SDK is present in any of the three apps** — verified,
not assumed.

## 2. Categories of data subjects

Individual users of the three apps. **172 accounts** as of 29 July 2026, first
signup 11 May 2026.

StudyDesk is a study planner, so a meaningful share of its users are at school.
The minimum age to create an account is 16, or the local minimum where lower
(13 in some member states); the limit is stated at signup in all three apps and
in the policy. Guest mode requires no account and keeps everything on-device,
which is the route offered to anyone below the age.

## 3. Categories of personal data

Held in 27 tables. No special-category data under Art. 9 is *sought*; see the
note on body metrics below.

| App | Categories |
|---|---|
| **All** | Email address. Name and profile picture if the user signs in with Google. Preferences (language, units). |
| **Nexus Command Center** | Budget categories and limits, transactions, manual assets and account balances, investment holdings, purchase lots, sales, cash entries, watchlist symbols, savings goals, tasks and due dates, habits and daily completions, a daily 1–5 work self-rating with an optional note, share grants. |
| **LimeLog** | Programs and phases, sessions, every set with weight/reps/effort, personal records, session notes, bodyweight and body measurements, vertical-jump entries, AI debrief fields when enabled. Progress photos are **device-only** and never reach the database. |
| **StudyDesk** | Courses, grades with weight/date/note, study sessions with duration/focus/note, AI debrief fields when enabled. |

**Body metrics.** Bodyweight and measurements are not health data in the Art. 9
sense — they are self-recorded fitness numbers, not data concerning health
processed to infer a health condition. They are treated more carefully anyway:
recorded only if the user chooses, never used for anything but showing that user
their own trend, and never shared.

**Financial figures** are entered by the user. There is no bank connection and
no access to banking credentials — no such feature exists.

**IP addresses.** Added 2026-09-15. Not in the table above because they are not
stored in any of the 27 tables, but they are personal data and they are
processed: Supabase and Vercel both see the originating IP of every request and
hold it in access logs, and so does every market-data provider a request is
forwarded to. Omitting them made §5's "nothing in §3 goes to Vercel" read as a
stronger claim than the facts support. Nothing in the apps reads, stores or
acts on an IP address.

## 4. Categories of recipients

| Recipient | Role | What it receives |
|---|---|---|
| **Supabase** | Processor | Everything in §3. Database and Auth. |
| **Google (OAuth)** | Processor / independent controller for its own account | Only on "Continue with Google" — returns email, name, picture. 138 of 172 accounts (80%) use this route. |
| **Google (Gemini)** | Processor, with a caveat — see §5 | Only when the user switches AI on. The debriefs send the note the user typed; NCC's summary sends five 0–100 scores and on-screen headlines, no raw records. |
| **Vercel** (NCC browser version only) | Processor | Hosts the browser build and proxies its market-data requests. Sees the request path, the ticker or currency pair, and the visitor's IP address. A user's own Finnhub API key transits it in a request header when one is set — not in the URL, and not logged by us. No account, name, holdings or amounts. The Android apps do not touch it. |
| **Market data providers** (NCC only) | Not processors of personal data | CoinGecko, Yahoo Finance, Finnhub, open.er-api.com, the ECB, the US Federal Reserve, NYSE, CNN's market-indicator feed. Each request carries a ticker symbol or currency pair — plus, unavoidably, the originating IP address. No account, name, holdings or amounts. |

No data is sold or shared for any other purpose.

## 5. Transfers to third countries

**Supabase** hosts in Stockholm, Sweden. No transfer.

**Vercel** is a US company. The browser build and its market-data proxy run on
its edge network, so requests from web visitors — and any BYO Finnhub key
travelling in one — may be handled outside the EEA.

> **Transfer mechanism, recorded 2026-09-15.** Vercel's Data Processing
> Addendum incorporates the **2021 EU Standard Contractual Clauses** (European
> Commission decision 2021/914), **Module Two (controller to processor)**, with
> the **UK International Data Transfer Addendum** incorporated by reference for
> UK transfers. Both parties are deemed to have signed them on entering the
> Vercel agreement — **no separate signature is required**, which is why this
> needed recording rather than negotiating. Source: Vercel's published DPA at
> `vercel.com/legal/dpa`.
>
> **Verify before relying on this.** It was established from Vercel's published
> terms, not from a countersigned copy in our possession. Confirm the DPA is in
> force for this specific account and keep a dated copy of the version relied
> on — an SCC basis whose text you cannot produce is not much of a basis.

No database content reaches Vercel: the database is Supabase, and the proxy
stores nothing. What Vercel does see is request metadata — the path, the ticker
or currency pair, the visitor's IP, and a BYO Finnhub key in a request header
when one is set. A ticker plus an IP is not nothing: repeated across a session
it describes what a person is watching.

> **Minimisation is a better lever than paperwork, and it is not yet pulled.**
> SCCs make a transfer lawful; they do not make it smaller. Three options, best
> first:
>
> 1. **Stop proxying Finnhub.** The native apps already call it directly — the
>    Capacitor WebView bypasses CORS — so the key never leaves the device. Only
>    the browser build proxies, and only because of CORS. **If Finnhub returns
>    `Access-Control-Allow-Origin` for browser requests, the `/fh/*` rewrite can
>    be deleted and the user's own API key stops transiting a machine we rent at
>    all.** That eliminates the transfer instead of legitimising it, and it is
>    the single biggest improvement available here. One request answers it; it
>    could not be run from the authoring session, whose egress proxy blocks the
>    host.
> 2. **Pin the function region to the EEA.** Vercel's Hobby plan now allows one
>    chosen region for *serverless* functions (`arn1`, Stockholm, would match
>    Supabase). This does **not** help today: `/api/cg` is declared
>    `runtime: 'edge'`, edge functions run globally and ignore the setting, and
>    the plain rewrites are served wherever the request lands. It only becomes
>    real once the function moves to the Node runtime — a change that should be
>    made and tested deliberately, not folded into a documentation edit.
> 3. **Drop market data from the browser build** and let the web edition be
>    study/tasks/habits only. Cleanest privacy answer, largest product cost.

**Google (Gemini)** may process outside the EEA, under the Standard Contractual
Clauses Google offers for international transfers.

> ⚠️ **Known and accepted:** the apps use Gemini's **free tier**, on which Google
> may use submitted content to improve its products, including training future
> models. That makes Google's role here closer to a controller than a processor
> for that content. The decision to stay on the free tier until the apps earn
> revenue was taken deliberately on 29 July 2026, and it is **disclosed to users
> in three places** — the short version at the top of the privacy policy, a
> dedicated box in its AI section, and a line directly under the Settings switch
> in each app. Moving to the paid tier excludes this use contractually and is
> the intended fix. Tracked as **O-7**.

**Market data providers** are outside the EEA in several cases and receive an IP
address with each request. No user-identifying data accompanies it.

## 6. Retention

| Data | Retention |
|---|---|
| Everything in §3 | Until the user deletes it. Accounts are never expired and old data is never quietly removed. |
| Deleted items | Marked deleted and hidden immediately; the marker is retained so the deletion propagates to the user's other devices, then **hard-deleted 90 days later** by the `purge-soft-deleted` pg_cron job (weekly, Sun 03:15 UTC). Removed sooner if the account is deleted. |
| On account deletion | Erased immediately and irreversibly across all three apps, by `ON DELETE CASCADE` from `auth.users`. No recovery window. |
| `audit_log` | Now cascades on account deletion, and a `BEFORE DELETE` trigger also removes rows attributable through the JSONB payload. Applied 29 July 2026 — before that, deletion nulled one of two pointers and the content survived. |
| Infrastructure backups | Roll off within 8 weeks. |

**Closed 29 July 2026 (L-7).** `public.purge_soft_deleted()` runs weekly and
hard-deletes tombstones older than 90 days. The window is 90 rather than 30
because the tombstone *is* the deletion signal: remove it before a second device
syncs and that device pushes the item back. Each parent delete is guarded by a
`NOT EXISTS` over its live children, because `grades.subject_id` cascades from
`subjects` and three further FKs set null — without the guard, one half-synced
device could have cost a user live coursework. `archived_at` is never touched;
archiving is "keep but hide", not a deletion. The privacy policy now states the
90-day window, which it could not honestly do before.

## 7. Technical and organisational measures

- **Row-level security on all 27 tables**, enforced by the database rather than
  application code, so an application bug cannot expose one user's rows to
  another.
- **Authentication** via Supabase Auth. Passwords are never seen or stored by
  the application.
- **The service-role key never reaches a client bundle.** The only operation
  needing it — account deletion — runs in the `delete-account` Edge Function,
  which takes the user id from the caller's own verified JWT and has no
  parameter naming a user, so it cannot be aimed at another account.
- **The Gemini API key is server-side only**, held as a secret on the
  `ai-generate` Edge Function. That function is JWT-gated and rate-limited
  per-user and globally. It does not log prompts.
- **HTTPS throughout.**
- **Secret scanning** — a pre-commit hook plus a CI backstop in all three repos,
  so a leak is caught even from a clone that never installed the hook.
- **Device-level lock** in NCC: PIN with biometric unlock and a configurable
  auto-lock interval.
- **Open source.** All three apps are MIT-licensed with public source, so the
  claims above are checkable rather than merely asserted.

### Outstanding items affecting this section

Re-checked 2026-09-13. Four of the six items previously listed here had been
closed on 2026-08-01 and were never struck off, so this section was describing
a weaker posture than the one actually in place — in a document whose whole
job is to describe the posture accurately. Closures are kept in the table with
their evidence rather than deleted: a compliance record that quietly loses
rows is not more trustworthy than one that shows its working.

| Ref | Item | Status |
|---|---|---|
| O-5 | Free-plan backups: 7-day retention, no point-in-time recovery. Weekly `pg_dump` script written and preflight-verified | 🟠 **Open.** Needs the `ops/.db-url` credential file — owner action, a real DB password, never generated or requested by an agent |
| O-6 | Leaked-password protection disabled | 🟠 **Open, plan-gated.** Requires Supabase Pro; owner confirmed 2026-09-15 they are not on it. Re-verified live 2026-09-15: still the *only* finding the security advisor reports on the whole project. ⚠️ **Id collision:** the suite registry (`limecore/Nexus_Version_Status.md`) tracks this same item as `PRE-3`, and uses `O-6` for nothing and `O-7` for a different thing entirely (the weekly purge job, where this document's `O-7` is the Gemini free tier). The two documents share an id namespace without sharing a numbering. Until that is reconciled, cite ids **with the document they come from**. |
| ~~O-8~~ | Vercel is a processor for the browser version (hosting + market-data proxy). DPA/SCC position not recorded — see §5 | ✅ **Closed 2026-09-15 as to the record.** The transfer basis is now stated in §5: Vercel's DPA incorporates the 2021 SCCs (2021/914) Module Two plus the UK IDTA, deemed signed on entering the agreement with no separate signature — so the basis already existed and the gap was that nobody had written it down. **Two follow-ons deliberately left open rather than folded in:** confirm the DPA is in force for this account and keep a dated copy of the text relied on; and take one of the three minimisation options in §5, the best of which (deleting the `/fh/*` rewrite if Finnhub sends CORS headers) removes a transfer instead of legitimising it. |
| O-9 | **Vercel's Hobby plan is for non-commercial use.** The suite carries a Ko-fi link and a `supporter_entitlements` table, and the browser build is served from Hobby. Whether donations plus supporter tiers make this "commercial" under Vercel's terms has never been checked. | 🟠 **Open, raised 2026-09-15.** Not a data-protection issue — a terms-of-service one, recorded here because the consequence lands in the same place: a Hobby account suspended for commercial use takes the browser build and its proxy down with it. Owner to read Vercel's fair-use terms against the actual monetisation and either confirm it is within them or move the project to a paid plan. |
| ~~O-3~~ | Custom SMTP not configured | ✅ Closed 2026-08-01, confirmed with the owner (`docs/OPEN_ITEMS.md`) |
| ~~O-4~~ | Supabase DPA not accepted — Art. 28 needs a written processor agreement | ✅ Closed 2026-08-01, confirmed with the owner (`docs/OPEN_ITEMS.md`) |
| ~~C-1~~ | Release keystore backup off-machine unverified | ✅ Closed 2026-08-01, confirmed with the owner (`docs/OPEN_ITEMS.md`) |
| ~~C-2~~ | Supabase Site URL and redirect allowlist unreviewed | ✅ Closed 2026-08-01, confirmed with the owner (`docs/OPEN_ITEMS.md`) |

> **On where this document lives.** It says above that it does not require
> publication. It is **not** on the website — GitHub Pages serves the
> `gh-pages` branch, which carries only `index.html` and `legal/`, so nothing
> here has ever been reachable from limecore.dev. It *is* in a public
> repository, and readable by anyone browsing the source. That is a deliberate
> consequence of the open-source posture in the list above, not an accident,
> but it does mean this section is a public statement and should be kept true
> — which is why the stale rows above were corrected rather than left.

## 8. Breach procedure

A personal-data breach is notifiable to the Finnish Data Protection Ombudsman
(*Tietosuojavaltuutetun toimisto*) within 72 hours of becoming aware, and to
affected users directly where the law requires it. Contact:
[tietosuoja.fi](https://tietosuoja.fi/en/home).

## 9. Data subject rights

Access, rectification, erasure, restriction, objection and portability. Two are
buttons in all three apps rather than requests, so they need no response time:

- **Export my data** — full JSON, works signed in or as a guest.
- **Delete my account** — erases the account and all its data across all three
  apps, immediately.

Everything else goes to l1m3core@gmail.com, answered within one calendar month.

---

## Revision history

| Date | Change |
|---|---|
| 2026-10-06 | The privacy-policy link above now points to `limecore.dev/privacy`, the only live copy since 2026-10-04 (limecore#32). The stale copy this file used to link, `docs/legal/privacy.html`, is deleted along with `docs/legal/terms.html` and `docs/index.html` (NCC#109). |
| 2026-09-15 | **Recorded Vercel's transfer basis, closing `O-8`.** Its DPA incorporates the 2021 SCCs (2021/914) Module Two and the UK IDTA, deemed signed on entering the agreement — the basis existed, nobody had written it down. Also: added **IP addresses** to §3, which had omitted them entirely and so let §5 claim more than the facts support; set out three minimisation options in §5 and named the best one (delete the `/fh/*` rewrite if Finnhub sends CORS headers, so a user's own API key stops transiting our infrastructure at all); raised **`O-9`** on Vercel's Hobby plan being non-commercial-use while the suite carries a Ko-fi link and supporter tiers; and flagged that this document and the suite registry share an id namespace without sharing a numbering (`O-6`/`PRE-3`, and two different `O-7`s). |
| 2026-09-13 | Corrected §7's outstanding-items table: `O-3`, `O-4`, `C-1` and `C-2` were closed on 2026-08-01 and never struck off, so the document overstated the open exposure for six weeks. `O-6` re-verified against the live security advisor (still the only finding on the project). Also recorded that this file is not served by GitHub Pages — `gh-pages` carries only `index.html` and `legal/` — which had been assumed rather than checked. |
| 2026-09-13 | Added **Vercel** as a processor for the browser version of NCC — hosting and the market-data proxy — with the transfer question logged as `O-8`. It had been live since 2026-08-14 and was missing from §4 and §5 entirely. Corrects the `PRIV-1` premise on the way past: the Finnhub key travels in an `X-Finnhub-Token` HEADER, not a `?token=` query parameter, so it is not in the request path an access log records. The transit through infrastructure we rent is real and is now disclosed; the key-in-the-URL part was not. |
| 2026-07-29 | First version. Written against the live schema and console rather than from memory: table list and RLS state read from `pg_class`, account figures from `auth.users`, processor list from the actual outbound hosts in the source. |
