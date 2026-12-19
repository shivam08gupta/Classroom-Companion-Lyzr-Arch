export { users } from 'lyzr-architect-pg/schema'

import {
  generateId,
  index,
  integer,
  jsonb,
  ownerUserId,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from 'lyzr-architect-pg/schema'

export const schools = pgTable('schools', {
  id: text('id').primaryKey().$defaultFn(generateId),
  name: text('name').notNull(),
  city: text('city'),
  timezone: text('timezone').notNull().default('Asia/Kolkata'),
  status: text('status').notNull().default('active'),
})

export const profiles = pgTable('profiles', {
  id: text('id').primaryKey().$defaultFn(generateId),
  full_name: text('full_name').notNull(),
  phone: text('phone'),
  timezone: text('timezone').notNull().default('Asia/Kolkata'),
  quiet_hours_start: text('quiet_hours_start').notNull().default('21:00'),
  quiet_hours_end: text('quiet_hours_end').notNull().default('07:00'),
  locale: text('locale'),
  owner_user_id: ownerUserId(),
}, (table) => [uniqueIndex('profiles_owner_unique').on(table.owner_user_id)])

export const school_memberships = pgTable('school_memberships', {
  id: text('id').primaryKey().$defaultFn(generateId),
  school_id: text('school_id').notNull().references(() => schools.id, { onDelete: 'restrict' }),
  role: text('role').notNull(),
  status: text('status').notNull().default('active'),
  owner_user_id: ownerUserId(),
}, (table) => [
  uniqueIndex('school_memberships_owner_school_role_unique').on(table.owner_user_id, table.school_id, table.role),
  index('school_memberships_school_idx').on(table.school_id),
])

export const classes = pgTable('classes', {
  id: text('id').primaryKey().$defaultFn(generateId),
  school_id: text('school_id').notNull().references(() => schools.id, { onDelete: 'restrict' }),
  name: text('name').notNull(),
  grade: text('grade'),
  section: text('section'),
  academic_year: text('academic_year'),
}, (table) => [
  uniqueIndex('classes_school_name_unique').on(table.school_id, table.name),
  index('classes_school_idx').on(table.school_id),
])

export const class_memberships = pgTable('class_memberships', {
  id: text('id').primaryKey().$defaultFn(generateId),
  class_id: text('class_id').notNull().references(() => classes.id, { onDelete: 'restrict' }),
  role: text('role').notNull(),
  status: text('status').notNull().default('active'),
  owner_user_id: ownerUserId(),
}, (table) => [
  uniqueIndex('class_memberships_owner_class_role_unique').on(table.owner_user_id, table.class_id, table.role),
  index('class_memberships_class_idx').on(table.class_id),
])

export const telegram_accounts = pgTable('telegram_accounts', {
  id: text('id').primaryKey().$defaultFn(generateId),
  telegram_user_id: text('telegram_user_id').notNull(),
  telegram_username: text('telegram_username'),
  display_name: text('display_name'),
  verified_at: timestamp('verified_at', { withTimezone: true }),
  status: text('status').notNull().default('active'),
  owner_user_id: ownerUserId(),
}, (table) => [uniqueIndex('telegram_accounts_telegram_user_unique').on(table.telegram_user_id)])

export const invite_codes = pgTable('invite_codes', {
  id: text('id').primaryKey().$defaultFn(generateId),
  school_id: text('school_id').notNull().references(() => schools.id, { onDelete: 'restrict' }),
  class_id: text('class_id').references(() => classes.id, { onDelete: 'restrict' }),
  role_to_grant: text('role_to_grant').notNull(),
  code_hash: text('code_hash').notNull(),
  expires_at: timestamp('expires_at', { withTimezone: true }).notNull(),
  max_uses: integer('max_uses').notNull().default(1),
  used_count: integer('used_count').notNull().default(0),
  status: text('status').notNull().default('active'),
  created_by_user_id: text('created_by_user_id'),
}, (table) => [
  uniqueIndex('invite_codes_hash_unique').on(table.code_hash),
  index('invite_codes_school_idx').on(table.school_id),
  index('invite_codes_class_idx').on(table.class_id),
  index('invite_codes_expires_idx').on(table.expires_at),
])

export const assignments = pgTable('assignments', {
  id: text('id').primaryKey().$defaultFn(generateId),
  school_id: text('school_id').notNull().references(() => schools.id, { onDelete: 'restrict' }),
  class_id: text('class_id').notNull().references(() => classes.id, { onDelete: 'restrict' }),
  title: text('title').notNull(),
  description: text('description'),
  status: text('status').notNull().default('Draft'),
  due_at: timestamp('due_at', { withTimezone: true }),
  created_by_user_id: text('created_by_user_id').notNull(),
  published_at: timestamp('published_at', { withTimezone: true }),
  closed_at: timestamp('closed_at', { withTimezone: true }),
  cancelled_at: timestamp('cancelled_at', { withTimezone: true }),
  metadata: jsonb('metadata').default({}),
}, (table) => [
  index('assignments_school_idx').on(table.school_id),
  index('assignments_class_idx').on(table.class_id),
  index('assignments_status_idx').on(table.status),
  index('assignments_due_idx').on(table.due_at),
  index('assignments_class_status_idx').on(table.class_id, table.status),
  index('assignments_status_due_idx').on(table.status, table.due_at),
])

export const student_assignments = pgTable('student_assignments', {
  id: text('id').primaryKey().$defaultFn(generateId),
  assignment_id: text('assignment_id').notNull().references(() => assignments.id, { onDelete: 'restrict' }),
  status: text('status').notNull().default('Assigned'),
  assigned_at: timestamp('assigned_at', { withTimezone: true }),
  acknowledged_at: timestamp('acknowledged_at', { withTimezone: true }),
  started_at: timestamp('started_at', { withTimezone: true }),
  blocked_at: timestamp('blocked_at', { withTimezone: true }),
  submitted_at: timestamp('submitted_at', { withTimezone: true }),
  needs_revision_at: timestamp('needs_revision_at', { withTimezone: true }),
  completed_at: timestamp('completed_at', { withTimezone: true }),
  cancelled_at: timestamp('cancelled_at', { withTimezone: true }),
  last_activity_at: timestamp('last_activity_at', { withTimezone: true }),
  owner_user_id: ownerUserId(),
}, (table) => [
  uniqueIndex('student_assignments_assignment_owner_unique').on(table.assignment_id, table.owner_user_id),
  index('student_assignments_status_idx').on(table.status),
  index('student_assignments_assignment_status_idx').on(table.assignment_id, table.status),
  index('student_assignments_activity_idx').on(table.last_activity_at),
])

export const submissions = pgTable('submissions', {
  id: text('id').primaryKey().$defaultFn(generateId),
  student_assignment_id: text('student_assignment_id').notNull().references(() => student_assignments.id, { onDelete: 'restrict' }),
  version: integer('version').notNull().default(1),
  content: text('content'),
  attachments: jsonb('attachments').default([]),
  submitted_at: timestamp('submitted_at', { withTimezone: true }),
  owner_user_id: ownerUserId(),
}, (table) => [
  uniqueIndex('submissions_assignment_version_unique').on(table.student_assignment_id, table.version),
  index('submissions_assignment_idx').on(table.student_assignment_id),
])

export const feedback = pgTable('feedback', {
  id: text('id').primaryKey().$defaultFn(generateId),
  submission_id: text('submission_id').notNull().references(() => submissions.id, { onDelete: 'restrict' }),
  student_assignment_id: text('student_assignment_id').notNull().references(() => student_assignments.id, { onDelete: 'restrict' }),
  content: text('content').notNull(),
  owner_user_id: ownerUserId(),
}, (table) => [
  index('feedback_submission_idx').on(table.submission_id),
  index('feedback_student_assignment_idx').on(table.student_assignment_id),
])

export const activity_events = pgTable('activity_events', {
  id: text('id').primaryKey().$defaultFn(generateId),
  school_id: text('school_id').references(() => schools.id, { onDelete: 'restrict' }),
  class_id: text('class_id').references(() => classes.id, { onDelete: 'restrict' }),
  assignment_id: text('assignment_id').references(() => assignments.id, { onDelete: 'restrict' }),
  student_assignment_id: text('student_assignment_id').references(() => student_assignments.id, { onDelete: 'restrict' }),
  event_type: text('event_type').notNull(),
  payload: jsonb('payload').default({}),
  occurred_at: timestamp('occurred_at', { withTimezone: true }).notNull().defaultNow(),
  owner_user_id: ownerUserId(),
}, (table) => [
  index('activity_events_school_idx').on(table.school_id),
  index('activity_events_class_idx').on(table.class_id),
  index('activity_events_assignment_idx').on(table.assignment_id),
  index('activity_events_student_occurred_idx').on(table.student_assignment_id, table.occurred_at),
  index('activity_events_occurred_idx').on(table.occurred_at),
])

export const reminder_jobs = pgTable('reminder_jobs', {
  id: text('id').primaryKey().$defaultFn(generateId),
  reminder_type: text('reminder_type').notNull(),
  student_assignment_id: text('student_assignment_id').references(() => student_assignments.id, { onDelete: 'restrict' }),
  scheduled_at: timestamp('scheduled_at', { withTimezone: true }).notNull(),
  status: text('status').notNull().default('pending'),
  attempts: integer('attempts').notNull().default(0),
  last_error: text('last_error'),
  idempotency_key: text('idempotency_key').notNull(),
  sent_at: timestamp('sent_at', { withTimezone: true }),
  priority: integer('priority').default(0),
  owner_user_id: ownerUserId(),
}, (table) => [
  uniqueIndex('reminder_jobs_idempotency_unique').on(table.idempotency_key),
  index('reminder_jobs_due_idx').on(table.status, table.scheduled_at),
  index('reminder_jobs_student_idx').on(table.student_assignment_id),
])

export const notification_logs = pgTable('notification_logs', {
  id: text('id').primaryKey().$defaultFn(generateId),
  reminder_job_id: text('reminder_job_id').references(() => reminder_jobs.id, { onDelete: 'restrict' }),
  channel: text('channel').notNull(),
  delivery_identity: text('delivery_identity').notNull(),
  status: text('status').notNull().default('pending'),
  attempted_at: timestamp('attempted_at', { withTimezone: true }).notNull().defaultNow(),
  error: text('error'),
  owner_user_id: ownerUserId(),
}, (table) => [
  uniqueIndex('notification_logs_channel_delivery_unique').on(table.channel, table.delivery_identity),
  index('notification_logs_job_idx').on(table.reminder_job_id),
  index('notification_logs_status_idx').on(table.status),
])

export const processed_updates = pgTable('processed_updates', {
  id: text('id').primaryKey().$defaultFn(generateId),
  telegram_update_id: text('telegram_update_id').notNull(),
  processed_at: timestamp('processed_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [uniqueIndex('processed_updates_telegram_unique').on(table.telegram_update_id)])
