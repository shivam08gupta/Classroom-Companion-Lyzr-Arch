import { authMiddleware, getSql } from 'lyzr-architect-pg'

const allowedTransitions: Record<string, string[]> = {
  Assigned: ['Acknowledged', 'Blocked'],
  Acknowledged: ['In Progress', 'Blocked'],
  'In Progress': ['In Progress', 'Blocked'],
  Blocked: ['In Progress', 'Blocked'],
  'Needs Revision': ['In Progress', 'Blocked'],
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await (authMiddleware as unknown as (request: Request) => Promise<{ user: { id: string; email?: string } } | null>)(request)
  if (!auth) return Response.json({ success: false, error: 'Authentication required.' }, { status: 401 })
  try {
    const { id } = await context.params
    const body = await request.json()
    const sql = getSql()
    const userId = auth.user.id
    const [record] = await sql`
      select sa.*, a.school_id, a.class_id
      from student_assignments sa
      join assignments a on a.id = sa.assignment_id
      where sa.id = ${id}
        and sa.student_user_id = ${userId}
        and exists (
          select 1 from school_memberships sm
          where sm.school_id = a.school_id and sm.user_id = ${userId}
            and sm.role = 'student' and sm.is_active = true
        )
        and exists (
          select 1 from class_memberships cm
          where cm.class_id = a.class_id and cm.user_id = ${userId}
            and cm.role = 'student' and cm.is_active = true
        )
      limit 1`
    if (!record) return Response.json({ success: false, error: 'This assignment is not available to the authenticated student.' }, { status: 403 })

    const nextStatus = String(body.status ?? '')
    if (!(allowedTransitions[String(record.status)] ?? []).includes(nextStatus)) {
      return Response.json({ success: false, error: `The transition from ${record.status} to ${nextStatus || 'an empty status'} is not allowed.` }, { status: 409 })
    }
    const progress = Number(body.progress_percent)
    if (!Number.isFinite(progress) || progress < 0 || progress > 100) {
      return Response.json({ success: false, error: 'Progress must be between 0 and 100.' }, { status: 400 })
    }
    const note = typeof body.progress_note === 'string' ? body.progress_note.trim().slice(0, 2000) : null
    const blockerCategory = nextStatus === 'Blocked' && typeof body.blocker_category === 'string' ? body.blocker_category.slice(0, 80) : null
    const blockerSummary = nextStatus === 'Blocked' && typeof body.blocker_summary === 'string' ? body.blocker_summary.trim().slice(0, 2000) : null
    if (nextStatus === 'Blocked' && !blockerSummary) return Response.json({ success: false, error: 'A blocker note is required.' }, { status: 400 })

    const [updated] = await sql.begin(async (tx) => {
      const rows = await tx`
        update student_assignments
        set status = ${nextStatus},
            progress_percent = ${Math.round(progress)},
            progress_note = ${note},
            blocker_category = ${blockerCategory},
            blocker_summary = ${blockerSummary},
            acknowledged_at = case when ${nextStatus} = 'Acknowledged' and acknowledged_at is null then now() else acknowledged_at end,
            last_progress_at = case when ${nextStatus} in ('In Progress','Blocked') then now() else last_progress_at end,
            updated_at = now()
        where id = ${id} and student_user_id = ${userId}
        returning *`
      await tx`
        insert into activity_events
          (id, school_id, actor_user_id, event_type, assignment_id, student_assignment_id, details, idempotency_key, created_at)
        values
          (${crypto.randomUUID()}, ${record.school_id}, ${userId}, 'student_assignment_updated', ${record.assignment_id}, ${id},
           ${JSON.stringify({ from: record.status, to: nextStatus, progress_percent: Math.round(progress) })}::jsonb,
           ${`student-transition:${id}:${crypto.randomUUID()}`}, now())`
      return rows
    })
    return Response.json({ success: true, data: updated })
  } catch (error) {
    console.error('[API] PATCH /api/student-assignments/[id] error:', error)
    return Response.json({ success: false, error: error instanceof Error ? error.message : 'Progress could not be updated.' }, { status: 500 })
  }
}
