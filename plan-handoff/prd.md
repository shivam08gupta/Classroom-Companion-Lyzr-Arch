I’ll turn the confirmed scope into the full implementation plan, grounding persistence, uploads, and validated AI outputs in the platform’s supported patterns.I’m selecting the visual system now, then I’ll present the role flows, schema, agent boundary, Telegram setup, and core-screen mockup as one build-ready specification.

# Classroom Companion

## 1. Overview

Classroom Companion is a mobile-first EdTech application for Greenfield Public School, Hyderabad. Its canonical product surface is a Telegram Mini App optimized for smartphone viewports from 360–430px, with responsive tablet and desktop layouts as secondary adaptations. It gives coordinators, teachers, and students secure role-specific workspaces for assigning homework, tracking progress, identifying attention needs, submitting work, reviewing submissions, and sending feedback.

The application uses managed PostgreSQL and managed email/password authentication. Authentication identities, user profiles, school memberships, class memberships, and business records remain separate. A user may hold multiple roles and belong to multiple classes.

All authorization, status transitions, attention classification, deadline calculations, reminder eligibility, Telegram identity verification, and idempotency checks run on the backend. Client-supplied roles, user IDs, usernames, assignment states, and attention categories are never trusted.

The pilot operates in `Asia/Kolkata`. Student notifications are held during quiet hours from 9:00 PM through 7:00 AM and delivered afterward.

### Success criteria

- Teachers can publish an assignment to one or more authorized classes.
- Publishing creates one immutable-target `student_assignments` record per selected student.
- Students can acknowledge, report progress, report a blocker, and submit text plus file attachments.
- Teachers can review submissions, request revisions, complete work, and provide feedback.
- Attention categories are calculated deterministically from persisted state and timestamps, with Red taking priority over all inactivity and due-soon classifications.
- Coordinators can compare class health without gaining teacher-only mutation permissions.
- Telegram updates, reminders, and submission actions are idempotent and auditable.
- Acknowledgement, due-soon, inactivity, and overdue reminders follow their defined schedules, respect quiet hours, exclude blocked students from generic reminders, and cannot overlap or duplicate an equivalent notification.
- Every student action requires a verified authenticated identity, including on shared family devices and through Telegram.
- Every read and write is authorized server-side; supported PostgreSQL deployments also enforce Row-Level Security as defense in depth.
- Every Teacher, Student, and Coordinator journey is fully usable at 360px without horizontal scrolling, clipped controls, or reliance on hover.
- Assignment creation, attention review, uploads, feedback, and role switching remain usable with the mobile keyboard open and inside Telegram safe-area constraints.
- AI failures never block the underlying deterministic workflow.

## 2. User Stories

### Coordinator

- As a coordinator, I can see school-wide counts for active classes, assignments, overdue work, blockers, and review-pending submissions.
- I can compare classes 8A and 8B using acknowledgement, progress, submission, completion, and attention rates.
- I can open a class health view and inspect affected students and assignments.
- I cannot edit student work or provide teacher feedback unless I separately hold a teacher membership.

### Teacher

- As a teacher, I can switch among classes in which I have an active teacher membership.
- I can create a draft manually or ask AI to interpret a natural-language assignment description.
- I must confirm ambiguous dates or times before publishing.
- I can edit drafts, publish assignments, cancel active assignments, and close completed work.
- I can inspect the Student Attention Board and filter by class, assignment, category, or review state.
- I can trigger a reminder for eligible students without bypassing quiet hours.
- I can review text and file submissions, provide feedback, request revisions, or mark work complete.
- I can request a concise AI-generated activity summary based only on server-authorized data.

### Student

- As a student, I can see my pending, active, and completed assignments.
- I can acknowledge an assignment, report progress, declare that I am blocked, and add a progress note.
- I can submit a written response and one or more supported file attachments.
- I can view feedback and resubmit when revision is required.
- I can only read or modify my own student-assignment and submission records.

## 3.a. Agent Architecture

