import { authMiddleware, getSql } from 'lyzr-architect-pg'

const jsonError = (error: unknown, status = 500) => Response.json({ success: false, error: error instanceof Error ? error.message : 'Pilot data could not be prepared.' }, { status })

export async function POST(request: Request) {
  const auth = await authMiddleware(request as never)
  if (!auth) return jsonError(new Error('Authentication required.'), 401)
  const sql = getSql()
  const userId = auth.user.id
  const nowDate = new Date()
  const now = nowDate.toISOString()
  const due = new Date(nowDate.getTime() + 18 * 60 * 60 * 1000).toISOString()
  const old = new Date(nowDate.getTime() - 27 * 60 * 60 * 1000).toISOString()
  try {
    await sql.begin(async (tx) => {
      await tx`insert into schools (id,name,timezone,quiet_hours_start,quiet_hours_end,settings,is_active) values ('greenfield-public-school','Greenfield Public School','Asia/Kolkata','21:00','07:00',${JSON.stringify({ city: 'Hyderabad', pilot: true })}::jsonb,true) on conflict (name) do nothing`
      await tx`insert into classes (id,school_id,name,grade,section,academic_year,is_active) values ('8a','greenfield-public-school','Class 8A','8','A','2026-27',true),('8b','greenfield-public-school','Class 8B','8','B','2026-27',true) on conflict (school_id,name,academic_year) do nothing`
      await tx`insert into profiles (id,user_id,display_name,preferred_name,is_active,owner_user_id) values (${`profile-${userId}`},${userId},${auth.user.email?.split('@')[0] || 'Teacher'},'Meera',true,${userId}) on conflict (user_id) do nothing`
      await tx`insert into school_memberships (id,school_id,user_id,role,is_active) values (${`membership-${userId}-teacher`},'greenfield-public-school',${userId},'teacher',true) on conflict (school_id,user_id,role) do nothing`
      await tx`insert into class_memberships (id,class_id,user_id,role,is_active,joined_at) values (${`class-${userId}-8a`},'8a',${userId},'teacher',true,now()) on conflict (class_id,user_id,role) do nothing`
      for (const student of [{ id: 'pilot-riya', name: 'Riya Sharma' }, { id: 'pilot-kabir', name: 'Kabir Khan' }, { id: 'pilot-sana', name: 'Sana Patel' }]) {
        await tx`insert into profiles (id,user_id,display_name,is_active,owner_user_id) values (${`profile-${student.id}`},${student.id},${student.name},true,${student.id}) on conflict (user_id) do nothing`
        await tx`insert into school_memberships (id,school_id,user_id,role,is_active) values (${`membership-${student.id}`},'greenfield-public-school',${student.id},'student',true) on conflict (school_id,user_id,role) do nothing`
        await tx`insert into class_memberships (id,class_id,user_id,role,is_active,joined_at) values (${`class-${student.id}-8a`},'8a',${student.id},'student',true,now()) on conflict (class_id,user_id,role) do nothing`
      }
      await tx`insert into assignments (id,school_id,class_id,created_by,title,instructions,due_at,timezone,status,version) values ('linear-equations-practice','greenfield-public-school','8a',${userId},'Linear Equations Practice','Solve questions 1–12 and show each step clearly.',${due},'Asia/Kolkata','Published',1) on conflict (id) do nothing`
      await tx`insert into student_assignments (id,assignment_id,student_user_id,status,progress_percent,progress_note,blocker_category,blocker_summary,acknowledged_at,last_progress_at) values ('sa-riya-linear','linear-equations-practice','pilot-riya','Blocked',28,'I am unsure how to transpose the constant.','understanding','Needs a worked example for transposing terms.',${old},${old}),('sa-kabir-linear','linear-equations-practice','pilot-kabir','Assigned',0,null,null,null,null,null),('sa-sana-linear','linear-equations-practice','pilot-sana','Submitted',100,'All questions are complete.',null,null,${old},${now}) on conflict (assignment_id,student_user_id) do nothing`
      await tx`insert into submissions (id,student_assignment_id,student_user_id,version,response_text,attachments,submitted_at) values ('submission-sana-linear','sa-sana-linear','pilot-sana',1,'I solved each equation and checked the answers by substitution.',${JSON.stringify([])}::jsonb,${now}) on conflict (student_assignment_id,version) do nothing`
      await tx`insert into activity_events (id,school_id,actor_user_id,event_type,assignment_id,student_assignment_id,details,idempotency_key,created_at) values ('event-linear-published','greenfield-public-school',${userId},'assignment_published','linear-equations-practice',null,${JSON.stringify({ class_name: 'Class 8A' })}::jsonb,'seed-linear-published',${now}) on conflict (idempotency_key) do nothing`
    })
    return Response.json({ success: true, seeded: true })
  } catch (error) {
    console.error('[API] POST /api/seed error:', error)
    return jsonError(error)
  }
}
