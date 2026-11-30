# Metric Definitions & Confidence

- **Date:** 2026-07-28
- **Status:** DEFINITIONS READY — **no numbers computed yet** (Phase 2 blocked on Supabase read-only access).
- **Rule:** No number is published until it is produced by the read-only SQL in
  `scripts/metrics/` and reviewed. Estimates are never presented as facts.

## Why there is no "user count" here yet

The execution spec marks `estimated_registered_users` as
`UNVERIFIED_UNTIL_REPRODUCIBLE_QUERY`. Any figure (e.g. "30–40", "54") is an
estimate until `new_project_metrics.sql` (and `old_project_metrics.sql`) are run
and merged. This document defines *how* each number is computed so the result is
reproducible and defensible.

## Sources

| Concept | Source | Notes |
| --- | --- | --- |
| Registered users | `auth.users` | Canonical. 1 row per account. |
| Profile | `public.profiles` | 1 per user; not used for the headline count. |
| Activity | `public.todos` + `public.moments` | `user_id`, `created_at`, `date`. |
| Local day | `date` column | The app's own local calendar day (avoids timezone drift). |
| Focus | `todos.timer_seconds` | Sum for minutes; count > 0 for sessions. |

## Definitions

- **registered_users** — `count(*)` of `auth.users`, minus excluded accounts
  (maintainer, admin, test, duplicates). Exclusion list lives in the SQL.
- **active_users_30d** — distinct `user_id` with a `todos` or `moments` row whose
  `created_at` is within the last 30 days.
- **returning_users** — users with activity on **≥ 2 distinct local dates**
  (`count(distinct date) >= 2`).
- **signed_in_30d** — `auth.users.last_sign_in_at` within 30 days (auth-side
  cross-check for active_users_30d).
- **tasks_created / tasks_completed / moments_captured / focus_sessions /
  focus_minutes / note_items / calendar_events_synced** — straightforward
  aggregate counts over the excluded-adjusted user set.

## Old + New project merge (avoid double counting)

Two Supabase projects were used (an older one was outgrown). To merge:

1. Run the SQL on **each** project separately.
2. **Registered users are NOT additive** if the same person exists in both.
   Use the optional salted-`email_hash` list (same salt on both projects) to
   count the **union** of distinct identities, not the sum.
3. Define the **account-switch boundary date** (`supabase_account_switch_date`,
   currently UNKNOWN). Activity before the boundary counts to the old project;
   after, to the new. Event-count metrics (tasks, moments, focus) can be summed
   across the boundary since events are distinct; **user** metrics must be deduped.
4. Report confidence and any missing-data gaps (e.g. old project partially
   pruned, retention limits).

## Confidence labeling (required on every published number)

Each figure must ship with:
- The exact query + project(s) it came from.
- Whether it is a **union** (users) or **sum** (events).
- Known gaps (deleted data, unknown boundary, excluded-account assumptions).

## What NOT to output

Names, emails, task/note text, photos, coordinates, calendar contents — never.
Only the aggregate columns returned by the scripts.

## Activation and retention (added 2026-10)

Computed by `scripts/metrics/activation_metrics.sql` (read-only, aggregate-only).

- **Counted activity rows** — `todos` rows whose `date` is a real day (excludes
  the sentinel dates `'_step_'` and `'_due_%'`, which are steps and deadlines,
  not plan items) plus all `moments` rows.
- **activated_72h** — a user who, within 72 hours of `auth.users.created_at`,
  created **≥ 1 plan item** (counted todo) **and ≥ 1 moment**. Reported twice:
  - *incl. focus sessions* — any moment counts. Finishing a focus timer
    auto-logs a moment tagged `focus-session`, so this is the generous variant.
  - *manual only* — excludes moments tagged `focus-session`; the stricter
    "user captured something themselves" variant.
  Only users whose 72-hour window has fully elapsed are in the denominator.
- **returned_d1_7** — a user with any counted activity on a later day than
  their signup day and within 7 days of signup (UTC days; state the timezone
  caveat when publishing). Only users signed up ≥ 7 days ago are in the
  denominator.

### Known issue in `returning_users`

`new_project_metrics.sql` counts `count(distinct date)` over all todos, so the
sentinel dates `'_step_'` / `'_due_…'` inflate active days. Prefer the
definitions above until that query is fixed.

## Product analytics events

Client events are stored in the project's own Supabase table `public.app_events`
(see "Where events land" below) and, optionally, sent to GA4 / Amplitude when
`VITE_GA_MEASUREMENT_ID` / `VITE_AMPLITUDE_API_KEY` are set. They never include task, note or moment text,
emails, or coordinates. The shared public-demo user is never identified, and
core-loop events are not sent from demo mode.