| Agent Type | Agent Name | Description | Tools/Data Sources | Trigger | Provider | Model | Temperature | Top_p |
|---|---|---|---|---|---|---|---:|---:|
| Single | Classroom Language Assistant | Interprets assignment text, interprets student progress/blocker notes, summarizes authorized teacher activity, and drafts reminder wording. It returns strict JSON and never reads or writes application records directly. | Server-supplied, permission-filtered context only; no direct database or Telegram access | Explicit backend request from assignment, progress, summary, or reminder services | OpenAI | gpt-5.4-mini | 0.2 | 0.9 |

### Agent safeguards

- Separate strict JSON schemas are used for assignment interpretation, progress interpretation, activity summaries, and reminder wording.
- Every AI response is parsed and validated server-side before use.
- Assignment interpretation returns normalized title, instructions, due-date candidate, timezone, confidence, assumptions, and ambiguity flags.
- Ambiguous or missing dates cannot advance a draft to Published until a teacher explicitly confirms them.
- Student interpretation may suggest a progress percentage or blocker category but cannot change status directly.
- Reminder output is treated only as wording; recipient eligibility, quiet hours, deduplication, and delivery are determined by backend rules.
- Invalid, timed-out, or unavailable AI responses fall back to manual entry or deterministic template wording.
- Prompts receive the minimum authorized context and exclude secrets, credentials, and unrelated student records.

## 3.c. Domain Rules and Status Machines

### Assignment lifecycle

- `Draft → Published`
- `Draft → Cancelled`
- `Published → Cancelled`
- `Published → Closed`
- `Closed` and `Cancelled` are terminal.
- Published assignments may be edited only for permitted fields. Deadline changes create activity events and trigger attention/reminder recalculation.
- Cancelling an assignment transitions all non-terminal student assignments to `Cancelled` while preserving submissions and history.

### Student assignment lifecycle

- `Assigned → Acknowledged`
- `Acknowledged → In Progress`
- `Assigned | Acknowledged | In Progress → Blocked`
- `Blocked → In Progress`
- `Assigned | Acknowledged | In Progress | Blocked | Needs Revision → Submitted`
- `Submitted → Needs Revision | Completed`
- `Needs Revision → In Progress | Submitted`
- Any non-terminal state may become `Cancelled` when its parent assignment is cancelled.
- Every transition is validated by a centralized backend transition service and recorded in `activity_events`.
- Overdue is a computed condition, not a persisted status.

### Deterministic Student Attention Board

Rules are evaluated server-side using `Asia/Kolkata`, with the first matching priority applied:

1. **Review Pending:** `Submitted` and awaiting teacher disposition. Displayed separately from attention colors.
2. **Green:** `Completed`, or submitted work shown in the separate Review Pending group.
3. **Red:** Explicitly `Blocked`, or deadline has passed and status is not `Submitted`, `Completed`, or `Cancelled`. Red takes priority over Orange, Yellow, and Neutral Monitoring.
4. **Orange:** Deadline is within 24 hours and status remains `Assigned`.
5. **Yellow:** Status is `Acknowledged` or `In Progress` and no student progress activity has occurred for at least 24 hours.
6. **Neutral Monitoring:** The student does not meet any threshold above.

The API returns both the category and an explainable reason such as “Due 6 hours ago” or “Acknowledged 27 hours ago; no progress update.”

## 3.d. Telegram Bot and Mini App Architecture

