# Classroom Companion — Lyzr Architect Prototype

A mobile-first, role-based classroom workflow application built with **Lyzr Architect, Next.js, React, PostgreSQL, Drizzle ORM, and a hosted Lyzr language assistant**. It provides school selection, role-specific workspaces, assignment and student-progress workflows, an attention board, submissions, feedback, and coordinator-level class health views.

**Repository:** [Classroom-Companion-Lyzr-Arch](https://github.com/shivam08gupta/Classroom-Companion-Lyzr-Arch)

> **Prototype status:** This is the persistence-oriented Lyzr implementation. It is designed around Lyzr-managed authentication and PostgreSQL. The repository includes the Telegram account and reminder data model, but Telegram bot credentials, webhook configuration, and end-to-end Telegram delivery are not configured in the pilot. Treat production security and background-delivery behaviour as items to validate in the deployed Lyzr environment before using real student data.

## Product context

Classroom Companion helps teachers move homework management out of unstructured group conversations and into a traceable workflow. Teachers create assignments and monitor individual progress; students acknowledge work, report progress or blockers, and submit work; coordinators monitor school-level class health.

The pilot school is **Greenfield Public School, Hyderabad**, operating in the `Asia/Kolkata` timezone. Student notifications are intended to respect quiet hours from **9:00 PM to 7:00 AM IST**.

## User roles and workspaces

### School selection and authentication

- Greenfield Public School is the active pilot school.
- Other school cards are displayed as unavailable/coming soon in the entry experience.
- The selected school is a context choice only; it does not grant access.
- The application checks the signed-in user's active school membership and selected role before loading workspace data.
- Sign-in and registration use the Lyzr Architect managed-authentication integration.
- Users with multiple verified roles can switch workspaces through the profile sheet.

### Teacher workspace

- View authorised classes and class-level assignment information.
- Create assignments manually or request AI interpretation of natural-language instructions.
- Review AI suggestions and confirm ambiguous details before publishing.
- Monitor individual student progress through the Student Attention Board.
- View assignment activity and student timelines.
- Review student submissions, provide feedback, and request revisions.
- View reminders and operational activity surfaced by the application.

### Student workspace

- View personal assignments grouped into pending, active, and completed work.
- Acknowledge assignments and report progress or blockers.
- Add progress notes.
- Submit written responses and file attachments.
- View submission history, teacher feedback, and revision requests.

### Coordinator workspace

- View school-level operational health.
- Compare classes and review attention patterns.
- Inspect class-level assignment and activity summaries.
- Coordinator access is intended for operational visibility; teacher-only actions require the corresponding teacher membership.

## Student Attention Board

The teacher experience organises student-assignment records into four attention categories:

| Category | Rule / meaning |
|---|---|
| **Red** | Student is blocked or an unsubmitted assignment is overdue. |
| **Orange** | Deadline is within 24 hours and the assignment is still awaiting acknowledgement. |
| **Yellow** | Student acknowledged the assignment but has not reported progress for at least 24 hours. |
| **Green** | Work is completed. Submitted work awaiting teacher review is shown separately as **Review Pending**. |

The application calculates attention from assignment and student-assignment state rather than asking the language model to decide permissions or directly mutate status.

## AI language assistant

The repository includes a Lyzr workflow for a hosted agent named **Classroom Language Assistant**. The workflow definition is in `workflow.json`; the application calls the agent through `lib/aiAgent.ts`.

The agent is designed for four modes:

1. **Assignment interpretation:** Extract a proposed title, instructions, and deadline details from a teacher's natural-language request.
2. **Progress interpretation:** Interpret a student's progress note or blocker and return a structured suggestion.
3. **Activity summary:** Summarise authorised classroom activity for a teacher or coordinator.
4. **Reminder wording:** Draft concise, supportive reminder text.

The workflow is configured with the OpenAI `gpt-5.4-mini` model, temperature `0.2`, and `top_p` `0.9`. The agent is advisory: application/backend logic must validate its structured response and retain responsibility for authorization, status changes, deadline calculations, and reminder eligibility.

If the agent is unavailable or returns an incomplete response, the application should allow a safe manual path rather than treating the AI response as authoritative.

## Architecture

```mermaid
flowchart TD
    USER[Teacher / Student / Coordinator] --> WEB[Next.js mobile-first application]
    WEB --> AUTH[Lyzr Architect managed authentication]
    WEB --> API[Authenticated application APIs]
    API --> DB[(Managed PostgreSQL)]
    WEB --> AGENT[Classroom Language Assistant]
    AGENT --> WEB
    API --> JOBS[Reminder job records]
    JOBS --> DELIVERY[Notification delivery integration]
    DELIVERY -. Telegram credentials and webhook setup required .-> TG[Telegram Bot / Mini App]
```

The backend is intended to remain the source of truth. The client must not be trusted to supply its own role, school membership, or permission scope.

## Data model

The Drizzle schema is defined in `lib/db/schema.ts`. It includes the following application tables:

| Table | Purpose |
|---|---|
| `schools` | School identity, city, timezone, and status. |
| `profiles` | Application-facing user profile and notification preferences. |
| `school_memberships` | User membership and role within a school. |
| `classes` | School-owned classes and sections. |
| `class_memberships` | Teacher/student membership in a class. |
| `telegram_accounts` | Link between an application user and a Telegram identity. |
| `invite_codes` | School- and class-scoped onboarding invitations. |
| `assignments` | Teacher-created assignments and publication state. |
| `student_assignments` | Individual student progress against an assignment. |
| `submissions` | Versioned text and attachment submissions. |
| `feedback` | Teacher feedback associated with a submission and student assignment. |
| `activity_events` | Timeline and audit events. |
| `reminder_jobs` | Persisted reminder intents, scheduling, attempts, and idempotency. |
| `notification_logs` | Notification delivery attempts and outcomes. |
| `processed_updates` | Telegram update IDs used for duplicate-update prevention. |

One class assignment is represented by an assignment record and individual student-assignment records for its targeted students. This allows each student's status, progress, submissions, and reminders to be tracked separately.

## Assignment and student-progress lifecycle

### Assignment-level lifecycle

- `Draft`
- `Published`
- `Cancelled`
- `Closed`

### Student-assignment lifecycle

- `Assigned`
- `Acknowledged`
- `In Progress`
- `Blocked`
- `Submitted`
- `Needs Revision`
- `Completed`
- `Cancelled`

**Overdue** is a derived condition calculated from the deadline and the current student-assignment state. It should not overwrite the underlying progress state.

## Reminder policy

The product policy for the pilot is:

- Send an acknowledgement reminder after 24 hours without acknowledgement.
- Send a due-soon reminder when the deadline is within 24 hours and the student has not acknowledged.
- Send a progress reminder after 24 hours without progress activity.
- Suppress generic reminders while a student is blocked and surface the blocker to the teacher.
- Limit routine and overdue reminders to at most one per student-assignment in a 24-hour period.
- Defer student notifications during 9:00 PM–7:00 AM IST quiet hours.
- Re-check the current assignment state and reminder eligibility before sending.

The repository includes persistent `reminder_jobs` and `notification_logs` tables. Actual scheduled delivery, retries, and restart recovery must be verified with the deployed scheduler and notification integration; the presence of these tables alone does not prove that live reminders are being delivered.

## Telegram integration status

The data model and UI provide for Telegram account linking and Mini App identity validation. The application UI indicates that Telegram linking is not configured in the pilot.

To enable a live Telegram integration, configure and test:

- Telegram bot token and bot username.
- Public HTTPS webhook URL and webhook secret.
- Telegram Mini App URL and BotFather configuration.
- Server-side validation of Telegram Mini App `initData` and its freshness.
- Account linking between the verified Telegram identity and an authenticated application user.
- Webhook deduplication, message delivery, callback handling, and delivery logging.

Do not describe Telegram notifications or Mini App launch as live until these steps have been completed and tested end to end.

## Technology stack

- **Framework:** Next.js 16 (App Router)
- **UI:** React 18, Tailwind CSS, shadcn/ui and Radix UI components
- **Icons:** Lucide React
- **Database:** PostgreSQL
- **ORM and migrations:** Drizzle ORM / Drizzle Kit with `lyzr-pg-migrate`
- **Authentication and platform integration:** `lyzr-architect-pg`
- **AI:** Lyzr hosted agent workflow
- **Validation:** Zod

## Running the application

This repository is designed to run with the Lyzr Architect-managed services. A standalone local run requires compatible Lyzr authentication/agent configuration and a provisioned PostgreSQL database; a plain `npm install` is not sufficient to provide those services.

### 1. Clone the repository

```bash
git clone https://github.com/shivam08gupta/Classroom-Companion-Lyzr-Arch.git
cd Classroom-Companion-Lyzr-Arch
```

### 2. Install dependencies

```bash
npm install
```

### 3. Configure platform services

Open/import the project in the intended Lyzr Architect environment and ensure that:

- Managed authentication is provisioned.
- The per-application PostgreSQL connection is available as `DATABASE_URL`.
- The Drizzle schema and migrations match the provisioned database.
- The hosted Classroom Language Assistant is available and its ID matches the ID referenced in `app/page.tsx` and `workflow.json`.
- Required file-upload functionality is available for student attachments.

The repository's `drizzle.config.ts` reads `DATABASE_URL`. The `predev` and `prestart` scripts invoke `lyzr-pg-migrate` when `DATABASE_URL` is present. Review the target database and migration state before running these commands against any non-disposable environment.

### 4. Run in development mode

```bash
npm run dev
```

The Next.js development server is configured for port `3333`.

### 5. Build and run

```bash
npm run build
npm run start
```

## Available scripts

| Command | Description |
|---|---|
| `npm run dev` | Starts Next.js in development mode using webpack on port 3333. |
| `npm run build` | Creates a production Next.js build using webpack. |
| `npm run start` | Starts the production server on port 3333. |
| `npm run db:generate` | Generates Drizzle migration files from the schema. |
| `npm run db:migrate` | Runs the Lyzr PostgreSQL migration command. |
| `npm run lint` | Runs the configured lint command. |

## Repository map

| Path | Responsibility |
|---|---|
| `app/page.tsx` | School selection, role selection, authentication flow, membership checks, and main application shell. |
| `app/sections/teacher-workspace.tsx` | Teacher dashboard, assignments, attention board, and review workflow. |
| `app/sections/student-workspace.tsx` | Student assignments, progress updates, submission, and feedback views. |
| `app/sections/coordinator-workspace.tsx` | Coordinator class-health and activity views. |
| `lib/db/schema.ts` | Drizzle PostgreSQL table definitions and indexes. |
| `lib/aiAgent.ts` | Client wrapper for Lyzr agent calls and file upload utility. |
| `drizzle.config.ts` | Drizzle configuration using the platform-provided database URL. |
| `workflow.json` | Classroom Language Assistant workflow and model configuration. |
| `response_schemas/` | Structured response definitions used by the agent workflow. |

## Production-hardening checklist and known limitations

This is an MVP/pilot prototype. Before using it with real student data or deploying it as a production school system, independently verify:

- PostgreSQL Row-Level Security (RLS) policies for every school-scoped table.
- Server-side authorization for every read and write, including direct API requests.
- Seed/demo routes are restricted to safe development or administrator contexts.
- Drizzle declarations, deployed database columns, foreign keys, and unique constraints are fully aligned.
- Student progress-update endpoints enforce ownership and valid lifecycle transitions.
- Telegram `initData` validation and account linking are implemented and tested.
- Reminder scheduling, quiet-hour deferral, retries, idempotency, and restart recovery work in the deployed environment.
- File-upload ownership, file type, size limits, and access controls are enforced.
- Automated tests cover cross-school access, cross-class access, student data isolation, duplicate updates, and lifecycle transitions.

An earlier audit of the generated prototype identified RLS, seed-route, schema-alignment, student-update endpoint, and relational-consistency items that require verification. Do not assume these are resolved solely because the UI renders or the schema declares tables and indexes.

## Security and student privacy

Use synthetic pilot data in demos. Do not commit database URLs, Lyzr credentials, Telegram bot tokens, webhook secrets, or other secrets. Keep privileged operations server-side. Apply appropriate consent, privacy, retention, and access controls before introducing real student information.

## License

No license is specified in the repository. Contact the repository owner before reusing or redistributing the code.
