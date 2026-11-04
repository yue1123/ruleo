import { useState } from 'react'

export function Counter({ enabled }: { enabled: boolean }) {
  const [count, setCount] = useState(0)
  if (!enabled) return <p>已禁用</p>
  return <button onClick={() => setCount(count + 1)}>{count}</button>
}