- Telegram webhook endpoint accepts updates over HTTPS.
- Each update is inserted into `processed_updates` using the unique Telegram update ID before business processing.
- Duplicate update IDs return success without replaying side effects.
- Commands and callback actions resolve identity only through a verified `telegram_accounts` link; usernames and display names are informational and are never used to identify a student.
- Mini App `initData` is sent to the backend and validated using Telegram’s HMAC signature procedure.
- The backend validates `auth_date` freshness before establishing or linking an application identity.
- Client-provided Telegram IDs, usernames, display names, roles, school IDs, class IDs, or selected student identities are never accepted as authorization evidence.
- Account linking requires an authenticated application session plus a short-lived, single-use linking token.
- Shared family phones require explicit sign-out and sign-in when changing students. The application clears the prior student session and cached private views before exposing another account.
- Every Telegram or Mini App student mutation re-resolves the verified application user and active student membership on the backend.
- Bot tokens, webhook secrets, and signing material remain server-side.
- Mutating bot actions use an idempotency key stored with the resulting activity or notification record.
- Webhook and delivery failures are logged without exposing secrets and can be safely retried.
- Bot flows cover assignment notifications, acknowledgement, progress notes, blocked reports, reminder delivery, and secure Mini App launch.
- The Mini App shell consumes Telegram viewport and safe-area values where available, responds to viewport changes, avoids fixed-height assumptions, and keeps critical actions above Telegram controls and the on-screen keyboard.
- Telegram theme parameters may inform system chrome compatibility, but the established Classroom Companion design tokens remain consistent across all roles.
- Telegram delivery is not considered operational until a bot token, bot username, public webhook URL, webhook secret, and Mini App URL are configured and tested.

## 3.e. Reminders and Notifications

- Publishing creates notification intents for targeted students.
- **Acknowledgement reminder:** eligible after an assignment has remained `Assigned` and unacknowledged for 24 hours.
- **Due-soon reminder:** eligible once within the 24 hours before the deadline when work is not `Submitted`, `Completed`, or `Cancelled`.
- **Progress reminder:** eligible after at least 24 hours without student progress activity while status is `Acknowledged` or `In Progress`.
- **Overdue reminder:** eligible after the deadline while work remains incomplete, but no more than once in any rolling 24-hour period.
- Students in `Blocked` status receive no generic acknowledgement, due-soon, progress, or overdue reminder. Blocker-specific teacher follow-up remains a separate explicit action.
- Reminder eligibility is computed from assignment state, deadline, acknowledgement, latest student progress activity, blocker state, notification history, and quiet hours.
- When multiple generic reminder rules become eligible for the same student assignment, the backend selects one notification using priority `overdue → due soon → progress → acknowledgement`; lower-priority reminders are suppressed for that evaluation window.
- `reminder_jobs` persists scheduled and manually triggered reminders with reminder type, status, planned time, attempts, last error, and idempotency key.
- `notification_logs` records each channel attempt and provider response.
- All student notifications observe 9:00 PM–7:00 AM `Asia/Kolkata` quiet hours. Notifications becoming eligible during quiet hours are deferred until 7:00 AM IST and revalidated before delivery.
- Manual reminders use the same eligibility, blocker exclusion, quiet-hour, overlap-prevention, deduplication, and authorization rules as scheduled reminders.
- A unique notification identity derived from student assignment, reminder type, and eligibility window prevents duplicate jobs and deliveries across schedulers, retries, manual triggers, and Telegram callbacks.
- Failed Telegram deliveries remain retryable with bounded attempts and backoff, using the original idempotency identity.
- Repeated clicks, concurrent workers, or job retries cannot create duplicate or overlapping notifications.

## 3.f. File Submission Handling

- Students may submit text, attachments, or both.
- Files are uploaded through the platform upload utility and represented by durable asset IDs and metadata in the submission record.
- Supported pilot formats include images, PDF, TXT, Markdown, Word, and spreadsheet files.
- The backend enforces submission ownership, assignment eligibility, file count, content type, and size limits.
- Stored metadata includes original name, content type, size, asset ID, and upload time.
- Replacement submissions create new submission versions; previous versions remain available to authorized teachers and audit services.
- File upload success does not itself mark work Submitted. The authenticated submission mutation must complete separately.

## 3.g. Database Configuration

