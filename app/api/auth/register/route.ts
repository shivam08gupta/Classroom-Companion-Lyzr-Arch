import { handleRegister } from 'lyzr-architect-pg'

export async function POST(request: Request) {
  return handleRegister(request as never)
}
