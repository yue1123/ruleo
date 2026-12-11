import { useState } from 'react'

export function List({ items, show }: { items: string[]; show: boolean }) {
  if (show) {
    // expect: react-hooks/rules-of-hooks
    const [count] = useState(0)
    return <p>{count}</p>
  }
  return (
    <ul>
      {items.map((item, index) => (
        // expect: @eslint-react/no-array-index-key
        <li key={index}>{item}</li>
      ))}
    </ul>
  )
}
