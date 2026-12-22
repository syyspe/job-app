import { useEffect, useState } from 'react'
import { UserForm } from './UserForm.tsx'
import { UserList } from './UserList.tsx'
import {
  createUser,
  deleteUser,
  listUsers,
  resetUserPassword,
  setUserAgentAccess,
  setUserRole,
} from '../lib/api.ts'
import { useApiAction } from '../lib/apiAction.ts'
import type { Role, User, UserInput } from '../types.ts'

function useUsers(onUnauthorized: () => void) {
  const [users, setUsers] = useState<User[]>([])
  const run = useApiAction(onUnauthorized)

  async function reload() {
    setUsers(await listUsers())
  }

  useEffect(() => {
    void run(reload)
  }, [run])

  // `done` is set before the reload, so a failed reload still counts as done.
  async function change(call: () => Promise<unknown>, message: string): Promise<boolean> {
    let done = false
    await run(async () => {
      await call()
      done = true
      await reload()
    }, message)
    return done
  }

  async function handleResetPassword(id: number, password: string) {
    await run(async () => {
      await resetUserPassword(id, password)
    }, 'Password reset')
  }

  return {
    users,
    handleCreate: (input: UserInput) => change(() => createUser(input), 'User added'),
    handleSetRole: (id: number, role: Role) =>
      change(() => setUserRole(id, role), 'Role changed'),
    handleSetAgentAccess: (id: number, agentAccess: boolean) =>
      change(
        () => setUserAgentAccess(id, agentAccess),
        agentAccess ? 'Agent access granted' : 'Agent access removed',
      ),
    handleResetPassword,
    handleDelete: (id: number) => change(() => deleteUser(id), 'User deleted'),
  }
}

interface AdminViewProps {
  onUnauthorized: () => void
}

export function AdminView({ onUnauthorized }: AdminViewProps) {
  const {
    users,
    handleCreate,
    handleSetRole,
    handleSetAgentAccess,
    handleResetPassword,
    handleDelete,
  } = useUsers(onUnauthorized)

  return (
    <div className="layout">
      <section className="panel">
        <h2>Add a user</h2>
        <UserForm onSubmit={handleCreate} />
      </section>
      <div>
        <UserList
          users={users}
          onSetRole={handleSetRole}
          onSetAgentAccess={handleSetAgentAccess}
          onResetPassword={handleResetPassword}
          onDelete={handleDelete}
        />
      </div>
    </div>
  )
}
