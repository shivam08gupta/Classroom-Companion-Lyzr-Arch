import { handleLogin } from 'lyzr-architect-pg'

export async function POST(request: Request) {
  return handleLogin(request as never)
}
