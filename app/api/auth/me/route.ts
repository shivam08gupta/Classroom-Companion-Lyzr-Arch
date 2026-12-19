import { handleMe } from 'lyzr-architect-pg'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  return handleMe(request as never)
}
