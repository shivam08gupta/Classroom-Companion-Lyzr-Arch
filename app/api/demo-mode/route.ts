import { NextRequest, NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

const enabled = () => process.env.SANDBOX_MODE === 'true' || process.env.SANDBOX_MODE === '1'

export async function GET() {
  return NextResponse.json({ success: true, data: { enabled: enabled(), boundary: 'preview-only-demo-session' } })
}

export async function POST(request: NextRequest) {
  if (!enabled()) return NextResponse.json({ success: false, error: 'Prototype demo sessions are disabled outside Preview.' }, { status: 403 })
  const body = await request.json().catch(() => null)
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : ''
  const role = typeof body?.role === 'string' ? body.role : ''
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return NextResponse.json({ success: false, error: 'Enter a valid email address.' }, { status: 400 })
  if (!['teacher', 'student', 'coordinator'].includes(role)) return NextResponse.json({ success: false, error: 'Choose a supported demo role.' }, { status: 400 })
  const sessionId = `demo-${role}-${Buffer.from(email).toString('base64url').slice(0, 32)}`
  return NextResponse.json({ success: true, data: { session_id: sessionId, email, role, demo: true, persisted: false } })
}
