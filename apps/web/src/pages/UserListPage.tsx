import { Button } from '@ruleo/ui'
import { useUIStore } from '@/stores/ui'
import { useUsers } from '@/hooks/useUsers'
import { UserCard } from '@/components/UserCard'

export function UserListPage() {
  const { data, isPending, isError, refetch } = useUsers()
  const keyword = useUIStore((s) => s.keyword)
  const setKeyword = useUIStore((s) => s.setKeyword)

  if (isPending) return <p>加载中…</p>
  if (isError) return <Button onClick={() => void refetch()}>加载失败，重试</Button>

  const users = data.filter((u) => u.name.toLowerCase().includes(keyword.toLowerCase()))

  return (
    <section style={{ maxWidth: 480, margin: '40px auto', fontFamily: 'system-ui' }}>
      <h1>用户列表</h1>
      <input
        placeholder="按名字筛选"
        value={keyword}
        onChange={(event) => setKeyword(event.target.value)}
        style={{ width: '100%', padding: 8, marginBottom: 12, boxSizing: 'border-box' }}
      />
      <ul style={{ display: 'grid', gap: 8, padding: 0, listStyle: 'none' }}>
        {users.map((u) => (
          <UserCard key={u.id} user={u} />
        ))}
      </ul>
    </section>
  )
}