Use managed PostgreSQL with Drizzle and managed authentication. The platform `_users` table is the authentication identity; `profiles` contains application-facing user information. Business tables use UUID/text primary keys, timestamps, indexes, foreign keys, and restrictive deletion behavior to preserve history. All database access occurs through authenticated server-side services; privileged database credentials are stored only in server environment configuration and are never exposed to browsers, Mini Apps, Telegram payloads, logs, or agent prompts. Where the managed PostgreSQL environment supports it, migrations enable Row-Level Security policies as defense in depth; application-layer role and class authorization remains mandatory even when RLS is active.

### Tables and relationships

| Table | Purpose and key relationships |
|---|---|
| `schools` | School name, timezone, quiet-hour policy, and settings. Parent of memberships, classes, invitations, and events. |
| `_users` | Managed authentication identities and credentials. Never queried directly by client code. |
| `profiles` | One-to-one application profile for `_users`; display name, preferred name, avatar, and active state. |
| `school_memberships` | Joins users to schools with role `coordinator`, `teacher`, or `student`; multiple rows allow multiple roles. Unique on school, user, and role. |
| `classes` | Belongs to a school; stores class name, grade, section, academic year, and active state. |
| `class_memberships` | Joins users to classes as teacher or student; supports multiple teachers and multi-class membership. |
| `telegram_accounts` | Links a verified Telegram user ID to an application user; stores non-authoritative username/display metadata and verification time. |
| `invite_codes` | School-scoped, hashed, expiring, usage-limited invitations for role and optional class membership onboarding. |
| `assignments` | Belongs to school, class, and creator; stores lifecycle state, title, instructions, deadline, timezone, version, and cancellation/closure metadata. |
| `student_assignments` | One record per targeted student per assignment; unique on assignment and student; stores workflow status and milestone timestamps. |
| `submissions` | Versioned submissions belonging to a student assignment; contains text and attachment metadata. |
| `feedback` | Belongs to a submission and student assignment; authored by an authorized teacher; stores feedback text and disposition. |
| `activity_events` | Append-only school-scoped audit stream for status transitions, significant mutations, AI assists, and notification actions. |
| `reminder_jobs` | Persistent scheduled/manual reminder jobs with recipient, run time, attempts, status, and idempotency key. |
| `notification_logs` | Delivery attempts linked to reminder jobs or domain events; records channel, outcome, provider reference, and sanitized error. |
| `processed_updates` | Unique Telegram update IDs, processing state, timestamps, and sanitized result/error for webhook deduplication. |

### Important relationship behavior

- School and class deletion is soft-delete or restricted when historical business records exist.
- Assignment targets are preserved even if later class membership changes.
- Submission and feedback versions are never overwritten.
- `activity_events` is append-only through application APIs.
- Every read and write resolves the authenticated user server-side and verifies the required active school role, relevant class membership, record relationship, and allowed transition. Client filters are never authorization controls.
- User ownership alone is insufficient for school data. Every query also checks active school role and relevant class membership.
- RLS policies, where supported, restrict tenant-scoped rows by school and authenticated identity. Privileged service access is limited to narrowly scoped server jobs, which must still apply explicit authorization or system-job validation.
- Unique constraints cover school/user/role memberships, class/user/role memberships, assignment/student targets, verified Telegram user links, Telegram update IDs, invite-code hashes, reminder idempotency keys, and notification delivery identities.
- Database transactions and unique-constraint conflict handling provide duplicate prevention under concurrent webhook, scheduler, submission, and reminder requests.
- Indexes cover school/class filters, deadlines, assignment status, student status, review queues, scheduled reminders, Telegram update IDs, and idempotency keys.

### Pilot seed

Seed idempotently:

- Greenfield Public School, timezone `Asia/Kolkata`.
- Classes `8A` and `8B`.
- Coordinator: Ananya Rao.
- Teachers: Meera Iyer, Mathematics; Arjun Menon, Science.
- Students: Riya Sharma and Kabir Khan, with additional fictional classmates where needed for useful dashboards.
- Published Maths assignment: “Linear Equations Practice.”
- Riya has status `Blocked` with a progress note.
- Kabir remains `Assigned`, awaiting acknowledgement.
- Include realistic activity history, reminder eligibility, and one review-pending sample submission.

