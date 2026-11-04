import { useState } from 'react'

export function Counter({ enabled }: { enabled: boolean }) {
  if (!enabled) return <p>已禁用</p>
  // expect: react-hooks/rules-of-hooks
  const [count, setCount] = useState(0)
  return <button onClick={() => setCount(count + 1)}>{count}</button>
}
