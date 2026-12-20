import { authMiddleware } from 'lyzr-architect-pg'

export async function POST(request: Request) {
  const auth = await (authMiddleware as unknown as (request: Request) => Promise<{ user: { id: string; email?: string } } | null>)(request)
  if (!auth) return Response.json({ success: false, error: 'Authentication required.' }, { status: 401 })
  return Response.json({
    success: false,
    error: 'Automatic pilot provisioning is disabled. A verified school invitation and active membership are required.',
  }, { status: 403 })
}
