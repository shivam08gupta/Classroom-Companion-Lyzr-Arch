import { authMiddleware, getSql } from 'lyzr-architect-pg'

export async function GET(request: Request) {
  const auth = await (authMiddleware as unknown as (request: Request) => Promise<{ user: { id: string; email?: string } } | null>)(request)
  if (!auth) return Response.json({ success: false, error: 'Authentication required.' }, { status: 401 })
  try {
    const sql = getSql(); const userId = auth.user.id
    const rows = await sql`select a.*,c.name as class_name,(select count(*)::int from student_assignments sa where sa.assignment_id=a.id) as student_count,(select count(*)::int from student_assignments sa where sa.assignment_id=a.id and sa.status='Submitted') as review_count from assignments a join classes c on c.id=a.class_id where exists (select 1 from school_memberships sm where sm.school_id=a.school_id and sm.user_id=${userId} and sm.is_active=true) and (exists (select 1 from class_memberships cm where cm.class_id=a.class_id and cm.user_id=${userId} and cm.role='teacher' and cm.is_active=true) or exists (select 1 from school_memberships sm where sm.school_id=a.school_id and sm.user_id=${userId} and sm.role='coordinator' and sm.is_active=true) or exists (select 1 from student_assignments sa where sa.assignment_id=a.id and sa.student_user_id=${userId})) order by a.created_at desc`
    return Response.json({ success: true, data: rows })
  } catch (error) { console.error('[API] GET /api/assignments error:', error); return Response.json({ success: false, error: error instanceof Error ? error.message : 'Assignments could not be loaded.' }, { status: 500 }) }
}

export async function POST(request: Request) {
  const auth = await (authMiddleware as unknown as (request: Request) => Promise<{ user: { id: string; email?: string } } | null>)(request)
  if (!auth) return Response.json({ success: false, error: 'Authentication required.' }, { status: 401 })
  try {
    const body = await request.json(); const sql = getSql(); const userId = auth.user.id
    if (!body.title?.trim() || !body.instructions?.trim() || !body.class_id || !body.confirm_deadline) return Response.json({ success: false, error: 'Title, instructions, class, and confirmed deadline are required.' }, { status: 400 })
    const allowed = await sql`select c.school_id from classes c join class_memberships cm on cm.class_id=c.id where c.id=${body.class_id} and cm.user_id=${userId} and cm.role='teacher' and cm.is_active=true limit 1`
    if (!allowed.length) return Response.json({ success: false, error: 'You are not authorized to publish to this class.' }, { status: 403 })
    const id = crypto.randomUUID(); const due = body.due_at ? new Date(body.due_at).toISOString() : null
    const [row] = await sql`insert into assignments (id,school_id,class_id,created_by,title,instructions,due_at,timezone,status,version) values (${id},${allowed[0].school_id},${body.class_id},${userId},${body.title.trim()},${body.instructions.trim()},${due},'Asia/Kolkata',${body.status === 'Published' ? 'Published' : 'Draft'},1) returning *`
    if (row.status === 'Published') await sql`insert into student_assignments (id,assignment_id,student_user_id,status,progress_percent) select gen_random_uuid()::text,${id},cm.user_id,'Assigned',0 from class_memberships cm where cm.class_id=${body.class_id} and cm.role='student' and cm.is_active=true on conflict (assignment_id,student_user_id) do nothing`
    return Response.json({ success: true, data: row }, { status: 201 })
  } catch (error) { console.error('[API] POST /api/assignments error:', error); return Response.json({ success: false, error: error instanceof Error ? error.message : 'Assignment could not be created.' }, { status: 500 }) }
}
