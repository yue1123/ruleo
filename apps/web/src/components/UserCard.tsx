import type { User } from '@/types/user'

export interface UserCardProps {
  user: User
}

export function UserCard({ user }: UserCardProps) {
  return (
    <li style={{ padding: 12, border: '1px solid #e5e7eb', borderRadius: 8 }}>
      <strong>{user.name}</strong>
      <div style={{ color: '#6b7280' }}>{user.email}</div>
    </li>
  )
}