Pilot accounts use managed authentication and must require password reset or replacement credentials outside sandbox/demo use.

## 4. User Flow

### Authentication and role resolution

1. Each student, teacher, and coordinator signs up through an invite or signs in with an individual email/password account.
2. Backend loads the profile, active school memberships, and class memberships.
3. The app opens the user’s last authorized role or sole available role. Users with multiple roles switch workspace context from the Profile sheet without changing the underlying authenticated identity.
4. On a shared family phone, changing students requires explicit sign-out followed by sign-in to the other student’s verified account; the prior session and private cached views are cleared.
5. Telegram usernames, display names, browser parameters, and client-selected user IDs cannot select or infer a student identity.
6. Every protected read or write independently resolves the authenticated user, rechecks membership and record scope, and applies RLS where available.

### Teacher assignment flow

1. Teacher chooses an authorized class.
2. Teacher enters assignment details manually or uses natural-language interpretation.
3. Backend validates AI JSON and highlights ambiguities.
4. Teacher confirms the deadline, instructions, and target class.
5. Draft is saved.
6. On Publish, the backend transaction creates a `student_assignments` row for every currently targeted student.
7. Activity events and notification/reminder intents are recorded.
8. Student dashboards and Telegram notifications reflect the published assignment.

### Student work flow

1. Student authenticates with an individual verified account, or enters through a Mini App session whose signed `initData` maps to that verified account.
2. Student opens Pending, Active, or Completed work belonging only to that verified identity.
3. Student acknowledges the assignment.
4. Student reports progress, optionally with a note, or reports a blocker.
5. Student enters a text response and uploads files.
6. Backend re-resolves identity, validates ownership, class membership, and lifecycle state, creates a new submission version, and transitions to Submitted.
7. Teacher sees the item in Review Pending.
8. Feedback moves it to Needs Revision or Completed.
9. Student sees feedback and can resubmit if required.

### Attention and review flow

1. Teacher opens the attention board.
2. Backend calculates categories and reasons at request time.
3. Teacher filters by class, assignment, category, or review pending.
4. Teacher opens a student timeline and may send an eligible reminder.
5. Teacher reviews submitted work and records feedback.
6. The board recalculates immediately after the transaction.

### Coordinator flow

1. Coordinator opens the school overview.
2. Backend aggregates class health from authorized school data.
3. Coordinator compares 8A and 8B and drills into a class.
4. Coordinator may inspect contributing records but cannot perform teacher-only transitions without a teacher role.

## 5. Integrations Required

### Lyzr managed services

- Managed PostgreSQL for all structured application records and history.
- Managed authentication for registration, login, logout, and current-user resolution.
- Lyzr hosted agent invocation for strict-schema language assistance.
- Platform file upload utility for durable submission asset IDs.

### Telegram

Telegram is an external application integration requiring:

- Bot token.
- Bot username.
- Public HTTPS webhook URL.
- Webhook secret token.
- Mini App URL and BotFather configuration.
- Server-side `initData` verification.
- Webhook receipt and deduplication.
- Bot message delivery and callback handling.
- Delivery retry and notification logging.

The sandbox lists a `telegram` integration, but the required bot credentials and webhook configuration are not supplied. Therefore, Telegram must be reported as **implemented but not configured or end-to-end tested** until those values are added. If managed Telegram actions do not expose the required Bot API operations, add the school’s bot API as a custom tool through `+` → `Add custom tool`; an OpenAPI schema is required for a custom API.

## 6. UI/UX Specification

Use theme `starry-night`: a trustworthy education-focused visual system with deep blue accents, pale blue-gray surfaces, readable typography, restrained shadows, and clear status colors. Apply one consistent component language across all roles and include an app-owned light/dark toggle in the Profile sheet.

### Mobile application shell