| Event | Fired when | Properties |
| --- | --- | --- |
| `landing_page_view` | Landing / public demo viewed | `page`, `mode` |
| `landing_cta_clicked` | Landing or demo CTA clicked | `cta`, `page`, `label` |
| `sign_up_clicked` | Email sign-up submitted, or Google button clicked | `method`, `page`, `auth_mode` (Google), `first_*` |
| `account_created` | Account's first sign-in (server timestamps within 10 min) | `method`, `first_*` |
| `first_action` | First todo / moment on this device (legacy, unchanged) | `action_type` |
| `todo_created` | Any task created | `has_plan_time`, `is_recurring` |
| `moment_created` | Any moment created | `has_photo`, `has_location`, `source` (`manual` / `focus_session`) |
| `timer_started` | A timer is started from a click | `source` (`focus`, `reset`, `add_and_start`, `step`, `moment`, `calendar_event`) |
| `timer_completed` | A focus session ends (not on cancel) | `source` (`complete`, `save_continue`, `auto_stop_forgotten`, `auto_stop_long_break`), `minutes` (`<5`, `5-25`, `25-60`, `60+`) |
| `plan_scheduled` | A task gets a planned time (timeline drop, accepted suggestion, time edit, or created with a plan time); source not distinguished | none |
| `recap_viewed` | Today recap is on screen (once per user per local day, per device) | none |
| `core_loop_completed` | Same local day has a planned task, a finished timer session, and a manual moment or recap view (once per user per day, per device) | none |
| `client_error` | Uncaught error, unhandled promise rejection or React error boundary catch (max 5 per page load, never the same message twice in a row; not sent in demo) | `kind` (`error`, `unhandledrejection`, `boundary`), `message` (scrubbed, max 200 chars), `source` (script basename:line:col), `route` (pathname only), `boundary` (label) |
| `day_returned` | Signed-in user opens the app on a new local day (per device) | `days_since_last` |
| `auth_page_viewed` | `/auth` shown, or its sign-in/sign-up mode switched | `auth_mode`, `first_*` |
| `first_run_guide_shown` | First-run checklist visible to a new account (once per user per device) | `steps_done` |
| `first_run_step_completed` | A first-run step is first seen done (once per step) | `step` (`task` / `timer` / `moment`), `required` |
| `first_run_guide_dismissed` | User closes the first-run checklist | `steps_done` |
| `activation_reached` | Plan item + moment both exist inside the 72h window (once per user per device; SQL remains canonical) | `hours_since_signup` |

`client_error` messages have quoted text, non-ASCII text, emails, URL query strings / fragments and digit runs of 6+ replaced before sending, so an error that echoes user content cannot forward it.

`first_*` = first-touch attribution captured once per browser:
`first_utm_source`, `first_utm_medium`, `first_utm_campaign`, `first_ref`,
`first_landing_path` (pathname only), `first_referrer_host` (host only,
cross-origin only). SQL over `created_at` stays the source of truth for
activation and retention; events explain *where* people drop off.

## Where events land: `public.app_events`

Columns: `id`, `created_at`, `user_id` (null for pre-login visitors), `event`,
`props` (jsonb, max 2 KB), `path` (pathname only), `session_id` (random per
browser tab session). The app can only INSERT (batched every 5 s / 10 events and
on page hide); there are no select/update/delete policies, so read it from the
Supabase SQL editor or with the service role. Not written in the public demo,
in tests, or when `VITE_SUPABASE_URL` is the example host. Delivery is
best-effort: events can be lost to ad blockers, offline tabs or an abrupt close,
so treat counts as lower bounds and keep `todos` / `moments` SQL canonical.

```sql
-- Daily core_loop_completed (distinct users)
select date_trunc('day', created_at)::date as day, count(distinct user_id) as users
from public.app_events
where event = 'core_loop_completed' and user_id is not null
group by 1 order by 1 desc;

-- timer_completed by source, last 30 days
select props->>'source' as source, count(*) as sessions
from public.app_events
where event = 'timer_completed' and created_at > now() - interval '30 days'
group by 1 order by 2 desc;

-- Top client_error messages, last 7 days
select props->>'message' as message, props->>'source' as source, count(*) as n
from public.app_events
where event = 'client_error' and created_at > now() - interval '7 days'
group by 1, 2 order by n desc limit 20;

-- Signup funnel by session (landing -> sign-up click -> account)
select count(distinct session_id) filter (where event = 'landing_page_view') as landed,
       count(distinct session_id) filter (where event = 'sign_up_clicked') as clicked,
       count(distinct session_id) filter (where event = 'account_created') as created
from public.app_events
where created_at > now() - interval '7 days';
```

## Related

- [Prioritized backlog](../product/prioritization.md)
- [Growth plan](../growth/growth-plan.md)
