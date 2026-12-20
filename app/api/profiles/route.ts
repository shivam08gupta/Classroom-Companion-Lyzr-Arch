import { authMiddleware, getSql } from 'lyzr-architect-pg'

export async function GET(request: Request) {
  const auth = await (authMiddleware as unknown as (request: Request) => Promise<{ user: { id: string; email?: string } } | null>)(request)
  if (!auth) return Response.json({ success: false, error: 'Authentication required.' }, { status: 401 })
  try {
    const sql = getSql()
    const userId = auth.user.id
    const [profile] = await sql`select id,user_id,display_name,preferred_name,is_active from profiles where user_id=${userId} and is_active=true limit 1`
    if (!profile) return Response.json({ success: false, error: 'Your school profile is not ready. Retry to prepare the pilot workspace.' }, { status: 404 })
    const memberships = await sql`select sm.school_id,s.name as school_name,sm.role,cm.class_id,c.name as class_name,cm.role as class_role from school_memberships sm join schools s on s.id=sm.school_id left join class_memberships cm on cm.user_id=sm.user_id and cm.is_active=true left join classes c on c.id=cm.class_id and c.school_id=sm.school_id where sm.user_id=${userId} and sm.is_active=true and s.is_active=true and (cm.class_id is null or c.id is not null) order by sm.role,c.name`
    const telegram = await sql`select username from telegram_accounts where user_id=${userId} and is_active=true limit 1`
    const roles = [...new Set(memberships.map((row) => String(row.role)))]
    return Response.json({ success: true, data: { profile, roles, memberships, telegram: { linked: telegram.length > 0, username: telegram[0]?.username ?? null, configured: Boolean(process.env.TELEGRAM_BOT_TOKEN) } } })
  } catch (error) {
    console.error('[API] GET /api/profiles error:', error)
    return Response.json({ success: false, error: error instanceof Error ? error.message : 'Profile data could not be loaded.' }, { status: 500 })
  }
}