Design first for Telegram Mini App viewports from 360–430px. The primary shell uses a compact top app bar, vertically scrolling content, and a persistent role-specific bottom navigation with three to five destinations. No primary journey uses a desktop sidebar, horizontal data table, hover-only action, or horizontal page scrolling. Tablet and desktop layouts may increase gutters, columns, and maximum content width but preserve the same navigation model and information hierarchy.

The top bar shows the current page or class context plus notification and profile actions. Role switching, theme, Telegram linking status, account details, and secure sign-out live in the Profile sheet. The active role is always named in that sheet and may also appear as quiet context text in the top bar; it is not a bottom-navigation destination.

Interactive targets are at least 44px high, with comfortable spacing, visible focus states, and labels in addition to icons. Cards and stacked rows replace dense tables. Filters open as bottom sheets or horizontally wrapping chips. Destructive and lifecycle-changing actions require confirmation.

The shell applies Telegram viewport sizing, top/bottom safe-area padding, and keyboard-aware scrolling. Sticky actions move above the on-screen keyboard, focused inputs remain visible, bottom navigation yields when necessary, and forms never depend on a fixed viewport height.

### Login and Sign Up

A focused school-branded mobile page offers email/password login, invite-based registration, password guidance, and a clear note that Telegram identity linking occurs only after secure sign-in. Shared-device sign-out is prominent in the Profile sheet, and switching students always returns to authentication.

### Teacher journeys

Teacher bottom navigation contains Home, Assignments, Attention, and Review. The selected class is changed through a touch-friendly top-bar control or bottom sheet. Home uses compact metric cards and prioritized action cards rather than a dashboard grid.

The Student Attention Board is a vertical feed grouped by Review Pending, Red, Orange, Yellow, Green, and Monitoring. Each student card includes category label, reason, assignment, elapsed time, and one clear next action. Color is always paired with text and iconography.

Assignment creation is a keyboard-safe stepped flow: Details, Deadline, Students, and Review. Each step has a sticky primary action and preserves draft progress. AI interpretation appears as an editable suggestion card; ambiguous dates block publishing until confirmed. Assignment editing and cancellation use the same mobile patterns.

Submission review is sequential: student context and timeline, submitted text and attachments, then feedback and disposition controls. Teachers can open attachments, draft feedback, request revision, or complete work without a desktop split pane.

### Student journeys

Student bottom navigation contains Home, Pending, Active, and Completed. Assignment cards emphasize deadline, status, teacher, and one next action. Assignment detail presents instructions first, followed by large Acknowledge, Update Progress, Report Blocked, and Submit controls as permitted by state.

Text entry and uploads use a stacked composer with camera/file selection, per-file progress, retry, removal, and clear success states. A sticky Submit action remains reachable above the mobile keyboard. Feedback and revision requirements appear before the response composer.

### Coordinator journeys

Coordinator bottom navigation contains Health, Classes, Attention, and Activity. School health is summarized through stacked metric cards, progress bars, and class comparison cards. Class drill-downs use expandable student and assignment cards rather than tables. Filters and date ranges open in bottom sheets.

All mutations show loading, success, and error feedback. Empty, offline, AI-failure, upload-failure, delivery-failure, and permission-denied states provide a safe next action. Content remains legible at 200% zoom and status meaning never depends on color alone.

## Artifacts & references

- Application timezone: `Asia/Kolkata`.
- Quiet hours: 9:00 PM–7:00 AM.
- Authentication mode: managed email/password.
- Persistence: managed PostgreSQL.
- Agent path: default Lyzr hosted agent.
- Submission formats: text and file attachments.
- Telegram scope: full bot and Mini App integration, pending external credentials and deployment configuration.
- Theme: `tw:starry-night`.
- Canonical UI target: Telegram Mini App at 360–430px; tablet and desktop are secondary responsive layouts.
- Navigation: role-specific bottom navigation; role switching, theme, linking status, and sign-out live in the Profile sheet.