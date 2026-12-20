import { authMiddleware, getSql } from 'lyzr-architect-pg'

export async function GET(request: Request) {
  const auth = await (authMiddleware as unknown as (request: Request) => Promise<{ user: { id: string; email?: string } } | null>)(request)
  if (!auth) return Response.json({ success: false, error: 'Authentication required.' }, { status: 401 })
  try {
    const sql=getSql(); const userId=auth.user.id
    const rows=await sql`select sa.*,p.display_name as student_name,a.title as assignment_title,a.due_at,c.name as class_name from student_assignments sa join assignments a on a.id=sa.assignment_id join classes c on c.id=a.class_id left join profiles p on p.user_id=sa.student_user_id where (sa.student_user_id=${userId} and exists (select 1 from school_memberships sm where sm.school_id=a.school_id and sm.user_id=${userId} and sm.role='student' and sm.is_active=true) and exists (select 1 from class_memberships scm where scm.class_id=a.class_id and scm.user_id=${userId} and scm.role='student' and scm.is_active=true)) or exists (select 1 from class_memberships cm where cm.class_id=a.class_id and cm.user_id=${userId} and cm.role='teacher' and cm.is_active=true) or exists (select 1 from school_memberships sm where sm.school_id=a.school_id and sm.user_id=${userId} and sm.role='coordinator' and sm.is_active=true) order by a.due_at nulls last,p.display_name`
    return Response.json({success:true,data:rows})
  } catch(error){console.error('[API] GET /api/student-assignments error:',error);return Response.json({success:false,error:error instanceof Error?error.message:'Student progress could not be loaded.'},{status:500})}
}
