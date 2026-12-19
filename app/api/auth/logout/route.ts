import { handleLogout } from 'lyzr-architect-pg'

export async function POST() {
  return handleLogout()
}
